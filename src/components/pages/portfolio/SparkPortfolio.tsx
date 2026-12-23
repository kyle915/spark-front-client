import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import useSparkRole from "@/hooks/useSparkRole";
import {
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import { useAlertStore } from "@/store/alertStore";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import {
  FusedKpiHeaderBand,
  type FusedKpiTile,
} from "@/components/charts/FusedKpiHeaderBand";
import {
  RankedBarList,
  RankedBarModeToggle,
} from "@/components/charts/RankedBarList";
import type { RankedDisplayMode } from "@/components/charts/rankedBarListMath";
import { escapeCsvFormulaCell } from "@/components/pages/reports/cohortAndRepeatHelpers";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import {
  CONVERSION_TIP,
  countedForConversion,
  soldOfCounted,
} from "@/lib/resultLabels";
import {
  changeBadge,
  givenChangeBadge,
  hiddenChangeNote,
  percentChange,
} from "@/lib/periodDelta";
import { MultiBrandPortfolioQuery } from "@/api/queries/PortfolioQueries";
import type { PortfolioQueriesMultiBrandPortfolioQuery } from "@/api/queries/__generated__/PortfolioQueriesMultiBrandPortfolioQuery.graphql";

export type RangePreset = "7d" | "30d" | "90d" | "ytd";

export type PortfolioSortKey =
  | "tenantName"
  | "eventsApproved"
  | "consumersSampled"
  | "unitsSold"
  | "conversionPct"
  | "pacing"
  | "pendingRecaps"
  | "upcomingShifts";

export type PortfolioSortDir = "asc" | "desc";

export type PortfolioVelocityMetric =
  | "sampled"
  | "sold"
  | "conversion"
  | "avgPerEvent";

export type PortfolioTriageFilter = "all" | "attention" | "top_converting";

export interface PortfolioBrandRow {
  readonly tenantId: string;
  readonly tenantUuid: string;
  readonly tenantName: string;
  readonly recapsApproved: number;
  /** Events with an approved recap; two recaps on one event count once. */
  readonly eventsApproved: number;
  readonly consumersSampled: number;
  /** Units from every channel. */
  readonly unitsSold: number;
  readonly conversionPct?: number | null;
  /** The two counts conversionPct is made from. */
  readonly conversionSold: number;
  readonly conversionBase: number;
  readonly spendAmount: number;
  readonly budgetTarget: number;
  readonly pacingPct?: number | null;
  readonly upcomingShifts: number;
  readonly pendingRecaps: number;
  readonly posActiveImports: number;
}

export interface PortfolioDataLike {
  readonly canAccessPortfolio: boolean;
  readonly brandCount: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly totalRecapsApproved: number;
  readonly totalConversionBase: number;
  readonly totalConsumersSampled: number;
  readonly totalUnitsSold: number;
  readonly overallConversionPct?: number | null;
  readonly totalSpendAmount: number;
  readonly totalBudgetTarget: number;
  readonly overallPacingPct?: number | null;
  readonly totalUpcomingShifts: number;
  readonly totalPendingRecaps: number;
  readonly priorTotalRecapsApproved?: number | null;
  readonly priorTotalConsumersSampled?: number | null;
  readonly priorTotalUnitsSold?: number | null;
  readonly conversionDeltaPp?: number | null;
  readonly caveat: string;
  readonly brands: ReadonlyArray<PortfolioBrandRow>;
}

// Sliding LeafTabs options (rendered via Studio .pill-group / .pill-btn tokens).
const RANGE_OPTIONS: ReadonlyArray<LeafTabOption<RangePreset>> = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "ytd", label: "YTD" },
];

const VELOCITY_METRICS: ReadonlyArray<{
  key: PortfolioVelocityMetric;
  label: string;
  isRate: boolean;
}> = [
  { key: "sampled", label: "Sampled", isRate: false },
  { key: "sold", label: "Units Sold", isRate: false },
  { key: "conversion", label: "Conversion %", isRate: true },
  { key: "avgPerEvent", label: "Avg / event", isRate: true },
];

const LOW_PACING_THRESHOLD = 50;
const OVER_BUDGET_THRESHOLD = 100;
const COMPARISON_VISIBLE_LIMIT = 8;
const MIN_CONVERSION_RECAPS = 3;
const MIN_CONVERSION_SAMPLED = 25;

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

function rangeDates(preset: RangePreset): { startDate: string; endDate: string } {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  if (preset === "ytd") {
    return { startDate: `${now.getFullYear()}-01-01`, endDate: end };
  }
  const days = preset === "7d" ? 6 : preset === "90d" ? 89 : 29;
  const start = new Date(now.getTime() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { startDate: start, endDate: end };
}

function money(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

/** Each headline total against the same number of days before. */
function portfolioChanges(p: PortfolioDataLike) {
  const change = (current: number, previous: number | null | undefined) =>
    percentChange({
      current,
      previous,
      currentCount: p.totalRecapsApproved,
      previousCount: p.priorTotalRecapsApproved ?? 0,
    });
  return {
    sampled: change(p.totalConsumersSampled, p.priorTotalConsumersSampled),
    sold: change(p.totalUnitsSold, p.priorTotalUnitsSold),
    recaps: change(p.totalRecapsApproved, p.priorTotalRecapsApproved),
    // The API checks both bases and sends nothing when either is too small.
    conversion: givenChangeBadge(p.conversionDeltaPp, "points"),
  };
}

/** Conversion for a set of brands, from the two counts it is made of. */
function conversionTotals(brands: ReadonlyArray<PortfolioBrandRow>): {
  base: number;
  pct: number | null;
} {
  const sold = brands.reduce((s, b) => s + b.conversionSold, 0);
  const base = brands.reduce((s, b) => s + b.conversionBase, 0);
  return { base, pct: base > 0 ? Math.round((sold / base) * 1000) / 10 : null };
}

const eventsLabel = (n: number): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? "event" : "events"}`;

/** Average consumers sampled per event with an approved recap. */
// eslint-disable-next-line react-refresh/only-export-components
export function avgSampledPerEvent(b: PortfolioBrandRow): number {
  if (b.eventsApproved <= 0 || b.consumersSampled <= 0) return 0;
  return Math.round((b.consumersSampled / b.eventsApproved) * 10) / 10;
}

/** Plain-English reasons why a brand is flagged for executive attention. */
// eslint-disable-next-line react-refresh/only-export-components
export function brandAttentionReasons(b: PortfolioBrandRow): string[] {
  const reasons: string[] = [];
  const pacing =
    typeof b.pacingPct === "number" && Number.isFinite(b.pacingPct)
      ? b.pacingPct
      : b.budgetTarget > 0
        ? 0
        : null;
  if (pacing != null && pacing > OVER_BUDGET_THRESHOLD) {
    reasons.push(`Over budget (${Math.round(pacing)}%)`);
  } else if (pacing != null && pacing < LOW_PACING_THRESHOLD) {
    reasons.push(`Low pacing (${Math.round(pacing)}%)`);
  }
  if (b.pendingRecaps > 0) {
    reasons.push(
      `${b.pendingRecaps} pending ${b.pendingRecaps === 1 ? "recap" : "recaps"}`,
    );
  }
  return reasons;
}

/** True when a brand is over budget, below pacing threshold, or has pending recaps. */
// eslint-disable-next-line react-refresh/only-export-components
export function brandNeedsAttention(b: PortfolioBrandRow): boolean {
  return (
    (b.pacingPct != null &&
      (b.pacingPct < LOW_PACING_THRESHOLD ||
        b.pacingPct > OVER_BUDGET_THRESHOLD)) ||
    b.pendingRecaps > 0 ||
    brandAttentionReasons(b).length > 0
  );
}

function topConvertingPool(
  brands: ReadonlyArray<PortfolioBrandRow>,
): PortfolioBrandRow[] {
  const withConversion = brands.filter(
    (b) =>
      typeof b.conversionPct === "number" &&
      Number.isFinite(b.conversionPct) &&
      b.conversionPct > 0,
  );
  const qualified = withConversion.filter(
    (b) =>
      b.recapsApproved >= MIN_CONVERSION_RECAPS &&
      b.consumersSampled >= MIN_CONVERSION_SAMPLED,
  );
  const pool = qualified.length > 0 ? qualified : withConversion;
  return [...pool].sort(
    (a, b) =>
      (b.conversionPct ?? 0) - (a.conversionPct ?? 0) ||
      b.unitsSold - a.unitsSold ||
      b.consumersSampled - a.consumersSampled,
  );
}

function attentionSeverityScore(b: PortfolioBrandRow): number {
  let score = 0;
  if (b.budgetTarget > 0 && (b.pacingPct ?? 0) > OVER_BUDGET_THRESHOLD) {
    score += 300 + ((b.pacingPct ?? 0) - OVER_BUDGET_THRESHOLD);
  }
  if (b.pendingRecaps > 0) {
    score += 100 + b.pendingRecaps;
  }
  if (b.budgetTarget > 0 && (b.pacingPct ?? 0) < LOW_PACING_THRESHOLD) {
    score += 50 + (LOW_PACING_THRESHOLD - (b.pacingPct ?? 0));
  }
  return score;
}

export interface PortfolioTakeaways {
  topConverting: PortfolioBrandRow | null;
  topConvertingLowSample: boolean;
  topVolume: PortfolioBrandRow | null;
  attentionBrands: Array<{ brand: PortfolioBrandRow; reasons: string[] }>;
}

/** Deterministic zero-latency portfolio highlights across connected brands. */
// eslint-disable-next-line react-refresh/only-export-components
export function computePortfolioTakeaways(
  brands: ReadonlyArray<PortfolioBrandRow>,
): PortfolioTakeaways {
  const withConversion = brands.filter(
    (b) =>
      typeof b.conversionPct === "number" &&
      Number.isFinite(b.conversionPct) &&
      b.conversionPct > 0,
  );
  const qualifiedConversion = withConversion.filter(
    (b) =>
      b.recapsApproved >= MIN_CONVERSION_RECAPS &&
      b.consumersSampled >= MIN_CONVERSION_SAMPLED,
  );
  const conversionPool =
    qualifiedConversion.length > 0 ? qualifiedConversion : withConversion;
  const topConverting =
    [...conversionPool].sort(
      (a, b) =>
        (b.conversionPct ?? 0) - (a.conversionPct ?? 0) ||
        b.unitsSold - a.unitsSold ||
        b.consumersSampled - a.consumersSampled,
    )[0] ?? null;
  const topConvertingLowSample =
    topConverting !== null && qualifiedConversion.length === 0;

  const withVolume = brands.filter((b) => b.consumersSampled > 0);
  const topVolume =
    [...withVolume].sort(
      (a, b) =>
        b.consumersSampled - a.consumersSampled || b.unitsSold - a.unitsSold,
    )[0] ?? null;

  const attentionBrands = brands
    .map((brand) => ({ brand, reasons: brandAttentionReasons(brand) }))
    .filter((entry) => entry.reasons.length > 0)
    .sort(
      (a, b) =>
        attentionSeverityScore(b.brand) - attentionSeverityScore(a.brand) ||
        a.brand.tenantName.localeCompare(b.brand.tenantName),
    );

  return {
    topConverting,
    topConvertingLowSample,
    topVolume,
    attentionBrands,
  };
}

/** Filters and sorts portfolio brand rows cleanly, sinking null metrics to the bottom. */
// eslint-disable-next-line react-refresh/only-export-components
export function filterAndSortPortfolioBrands(
  brands: ReadonlyArray<PortfolioBrandRow>,
  opts: {
    search: string;
    needsAttentionOnly: boolean;
    triage?: PortfolioTriageFilter;
    sortKey: PortfolioSortKey;
    sortDir: PortfolioSortDir;
  },
): PortfolioBrandRow[] {
  const effectiveTriage: PortfolioTriageFilter =
    opts.triage ?? (opts.needsAttentionOnly ? "attention" : "all");
  const topConvIds =
    effectiveTriage === "top_converting"
      ? new Set(topConvertingPool(brands).map((b) => b.tenantUuid))
      : null;
  const q = opts.search.trim().toLowerCase();
  const filtered = brands.filter((b) => {
    if (effectiveTriage === "attention" && !brandNeedsAttention(b)) return false;
    if (effectiveTriage === "top_converting" && !topConvIds?.has(b.tenantUuid)) {
      return false;
    }
    if (!q) return true;
    return (
      b.tenantName.toLowerCase().includes(q) ||
      brandAttentionReasons(b).some((r) => r.toLowerCase().includes(q))
    );
  });

  const dir = opts.sortDir === "asc" ? 1 : -1;
  const anyBudgeted = filtered.some(
    (b) => b.budgetTarget > 0 && typeof b.pacingPct === "number",
  );

  return [...filtered].sort((a, b) => {
    if (opts.sortKey === "tenantName") {
      const cmp = a.tenantName.localeCompare(b.tenantName, undefined, {
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp * dir;
      return b.consumersSampled - a.consumersSampled;
    }

    if (opts.sortKey === "conversionPct") {
      const aValid =
        typeof a.conversionPct === "number" && Number.isFinite(a.conversionPct);
      const bValid =
        typeof b.conversionPct === "number" && Number.isFinite(b.conversionPct);
      if (!aValid && !bValid) return b.consumersSampled - a.consumersSampled;
      if (!aValid) return 1;
      if (!bValid) return -1;
      if (a.conversionPct !== b.conversionPct) {
        return ((a.conversionPct as number) - (b.conversionPct as number)) * dir;
      }
      return b.unitsSold - a.unitsSold;
    }

    if (opts.sortKey === "pacing") {
      if (anyBudgeted) {
        const aVal =
          a.budgetTarget > 0 && typeof a.pacingPct === "number"
            ? a.pacingPct
            : null;
        const bVal =
          b.budgetTarget > 0 && typeof b.pacingPct === "number"
            ? b.pacingPct
            : null;
        if (aVal == null && bVal == null) {
          return (a.spendAmount - b.spendAmount) * dir;
        }
        if (aVal == null) return 1;
        if (bVal == null) return -1;
        if (aVal !== bVal) return (aVal - bVal) * dir;
      }
      if (a.spendAmount !== b.spendAmount) {
        return (a.spendAmount - b.spendAmount) * dir;
      }
      return b.consumersSampled - a.consumersSampled;
    }

    const av = a[opts.sortKey];
    const bv = b[opts.sortKey];
    if (av !== bv) return (av - bv) * dir;
    return b.consumersSampled - a.consumersSampled;
  });
}

/** Formula-injection-safe CSV export of the current portfolio table rows. */
// eslint-disable-next-line react-refresh/only-export-components
export function buildPortfolioCsv(
  brands: ReadonlyArray<PortfolioBrandRow>,
): string {
  const headers = [
    "Brand",
    "Events",
    "Consumers Sampled",
    "Units Sold",
    "Conversion %",
    "Avg Sampled / Event",
    "Spend ($)",
    "Budget Target ($)",
    "Pacing %",
    "Pending Recaps",
    "Upcoming 30d Shifts",
    "POS Feeds",
    "Attention Flags",
    "Approved recaps",
    "Conversion base",
    "Conversion units",
  ];
  const rows = brands.map((b) => [
    b.tenantName,
    b.eventsApproved,
    b.consumersSampled,
    b.unitsSold,
    b.conversionPct != null ? b.conversionPct.toFixed(1) : "",
    b.eventsApproved > 0 ? avgSampledPerEvent(b).toFixed(1) : "",
    Math.round(b.spendAmount),
    Math.round(b.budgetTarget),
    b.budgetTarget > 0 && b.pacingPct != null ? Math.round(b.pacingPct) : "",
    b.pendingRecaps,
    b.upcomingShifts,
    b.posActiveImports,
    brandAttentionReasons(b).join("; ") || "On track",
    b.recapsApproved,
    b.conversionBase,
    b.conversionSold,
  ]);
  return [
    headers.map(escapeCsvFormulaCell).join(","),
    ...rows.map((r) => r.map(escapeCsvFormulaCell).join(",")),
  ].join("\n");
}

/** Slack/executive-ready summary of portfolio totals, top brands, and flagged attention items. */
// eslint-disable-next-line react-refresh/only-export-components
export function buildPortfolioExecutiveBrief(
  portfolio: PortfolioDataLike,
  brandsOverride?: ReadonlyArray<PortfolioBrandRow>,
): string {
  const brands = brandsOverride ?? portfolio.brands;
  const takeaways = computePortfolioTakeaways(brands);
  const events = brands.reduce((s, b) => s + b.eventsApproved, 0);
  const sampled = brands.reduce((s, b) => s + b.consumersSampled, 0);
  const sold = brands.reduce((s, b) => s + b.unitsSold, 0);
  const spend = brands.reduce((s, b) => s + b.spendAmount, 0);
  const budget = brands.reduce((s, b) => s + b.budgetTarget, 0);
  const pending = brands.reduce((s, b) => s + b.pendingRecaps, 0);
  const upcoming = brands.reduce((s, b) => s + b.upcomingShifts, 0);
  const conversion = conversionTotals(brands);
  const conversionLine =
    conversion.pct != null
      ? `${conversion.pct.toFixed(1)}% retail and on-premise conversion, ${countedForConversion(conversion.base)}`
      : null;
  const pacingPct =
    budget > 0 ? Math.round((spend / budget) * 100) : null;

  const deltaParts: string[] = [];
  if (brandsOverride == null) {
    const changes = portfolioChanges(portfolio);
    if (changes.sampled.text) deltaParts.push(`sampled ${changes.sampled.text}`);
    if (changes.sold.text) deltaParts.push(`units sold ${changes.sold.text}`);
    if (changes.conversion) {
      deltaParts.push(`conversion ${changes.conversion.label}`);
    }
    if (changes.recaps.text) {
      deltaParts.push(`approved recaps ${changes.recaps.text}`);
    }
  }

  const lines: string[] = [
    `*Portfolio Executive Brief · ${portfolio.startDate} → ${portfolio.endDate}* (${brands.length} ${brands.length === 1 ? "brand" : "brands"})`,
    `• *Totals:* ${eventsLabel(events)} · ${sampled.toLocaleString("en-US")} sampled · ${sold.toLocaleString("en-US")} units sold${
      conversionLine ? ` (${conversionLine})` : ""
    } · ${money(spend)} spend${
      budget > 0 ? ` (${pacingPct ?? 0}% of ${money(budget)} target)` : ""
    }`,
  ];
  if (deltaParts.length > 0) {
    lines.push(`• *Vs prior period:* ${deltaParts.join(" · ")}`);
  }
  lines.push(
    `• *Pipeline:* ${pending.toLocaleString("en-US")} pending recaps · ${upcoming.toLocaleString("en-US")} upcoming 30d shifts`,
  );

  const rankedConverters = topConvertingPool(brands).slice(0, 3);
  if (rankedConverters.length > 0) {
    const convSummary = rankedConverters
      .map(
        (b) =>
          `${b.tenantName} ${b.conversionPct?.toFixed(1)}% (${[soldOfCounted(b.conversionSold, b.conversionBase), eventsLabel(b.eventsApproved)].filter(Boolean).join(", ")})`,
      )
      .join(" · ");
    lines.push(`• *Top converting:* ${convSummary}`);
  }
  if (takeaways.topVolume) {
    const tv = takeaways.topVolume;
    lines.push(
      `• *Top volume:* ${tv.tenantName} — ${tv.consumersSampled.toLocaleString("en-US")} sampled across ${eventsLabel(tv.eventsApproved)}`,
    );
  }
  if (takeaways.attentionBrands.length > 0) {
    const flaggedList = takeaways.attentionBrands
      .slice(0, 6)
      .map((entry) => `${entry.brand.tenantName} (${entry.reasons.join(", ")})`)
      .join(" · ");
    const overflow =
      takeaways.attentionBrands.length > 6
        ? ` · +${takeaways.attentionBrands.length - 6} more`
        : "";
    lines.push(
      `• *Needs attention (${takeaways.attentionBrands.length}):* ${flaggedList}${overflow}`,
    );
  } else {
    lines.push("• *Needs attention:* All brands on track (0 flagged)");
  }

  return lines.join("\n");
}

const ConversionBase: React.FC<{ base: number }> = ({ base }) => {
  const counted = countedForConversion(base);
  return counted ? (
    <span className="block text-xs font-normal whitespace-normal text-spark-meta">
      {counted}
    </span>
  ) : null;
};

function downloadPortfolioCsv(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const PortfolioBodyView: React.FC<{
  portfolio: PortfolioDataLike;
  onOpenBrand: (tenantUuid: string, tenantId: string, path: string) => void;
  initialVelocityMetric?: PortfolioVelocityMetric;
  initialSortKey?: PortfolioSortKey;
  initialSortDir?: PortfolioSortDir;
  initialNeedsAttentionOnly?: boolean;
}> = ({
  portfolio: p,
  onOpenBrand,
  initialVelocityMetric = "sampled",
  initialSortKey = "consumersSampled",
  initialSortDir = "desc",
  initialNeedsAttentionOnly = false,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [search, setSearch] = useState("");
  const [triage, setTriage] = useState<PortfolioTriageFilter>(
    initialNeedsAttentionOnly ? "attention" : "all",
  );
  const [sortKey, setSortKey] = useState<PortfolioSortKey>(initialSortKey);
  const [sortDir, setSortDir] = useState<PortfolioSortDir>(initialSortDir);
  const [velocityMetric, setVelocityMetric] = useState<PortfolioVelocityMetric>(
    initialVelocityMetric,
  );
  const [barMode, setBarMode] = useState<RankedDisplayMode>("absolute");
  const [showAllComparison, setShowAllComparison] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const briefCopiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (briefCopiedTimerRef.current != null) {
        window.clearTimeout(briefCopiedTimerRef.current);
      }
    };
  }, []);

  const takeaways = useMemo(
    () => computePortfolioTakeaways(p.brands),
    [p.brands],
  );

  const topConvertingCount = useMemo(
    () => topConvertingPool(p.brands).length,
    [p.brands],
  );

  const visibleBrands = useMemo(
    () =>
      filterAndSortPortfolioBrands(p.brands, {
        search,
        needsAttentionOnly: triage === "attention",
        triage,
        sortKey,
        sortDir,
      }),
    [p.brands, search, triage, sortKey, sortDir],
  );

  const handleTriageChange = useCallback((next: PortfolioTriageFilter) => {
    setTriage(next);
    if (next === "top_converting") {
      setSortKey("conversionPct");
      setSortDir("desc");
    }
  }, []);

  const resetMatrixFilters = useCallback(() => {
    setSearch("");
    setTriage("all");
  }, []);

  const handleSort = useCallback(
    (nextKey: PortfolioSortKey) => {
      if (sortKey === nextKey) {
        setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
      } else {
        setSortKey(nextKey);
        setSortDir(nextKey === "tenantName" ? "asc" : "desc");
      }
    },
    [sortKey],
  );

  const handleExportCsv = useCallback(() => {
    const csv = buildPortfolioCsv(visibleBrands);
    downloadPortfolioCsv(
      `spark-portfolio-${p.startDate}-to-${p.endDate}.csv`,
      csv,
    );
  }, [visibleBrands, p.startDate, p.endDate]);

  const handleCopyExecutiveBrief = useCallback(async () => {
    const brief = buildPortfolioExecutiveBrief(
      p,
      visibleBrands.length === p.brands.length ? undefined : visibleBrands,
    );
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(brief);
        setBriefCopied(true);
        if (briefCopiedTimerRef.current != null) {
          window.clearTimeout(briefCopiedTimerRef.current);
        }
        briefCopiedTimerRef.current = window.setTimeout(
          () => setBriefCopied(false),
          2000,
        );
        showAlert("Portfolio leadership brief copied.", "success");
      } else {
        showAlert("Clipboard unavailable in this browser.", "warning");
      }
    } catch {
      showAlert("Could not copy portfolio brief to clipboard.", "warning");
    }
  }, [p, visibleBrands, showAlert]);

  const maxSampled = useMemo(
    () =>
      visibleBrands.reduce(
        (m, b) => (b.consumersSampled > m ? b.consumersSampled : m),
        0,
      ),
    [visibleBrands],
  );
  const maxSold = useMemo(
    () =>
      visibleBrands.reduce((m, b) => (b.unitsSold > m ? b.unitsSold : m), 0),
    [visibleBrands],
  );

  const comparison = useMemo(() => {
    const activeCfg =
      VELOCITY_METRICS.find((m) => m.key === velocityMetric) ??
      VELOCITY_METRICS[0];
    const valueFor = (b: PortfolioBrandRow): number => {
      if (velocityMetric === "sold") return b.unitsSold;
      if (velocityMetric === "conversion") return b.conversionPct ?? 0;
      if (velocityMetric === "avgPerEvent") return avgSampledPerEvent(b);
      return b.consumersSampled;
    };
    const ranked = [...p.brands]
      .filter((b) => valueFor(b) > 0)
      .sort(
        (a, b) =>
          valueFor(b) - valueFor(a) || b.consumersSampled - a.consumersSampled,
      );
    const total = ranked.reduce((s, b) => s + valueFor(b), 0);
    const sliced = showAllComparison
      ? ranked
      : ranked.slice(0, COMPARISON_VISIBLE_LIMIT);
    const rows = sliced.map((b) => ({
      key: b.tenantUuid,
      label: b.tenantName,
      value: valueFor(b),
      sublabel:
        velocityMetric === "conversion"
          ? (soldOfCounted(b.conversionSold, b.conversionBase) ??
            eventsLabel(b.eventsApproved))
          : velocityMetric === "avgPerEvent"
            ? `${b.consumersSampled.toLocaleString("en-US")} sampled · ${eventsLabel(b.eventsApproved)}`
            : eventsLabel(b.eventsApproved),
    }));
    return {
      cfg: activeCfg,
      ranked,
      sliced,
      rows,
      total,
    };
  }, [p.brands, velocityMetric, showAllComparison]);

  const footerTotals = useMemo(() => {
    const events = visibleBrands.reduce((s, b) => s + b.eventsApproved, 0);
    const sampled = visibleBrands.reduce((s, b) => s + b.consumersSampled, 0);
    const sold = visibleBrands.reduce((s, b) => s + b.unitsSold, 0);
    const spend = visibleBrands.reduce((s, b) => s + b.spendAmount, 0);
    const budget = visibleBrands.reduce((s, b) => s + b.budgetTarget, 0);
    const pending = visibleBrands.reduce((s, b) => s + b.pendingRecaps, 0);
    const upcoming = visibleBrands.reduce((s, b) => s + b.upcomingShifts, 0);
    const conversion = conversionTotals(visibleBrands);
    const pacingPct =
      budget > 0 ? Math.round((spend / budget) * 100) : null;
    return {
      events,
      sampled,
      sold,
      spend,
      budget,
      pending,
      upcoming,
      conversion,
      pacingPct,
    };
  }, [visibleBrands]);

  if (!p.canAccessPortfolio) {
    return (
      <SparkEmptyState
        title="Portfolio view requires multi-brand access"
        body="Once your account is connected to two or more brands (or a brand group), you can review combined pacing, sampling velocity, approvals, and upcoming activations here."
      />
    );
  }

  const changes = portfolioChanges(p);
  const changeNote = hiddenChangeNote([
    changes.sampled,
    changes.sold,
    changes.recaps,
  ]);

  const kpiItems: FusedKpiTile[] = [
    {
      key: "sampled",
      label: "Consumers sampled",
      figure: p.totalConsumersSampled.toLocaleString("en-US"),
      delta: changeBadge(changes.sampled),
      note: `${p.brandCount} active brand${p.brandCount === 1 ? "" : "s"}`,
      infoTip:
        "Total consumers sampled across all client-approved recaps in your connected brands for this window.",
    },
    {
      key: "sold",
      label: "Units sold",
      figure: p.totalUnitsSold.toLocaleString("en-US"),
      delta: changeBadge(changes.sold),
      note:
        p.overallConversionPct != null
          ? [
              `All channels. ${p.overallConversionPct.toFixed(1)}% retail and on-premise conversion`,
              countedForConversion(p.totalConversionBase),
              changes.conversion ? `(${changes.conversion.label})` : null,
            ]
              .filter(Boolean)
              .join(" ")
          : "All channels",
      infoTip: `Units sold on every approved recap. Conversion is ${CONVERSION_TIP.charAt(0).toLowerCase()}${CONVERSION_TIP.slice(1)}`,
    },
    {
      key: "spend",
      label: "Spend vs budget",
      figure: money(p.totalSpendAmount),
      note:
        p.totalBudgetTarget > 0
          ? `${p.overallPacingPct?.toFixed(0) ?? "0"}% of ${money(p.totalBudgetTarget)} target`
          : "No monthly budget caps set",
      infoTip:
        "Total activation spend logged versus configured monthly budget targets across connected brands.",
    },
    {
      key: "approved",
      label: "Approved recaps",
      figure: p.totalRecapsApproved.toLocaleString("en-US"),
      delta: changeBadge(changes.recaps),
      note:
        p.totalPendingRecaps > 0
          ? `${p.totalPendingRecaps} awaiting review`
          : "All recaps cleared",
      infoTip:
        "Approved recaps currently included in portfolio rollups; pending recaps are awaiting review.",
    },
    {
      key: "upcoming",
      label: "Upcoming 30d shifts",
      figure: p.totalUpcomingShifts.toLocaleString("en-US"),
      note: `${p.startDate} → ${p.endDate}`,
      infoTip:
        "Confirmed and scheduled activations across all portfolio brands over the next 30 days.",
    },
  ];

  const columns: ReadonlyArray<{
    key: PortfolioSortKey;
    label: string;
    align: "left" | "right";
  }> = [
    { key: "tenantName", label: "Brand", align: "left" },
    { key: "eventsApproved", label: "Events", align: "right" },
    { key: "consumersSampled", label: "Sampled", align: "right" },
    { key: "unitsSold", label: "Units Sold", align: "right" },
    { key: "conversionPct", label: "Conv %", align: "right" },
    { key: "pacing", label: "Spend / Pacing", align: "right" },
    { key: "pendingRecaps", label: "Pending", align: "right" },
    { key: "upcomingShifts", label: "Next 30d", align: "right" },
  ];

  const attentionCount = takeaways.attentionBrands.length;

  return (
    <div className="space-y-6">
      {/* Fused 5-KPI Executive Header Band */}
      <section className="spark-card" aria-label="Portfolio headline KPIs">
        <FusedKpiHeaderBand
          items={kpiItems}
          ariaLabel="Portfolio headline KPIs"
        />
        {changeNote ? (
          <p className="px-5 pb-3 text-xs m-0 text-spark-meta">{changeNote}</p>
        ) : null}
      </section>

      {p.brands.length === 0 ? (
        <SparkEmptyState
          title="No active brand activity in this window"
          body="Try widening the timeframe to 90D or YTD."
        />
      ) : (
        <>
          {/* Deterministic Zero-Latency Portfolio Key Takeaways */}
          <section
            data-testid="portfolio-key-takeaways"
            aria-label="Portfolio key takeaways"
            className="spark-card p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <h2
                className="display text-sm font-bold m-0"
                style={{ letterSpacing: "-0.015em" }}
              >
                Portfolio Key Takeaways
              </h2>
              <span className="text-xs tab-num" style={META}>
                {p.startDate} → {p.endDate} · {p.brands.length}{" "}
                {p.brands.length === 1 ? "brand" : "brands"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Top Converting Brand */}
              <div
                className="rounded-xl p-3.5 flex flex-col justify-between gap-1.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-ok-ink)" }}>
                  <Award size={13} aria-hidden="true" />
                  <span>Top converting brand</span>
                </div>
                {takeaways.topConverting ? (
                  <>
                    <p className="text-sm font-semibold m-0" style={TEXT}>
                      {takeaways.topConverting.tenantName}
                    </p>
                    <p className="text-xs tab-num m-0" style={SECONDARY}>
                      <span
                        className="font-semibold"
                        style={{ color: "var(--spark-ok-ink)" }}
                      >
                        {takeaways.topConverting.conversionPct?.toFixed(1)}%
                      </span>{" "}
                      conversion ·{" "}
                      {soldOfCounted(
                        takeaways.topConverting.conversionSold,
                        takeaways.topConverting.conversionBase,
                      )}
                      {takeaways.topConvertingLowSample
                        ? ` (n=${takeaways.topConverting.recapsApproved} recaps)`
                        : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-xs m-0" style={META}>
                    No retail conversion data recorded in this window yet.
                  </p>
                )}
              </div>

              {/* Top Volume Brand */}
              <div
                className="rounded-xl p-3.5 flex flex-col justify-between gap-1.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={META}>
                  <TrendingUp size={13} aria-hidden="true" />
                  <span>Top volume brand</span>
                </div>
                {takeaways.topVolume ? (
                  <>
                    <p className="text-sm font-semibold m-0" style={TEXT}>
                      {takeaways.topVolume.tenantName}
                    </p>
                    <p className="text-xs tab-num m-0" style={SECONDARY}>
                      <span className="font-semibold" style={TEXT}>
                        {takeaways.topVolume.consumersSampled.toLocaleString(
                          "en-US",
                        )}
                      </span>{" "}
                      sampled across{" "}
                      {eventsLabel(takeaways.topVolume.eventsApproved)}
                    </p>
                  </>
                ) : (
                  <p className="text-xs m-0" style={META}>
                    No sampling volume recorded in this window yet.
                  </p>
                )}
              </div>

              {/* Needs Attention */}
              <div
                className="rounded-xl p-3.5 flex flex-col justify-between gap-1.5"
                style={
                  attentionCount > 0
                    ? {
                        background: "var(--spark-warn-bg)",
                        border: "1px solid var(--spark-warn-border)",
                      }
                    : {
                        background: "var(--spark-surface-2)",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }
                }
              >
                <div
                  className="flex items-center justify-between gap-2"
                >
                  <span
                    className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{
                      color:
                        attentionCount > 0
                          ? "var(--spark-warn-ink)"
                          : "var(--spark-ok-ink)",
                    }}
                  >
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>Needs attention</span>
                  </span>
                  {attentionCount > 0 ? (
                    <button
                      type="button"
                      data-testid="portfolio-needs-attention-btn"
                      aria-pressed={triage === "attention"}
                      onClick={() =>
                        setTriage((cur) =>
                          cur === "attention" ? "all" : "attention",
                        )
                      }
                      className="text-xs font-semibold underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: "var(--spark-warn-ink)" }}
                    >
                      {triage === "attention" ? "Show all" : "Filter table"}
                    </button>
                  ) : null}
                </div>
                {attentionCount > 0 ? (
                  <>
                    <p className="text-sm font-semibold m-0 tab-num" style={TEXT}>
                      {attentionCount}{" "}
                      {attentionCount === 1 ? "brand" : "brands"} flagged
                    </p>
                    <p className="text-xs m-0 leading-snug" style={SECONDARY}>
                      {takeaways.attentionBrands
                        .slice(0, 2)
                        .map(
                          (item) =>
                            `${item.brand.tenantName} (${item.reasons.join(", ")})`,
                        )
                        .join(" · ")}
                      {attentionCount > 2
                        ? ` · +${attentionCount - 2} more`
                        : ""}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-semibold m-0" style={TEXT}>
                      All brands on track
                    </p>
                    <p className="text-xs m-0" style={META}>
                      Zero over-budget caps, low pacing flags, or pending recaps.
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Horizontal Brand Velocity Comparison RankedBarList */}
          <section
            data-testid="portfolio-velocity-comparison"
            aria-label="Brand velocity comparison"
            className="spark-card p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  className="display text-sm sm:text-base font-bold m-0"
                  style={{ letterSpacing: "-0.015em" }}
                >
                  Brand Velocity Comparison
                </h2>
                <p className="text-xs m-0 mt-0.5" style={META}>
                  Compare brands side-by-side by volume, conversion, or per-event output · Click any brand to open its workspace.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div data-testid="portfolio-velocity-metric-toggle">
                  <LeafTabs<PortfolioVelocityMetric>
                    size="sm"
                    options={VELOCITY_METRICS}
                    value={velocityMetric}
                    onChange={setVelocityMetric}
                    ariaLabel="Brand comparison metric"
                  />
                </div>
                {!comparison.cfg.isRate ? (
                  <RankedBarModeToggle
                    mode={barMode}
                    onChange={setBarMode}
                    ariaLabel="Brand comparison bar display mode"
                  />
                ) : null}
              </div>
            </div>

            {comparison.rows.length === 0 ? (
              <p className="text-xs py-3 m-0" style={META}>
                No brands have recorded {comparison.cfg.label.toLowerCase()} in
                this date window yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                <RankedBarList
                  rows={comparison.rows}
                  total={comparison.cfg.isRate ? undefined : comparison.total}
                  mode={comparison.cfg.isRate ? "absolute" : barMode}
                  nonAdditive={comparison.cfg.isRate}
                  ariaLabel={`Brand comparison by ${comparison.cfg.label}`}
                  formatValue={
                    velocityMetric === "conversion"
                      ? (n) => `${n.toFixed(1)}%`
                      : velocityMetric === "avgPerEvent"
                        ? (n) =>
                            n.toLocaleString("en-US", {
                              minimumFractionDigits: Number.isInteger(n) ? 0 : 1,
                              maximumFractionDigits: 1,
                            })
                        : (n) => Math.round(n).toLocaleString("en-US")
                  }
                  onRowSelect={(_row, idx) => {
                    const target = comparison.sliced[idx];
                    if (target) {
                      onOpenBrand(target.tenantUuid, target.tenantId, "/");
                    }
                  }}
                />
                {comparison.ranked.length > COMPARISON_VISIBLE_LIMIT ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs tab-num" style={META}>
                      {showAllComparison
                        ? `Showing all ${comparison.ranked.length} brands`
                        : `Showing top ${COMPARISON_VISIBLE_LIMIT} of ${comparison.ranked.length} brands`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllComparison((v) => !v)}
                      className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer"
                    >
                      {showAllComparison
                        ? `Show top ${COMPARISON_VISIBLE_LIMIT}`
                        : `Show all ${comparison.ranked.length} brands`}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Brand Performance & Pacing Matrix Table */}
          <section className="spark-card overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 size={15} strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-sm font-bold m-0">
                    Brand Performance &amp; Pacing Matrix (
                    {visibleBrands.length === p.brands.length
                      ? p.brands.length
                      : `${visibleBrands.length} of ${p.brands.length}`}
                    )
                  </h2>
                </div>
                <div data-testid="portfolio-triage-tabs">
                  <LeafTabs<PortfolioTriageFilter>
                    size="sm"
                    options={[
                      {
                        key: "all",
                        label: "All brands",
                        count: p.brands.length,
                      },
                      {
                        key: "attention",
                        label: "Needs attention",
                        count: attentionCount,
                      },
                      {
                        key: "top_converting",
                        label: "Top converting",
                        count: topConvertingCount,
                      },
                    ]}
                    value={triage}
                    onChange={handleTriageChange}
                    ariaLabel="Filter portfolio brands"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Instant brand search */}
                <div className="relative flex items-center">
                  <Search
                    size={12.5}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-2.5"
                    style={META}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search brands…"
                    aria-label="Search brands"
                    data-testid="portfolio-search-input"
                    className="spark-input rounded-lg pl-7 pr-6 py-1 text-xs w-44 sm:w-52 outline-none"
                  />
                  {search ? (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear brand search"
                      className="absolute right-1.5 inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer"
                      style={META}
                    >
                      <X size={12} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                {/* Copy Portfolio Leadership Brief */}
                <button
                  type="button"
                  data-testid="portfolio-copy-leadership-brief"
                  onClick={() => void handleCopyExecutiveBrief()}
                  className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Copy leadership rollup of date window, totals, period deltas, top converters, and flagged brands"
                >
                  {briefCopied ? (
                    <Check size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Copy size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>
                    {briefCopied ? "Brief copied" : "Copy Portfolio Brief"}
                  </span>
                </button>

                {/* Export CSV */}
                <button
                  type="button"
                  data-testid="portfolio-export-csv-btn"
                  onClick={handleExportCsv}
                  className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Mobile stacked brand cards */}
            <div
              data-testid="portfolio-mobile-cards"
              className="md:hidden divide-y"
              style={{ borderColor: "var(--spark-border)" }}
            >
              {visibleBrands.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs" style={META}>
                  No brands match the active filter.{" "}
                  <button
                    type="button"
                    onClick={resetMatrixFilters}
                    className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                    style={TEXT}
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                visibleBrands.map((b) => {
                  const reasons = brandAttentionReasons(b);
                  const hasPacing =
                    b.budgetTarget > 0 ||
                    (typeof b.pacingPct === "number" &&
                      Number.isFinite(b.pacingPct));
                  const pacingNum = b.pacingPct ?? 0;
                  const pacingBadge = hasPacing
                    ? pacingNum > OVER_BUDGET_THRESHOLD
                      ? {
                          label: `Over budget · ${Math.round(pacingNum)}%`,
                          style: {
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-ink)",
                            border: "1px solid var(--spark-warn-border)",
                          },
                        }
                      : pacingNum < LOW_PACING_THRESHOLD
                        ? {
                            label: `Behind pace · ${Math.round(pacingNum)}%`,
                            style: {
                              background: "var(--spark-warn-bg)",
                              color: "var(--spark-warn-ink)",
                              border: "1px solid var(--spark-warn-border)",
                            },
                          }
                        : {
                            label: `On pace · ${Math.round(pacingNum)}%`,
                            style: {
                              background: "var(--spark-ok-bg)",
                              color: "var(--spark-ok-ink)",
                              border: "1px solid var(--spark-ok-border)",
                            },
                          }
                    : {
                        label: "No budget cap",
                        style: {
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        },
                      };
                  return (
                    <article
                      key={b.tenantUuid}
                      className="p-4 space-y-3"
                      style={{ borderColor: "var(--spark-border)" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBrand(b.tenantUuid, b.tenantId, "/")
                            }
                            className="text-left text-sm font-semibold truncate hover:underline bg-transparent border-0 p-0 cursor-pointer max-w-full"
                            style={TEXT}
                          >
                            {b.tenantName}
                          </button>
                          {reasons.length > 0 ? (
                            <p
                              className="text-xs font-medium m-0 mt-0.5"
                              style={{ color: "var(--spark-warn-ink)" }}
                            >
                              {reasons.join(" · ")}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className="shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold tab-num whitespace-nowrap"
                          style={pacingBadge.style}
                        >
                          {pacingBadge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div
                          className="rounded-lg px-2.5 py-2"
                          style={{
                            background: "var(--spark-surface-2)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        >
                          <span className="block text-xs" style={META}>
                            Sampled
                          </span>
                          <span className="font-semibold tab-num" style={TEXT}>
                            {b.consumersSampled.toLocaleString("en-US")}
                          </span>
                        </div>
                        <div
                          className="rounded-lg px-2.5 py-2"
                          style={{
                            background: "var(--spark-surface-2)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        >
                          <span className="block text-xs" style={META}>
                            Units sold
                          </span>
                          <span className="font-semibold tab-num" style={TEXT}>
                            {b.unitsSold.toLocaleString("en-US")}
                          </span>
                        </div>
                        <div
                          className="rounded-lg px-2.5 py-2"
                          style={{
                            background: "var(--spark-surface-2)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        >
                          <span className="block text-xs" style={META}>
                            Conv %
                          </span>
                          <span
                            className="font-semibold tab-num"
                            style={{
                              color:
                                b.conversionPct != null &&
                                (p.overallConversionPct == null ||
                                  b.conversionPct >= p.overallConversionPct)
                                  ? "var(--spark-ok-ink)"
                                  : "var(--spark-text)",
                            }}
                          >
                            {b.conversionPct != null
                              ? `${b.conversionPct.toFixed(1)}%`
                              : "—"}
                          </span>
                          <ConversionBase base={b.conversionBase} />
                        </div>
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 text-xs flex-wrap"
                        style={SECONDARY}
                      >
                        <div className="flex items-center gap-3 tab-num">
                          <span>
                            {eventsLabel(b.eventsApproved)}
                          </span>
                          <span>{money(b.spendAmount)}</span>
                          {b.pendingRecaps > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenBrand(
                                  b.tenantUuid,
                                  b.tenantId,
                                  "/approvals",
                                )
                              }
                              className="chip chip-sm chip-orange cursor-pointer"
                            >
                              {b.pendingRecaps} pending
                            </button>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBrand(
                                b.tenantUuid,
                                b.tenantId,
                                "/roi-pacing",
                              )
                            }
                            className="spark-btn-ghost !py-1 !px-2 !text-xs font-semibold cursor-pointer"
                          >
                            Pacing
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBrand(b.tenantUuid, b.tenantId, "/")
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                          >
                            Workspace
                            <ArrowRight
                              size={11}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto spark-table-scroll">
              <table
                className="w-full text-xs"
                style={{ borderCollapse: "collapse" }}
              >
                <thead>
                  <tr
                    style={{
                      color: "var(--spark-text-meta)",
                      borderBottom: "1px solid var(--spark-border)",
                      background: "var(--spark-surface)",
                    }}
                  >
                    {columns.map((col, idx) => {
                      const active = sortKey === col.key;
                      const isFirst = idx === 0;
                      return (
                        <th
                          key={col.key}
                          aria-sort={
                            active
                              ? sortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                          className={`${
                            col.align === "right" ? "text-right" : "text-left"
                          } p-3 font-semibold whitespace-nowrap ${
                            isFirst ? "sticky left-0 z-[3]" : ""
                          }`.trim()}
                          style={
                            isFirst
                              ? {
                                  background: "var(--spark-surface)",
                                  borderRight:
                                    "1px solid var(--spark-hairline, var(--spark-border))",
                                  boxShadow:
                                    "4px 0 8px -4px rgba(0, 0, 0, 0.14)",
                                }
                              : undefined
                          }
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={`inline-flex items-center gap-1 cursor-pointer hover:underline bg-transparent border-0 p-0 text-xs font-semibold ${
                              col.align === "right" ? "flex-row-reverse" : ""
                            }`}
                            style={{
                              color: active
                                ? "var(--spark-text)"
                                : "var(--spark-text-meta)",
                            }}
                          >
                            <span>{col.label}</span>
                            <ArrowDownUp
                              size={10.5}
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                          </button>
                        </th>
                      );
                    })}
                    <th className="text-right p-3 font-semibold whitespace-nowrap">
                      POS Feeds
                    </th>
                    <th className="text-right p-3 font-semibold whitespace-nowrap">
                      Open
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBrands.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="py-8 text-center text-xs"
                        style={META}
                      >
                        No brands match the active filter.{" "}
                        <button
                          type="button"
                          onClick={resetMatrixFilters}
                          className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                          style={TEXT}
                        >
                          Reset filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    visibleBrands.map((b) => {
                      const reasons = brandAttentionReasons(b);
                      const sampledBarPct = computeMicroBarPct(
                        b.consumersSampled,
                        maxSampled,
                      );
                      const soldBarPct = computeMicroBarPct(
                        b.unitsSold,
                        maxSold,
                      );
                      const hasBudget = b.budgetTarget > 0;
                      const pacingNum = b.pacingPct ?? 0;
                      const pacingFillPct = Math.min(
                        100,
                        Math.max(0, Math.round(pacingNum)),
                      );
                      const pacingBarColor =
                        pacingNum > OVER_BUDGET_THRESHOLD
                          ? "var(--spark-warn-ink)"
                          : pacingNum < LOW_PACING_THRESHOLD
                            ? "var(--spark-orange)"
                            : "var(--spark-ok-ink)";
                      return (
                        <tr
                          key={b.tenantUuid}
                          style={{
                            borderBottom: "1px solid var(--spark-border)",
                          }}
                        >
                          {/* Sticky Brand column */}
                          <td
                            className="sticky left-0 z-[1] p-3 font-semibold text-sm max-w-[220px]"
                            style={{
                              ...TEXT,
                              background: "var(--spark-surface)",
                              borderRight:
                                "1px solid var(--spark-hairline, var(--spark-border))",
                              boxShadow: "4px 0 8px -4px rgba(0, 0, 0, 0.12)",
                            }}
                            title={b.tenantName}
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenBrand(b.tenantUuid, b.tenantId, "/")
                                }
                                className="block text-left font-semibold truncate hover:underline bg-transparent border-0 p-0 cursor-pointer max-w-full"
                                style={TEXT}
                              >
                                {b.tenantName}
                              </button>
                              {reasons.length > 0 ? (
                                <span
                                  className="block text-xs font-medium truncate mt-0.5"
                                  style={{ color: "var(--spark-warn-ink)" }}
                                >
                                  {reasons[0]}
                                </span>
                              ) : null}
                            </div>
                          </td>

                          {/* Events with an approved recap */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <CheckCircle2
                                size={11}
                                style={META}
                                aria-hidden="true"
                              />
                              {b.eventsApproved.toLocaleString("en-US")}
                            </span>
                          </td>

                          {/* Sampled + volume micro-bar */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            <div className="inline-flex flex-col items-end min-w-[72px]">
                              <span className="font-semibold">
                                {b.consumersSampled.toLocaleString("en-US")}
                              </span>
                              <span
                                aria-hidden="true"
                                data-volume-microbar="sampled"
                                className="block w-full h-1 rounded-full mt-1 overflow-hidden"
                                style={{
                                  background: "rgba(var(--spark-ink-rgb), 0.08)",
                                }}
                              >
                                <span
                                  className="block h-full rounded-full"
                                  style={{
                                    width: `${sampledBarPct}%`,
                                    background: "var(--spark-sky)",
                                  }}
                                />
                              </span>
                            </div>
                          </td>

                          {/* Units Sold + volume micro-bar */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            <div className="inline-flex flex-col items-end min-w-[68px]">
                              <span className="font-semibold">
                                {b.unitsSold.toLocaleString("en-US")}
                              </span>
                              <span
                                aria-hidden="true"
                                data-volume-microbar="sold"
                                className="block w-full h-1 rounded-full mt-1 overflow-hidden"
                                style={{
                                  background: "rgba(var(--spark-ink-rgb), 0.08)",
                                }}
                              >
                                <span
                                  className="block h-full rounded-full"
                                  style={{
                                    width: `${soldBarPct}%`,
                                    background: "var(--spark-ok-ink)",
                                  }}
                                />
                              </span>
                            </div>
                          </td>

                          {/* Conv % */}
                          <td
                            className="p-3 text-right tab-num font-semibold whitespace-nowrap"
                            style={{
                              color:
                                b.conversionPct != null &&
                                (p.overallConversionPct == null ||
                                  b.conversionPct >= p.overallConversionPct)
                                  ? "var(--spark-ok-ink)"
                                  : "var(--spark-text)",
                            }}
                          >
                            {b.conversionPct != null
                              ? `${b.conversionPct.toFixed(1)}%`
                              : "—"}
                            <ConversionBase base={b.conversionBase} />
                          </td>

                          {/* Spend / Pacing + inline pacing progress bar */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            <div className="inline-flex flex-col items-end min-w-[118px]">
                              <span className="font-medium">
                                {money(b.spendAmount)}
                              </span>
                              {hasBudget ? (
                                <>
                                  <span
                                    className="text-xs"
                                    style={{
                                      color:
                                        pacingNum > OVER_BUDGET_THRESHOLD
                                          ? "var(--spark-warn-ink)"
                                          : "var(--spark-text-meta)",
                                    }}
                                  >
                                    {b.pacingPct?.toFixed(0) ?? "0"}% of{" "}
                                    {money(b.budgetTarget)}
                                  </span>
                                  <span
                                    role="progressbar"
                                    aria-label={`${b.tenantName} budget pacing`}
                                    aria-valuenow={Math.round(pacingNum)}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    data-pacing-bar="true"
                                    className="block w-full h-1.5 rounded-full mt-1 overflow-hidden"
                                    style={{
                                      background:
                                        "rgba(var(--spark-ink-rgb), 0.09)",
                                    }}
                                  >
                                    <span
                                      className="block h-full rounded-full"
                                      style={{
                                        width: `${pacingFillPct}%`,
                                        background: pacingBarColor,
                                      }}
                                    />
                                  </span>
                                </>
                              ) : (
                                <span className="text-xs" style={META}>
                                  No cap set
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Pending recaps */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            {b.pendingRecaps > 0 ? (
                              <button
                                type="button"
                                data-testid={`portfolio-pending-drill-${b.tenantUuid}`}
                                onClick={() =>
                                  onOpenBrand(b.tenantUuid, b.tenantId, "/approvals")
                                }
                                title={`Review ${b.pendingRecaps} pending ${b.pendingRecaps === 1 ? "recap" : "recaps"} for ${b.tenantName}`}
                                className="chip chip-sm chip-orange cursor-pointer hover:opacity-85 transition"
                              >
                                {b.pendingRecaps} pending
                              </button>
                            ) : (
                              <span style={META}>0</span>
                            )}
                          </td>

                          {/* Next 30d */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            {b.upcomingShifts > 0 ? (
                              <button
                                type="button"
                                data-testid={`portfolio-upcoming-drill-${b.tenantUuid}`}
                                onClick={() =>
                                  onOpenBrand(b.tenantUuid, b.tenantId, "/upcoming")
                                }
                                title={`Open upcoming schedule for ${b.tenantName}`}
                                className="inline-flex items-center gap-1 font-medium cursor-pointer bg-transparent border-0 p-0 hover:underline underline-offset-2"
                                style={TEXT}
                              >
                                <Calendar size={11} aria-hidden="true" />{" "}
                                {b.upcomingShifts}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1" style={META}>
                                <Calendar size={11} aria-hidden="true" /> 0
                              </span>
                            )}
                          </td>

                          {/* POS Feeds */}
                          <td className="p-3 text-right tab-num whitespace-nowrap">
                            {b.posActiveImports > 0 ? (
                              <span className="chip chip-sm chip-lime">
                                <TrendingUp size={10} aria-hidden="true" />{" "}
                                {b.posActiveImports}
                              </span>
                            ) : (
                              <span style={META}>—</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenBrand(b.tenantUuid, b.tenantId, "/")
                                }
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold cursor-pointer"
                                style={{
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                }}
                              >
                                Workspace{" "}
                                <ArrowRight size={11} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenBrand(
                                    b.tenantUuid,
                                    b.tenantId,
                                    "/roi-pacing",
                                  )
                                }
                                className="rounded-lg px-2 py-1 font-semibold cursor-pointer"
                                style={{
                                  background: "var(--spark-surface-2)",
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                              >
                                Pacing
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {visibleBrands.length > 0 ? (
                  <tfoot>
                    <tr
                      className="font-semibold"
                      style={{
                        background: "var(--spark-surface-2)",
                        borderTop: "2px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <td
                        className="sticky left-0 z-[3] p-3 whitespace-nowrap"
                        style={{
                          background: "var(--spark-surface-2)",
                          borderRight: "1px solid var(--spark-border)",
                          boxShadow: "4px 0 8px -4px rgba(0, 0, 0, 0.12)",
                        }}
                      >
                        Portfolio Totals
                        <span
                          className="ml-1.5 text-xs font-normal"
                          style={META}
                        >
                          ({visibleBrands.length})
                        </span>
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.events.toLocaleString("en-US")}
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.sampled.toLocaleString("en-US")}
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.sold.toLocaleString("en-US")}
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.conversion.pct != null
                          ? `${footerTotals.conversion.pct.toFixed(1)}%`
                          : "—"}
                        <ConversionBase base={footerTotals.conversion.base} />
                      </td>
                      <td className="p-3 text-right tab-num whitespace-nowrap">
                        {money(footerTotals.spend)}
                        {footerTotals.pacingPct != null ? (
                          <span
                            className="ml-1 text-xs font-normal"
                            style={META}
                          >
                            ({footerTotals.pacingPct}%)
                          </span>
                        ) : null}
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.pending.toLocaleString("en-US")}
                      </td>
                      <td className="p-3 text-right tab-num">
                        {footerTotals.upcoming.toLocaleString("en-US")}
                      </td>
                      <td className="p-3 text-right tab-num" style={META}>
                        —
                      </td>
                      <td className="p-3" />
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>

            <p className="px-5 py-3 text-xs m-0" style={META}>
              {p.caveat}
            </p>
          </section>
        </>
      )}
    </div>
  );
};

export const PortfolioSkeleton: React.FC = () => (
  <div
    data-testid="portfolio-loading-skeleton"
    aria-busy="true"
    aria-label="Loading multi-brand portfolio"
    className="space-y-6"
  >
    {/* 5-up fused KPI header skeleton */}
    <section className="spark-card overflow-hidden">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={`px-3.5 py-3 sm:px-4 sm:py-3.5 space-y-2.5 ${
              idx >= 2 ? "lg:!border-t-0" : ""
            }`.trim()}
            style={{
              borderLeft:
                idx > 0
                  ? "1px solid var(--spark-hairline, var(--spark-border))"
                  : undefined,
              borderTop:
                idx >= 2
                  ? "1px solid var(--spark-hairline, var(--spark-border))"
                  : undefined,
            }}
          >
            <div className="skeleton-block h-3 w-24 rounded" />
            <div className="skeleton-block h-7 w-24 rounded-md" />
            <div className="skeleton-block h-4 w-20 rounded-md" />
            <div className="skeleton-block h-3 w-28 rounded" />
          </div>
        ))}
      </div>
    </section>

    {/* 6-row brand comparison table skeleton */}
    <section className="spark-card overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <div className="skeleton-block h-4 w-56 rounded" />
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-7 w-44 rounded-lg" />
          <div className="skeleton-block h-7 w-28 rounded-lg" />
          <div className="skeleton-block h-7 w-24 rounded-lg" />
        </div>
      </div>
      <div>
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-5 py-3.5"
            style={{
              borderBottom:
                row < 5 ? "1px solid var(--spark-border)" : undefined,
            }}
          >
            <div className="space-y-1.5 min-w-0">
              <div className="skeleton-block h-4 w-40 rounded" />
              <div className="skeleton-block h-2.5 w-24 rounded" />
            </div>
            <div className="flex items-center gap-5 shrink-0">
              <div className="skeleton-block h-4 w-10 rounded hidden sm:block" />
              <div className="skeleton-block h-4 w-16 rounded" />
              <div className="skeleton-block h-4 w-16 rounded" />
              <div className="skeleton-block h-4 w-12 rounded hidden md:block" />
              <div className="skeleton-block h-4 w-24 rounded hidden lg:block" />
              <div className="skeleton-block h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </section>
  </div>
);

function sharedPeriodToPortfolioPreset(
  period: SharedReportingPeriod | null | undefined,
): RangePreset {
  if (period === "90d" || period === "180d") return "90d";
  if (period === "ytd") return "ytd";
  return "30d";
}

const PortfolioBody: React.FC<{ preset: RangePreset }> = ({ preset }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isClient } = useSparkRole();
  const { startDate, endDate } = useMemo(() => rangeDates(preset), [preset]);

  const data = useLazyLoadQuery<PortfolioQueriesMultiBrandPortfolioQuery>(
    MultiBrandPortfolioQuery,
    { startDate, endDate },
    { fetchPolicy: "store-and-network" },
  );
  const p = data?.multiBrandPortfolio;

  const openBrand = useCallback(
    (tenantUuid: string, tenantId: string, path: string) => {
      const matched = p?.brands.find((b) => b.tenantUuid === tenantUuid);
      const resolvedPath =
        isClient && path === "/approvals" ? "/my-approvals" : path;
      switchWorkspace(
        {
          uuid: tenantUuid,
          id: tenantId,
          requestUrlName: matched?.tenantName ?? null,
        },
        {
          pathname: location.pathname,
          search: location.search,
          hash: location.hash,
          isClient,
          targetPath: resolvedPath,
          replace: false,
          navigate,
        },
      );
    },
    [p, isClient, location.pathname, location.search, location.hash, navigate],
  );

  if (!p) {
    return (
      <SparkEmptyState
        title="Portfolio view requires multi-brand access"
        body="Once your account is connected to two or more brands (or a brand group), you can review combined pacing, sampling velocity, approvals, and upcoming activations here."
      />
    );
  }

  return <PortfolioBodyView portfolio={p} onOpenBrand={openBrand} />;
};

export const SparkPortfolio: React.FC = () => {
  const storedPeriod = useReportingPeriodStore((s) => s.period);
  const [preset, setPreset] = useState<RangePreset>(() =>
    storedPeriod ? sharedPeriodToPortfolioPreset(storedPeriod) : "30d",
  );
  const prevStoredPeriodRef = useRef(storedPeriod);

  useEffect(() => {
    if (storedPeriod === prevStoredPeriodRef.current) return;
    prevStoredPeriodRef.current = storedPeriod;
    if (storedPeriod) {
      setPreset(sharedPeriodToPortfolioPreset(storedPeriod));
    }
  }, [storedPeriod]);

  const handlePresetChange = useCallback((next: RangePreset) => {
    setPreset(next);
    if (next === "30d" || next === "90d" || next === "ytd") {
      prevStoredPeriodRef.current = next;
      useReportingPeriodStore.getState().setPeriod(next);
    }
  }, []);

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="Multi-Brand Executive Portfolio"
          title="Portfolio Overview"
          support="Aggregate sampling velocity, conversion, monthly budget burn, pending approvals, and upcoming schedule across every brand you manage."
          action={
            <div data-testid="portfolio-range-pills">
              <LeafTabs<RangePreset>
                size="sm"
                options={RANGE_OPTIONS}
                value={preset}
                onChange={handlePresetChange}
                ariaLabel="Portfolio date range"
              />
            </div>
          }
        />

        <Suspense fallback={<PortfolioSkeleton />}>
          <PortfolioBody preset={preset} />
        </Suspense>
      </div>
    </Layout>
  );
};

export default SparkPortfolio;
