import { RateCardSheet } from "./RateCardSheet";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { Link, useSearchParams } from "react-router";
import { fetchQuery } from "relay-runtime";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Search,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { CampaignCostQuery } from "@/api/queries/CampaignCostQuery";
import type { CampaignCostQuery as CampaignCostQueryType } from "@api/queries/__generated__/CampaignCostQuery.graphql";
import { ClientLiveTokenQuery } from "@/api/queries/ClientLiveTokenQuery";
import type { ClientLiveTokenQuery as ClientLiveTokenQueryType } from "@api/queries/__generated__/ClientLiveTokenQuery.graphql";
import { useAlertStore } from "@/store/alertStore";
import {
  normalizeSharedPeriod,
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { parseLocaleNumber } from "@/utils";
import { clientLivePublicUrl } from "@/utils/publicHosts";

/**
 * Campaign cost & live agency gross margin — per-brand labor, receipt spend,
 * live billable/invoiced revenue from invoices + rate cards, real gross margin
 * (% and $), and unbilled completed shift exposure.
 */
type Report = CampaignCostQueryType["response"]["campaignCost"];
type Row = Report["rows"][number];

type CostPeriodPreset = "30d" | "90d" | "ytd" | "custom";
/** Shifts with no rate card have no price yet, which is not the same as $0. */
function unbilledFigure(r: {
  unbilledEventsCount: number;
  unbilledEstimatedRevenue: number;
}): string {
  return r.unbilledEventsCount > 0 && r.unbilledEstimatedRevenue <= 0
    ? "No rate card"
    : money(r.unbilledEstimatedRevenue);
}

type CostMarginTriage = "all" | "low_margin" | "unbilled";
type SortDir = "asc" | "desc";
type CostSortKey =
  | "tenantName"
  | "events"
  | "hours"
  | "laborCost"
  | "spend"
  | "totalCost"
  | "costPerSample"
  | "costPerUnitSold"
  | "revenue"
  | "margin"
  | "unbilledEventsCount";

const LOW_SAMPLE_UNITS_THRESHOLD = 10;
const LOW_MARGIN_PCT_THRESHOLD = 25;

const PERIOD_OPTIONS: ReadonlyArray<LeafTabOption<CostPeriodPreset>> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

type BrandRowFinance = {
  revenue: number | null;
  margin: number | null;
  marginPct: number | null;
  isManual: boolean;
};

function isLowMarginBrand(fin: BrandRowFinance | undefined): boolean {
  if (!fin) return false;
  if (fin.marginPct != null && Number.isFinite(fin.marginPct)) {
    return fin.marginPct < LOW_MARGIN_PCT_THRESHOLD;
  }
  if (fin.margin != null && Number.isFinite(fin.margin)) {
    return fin.margin < 0;
  }
  return false;
}

const money = (n: number | null | undefined): string =>
  n == null
    ? "—"
    : `$${n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

const fmtPct = (n: number | null | undefined): string =>
  n == null ? "" : `${n.toFixed(1)}%`;

const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

function presetFromSharedPeriod(
  period: SharedReportingPeriod | null | undefined,
): CostPeriodPreset {
  if (period === "90d" || period === "180d") return "90d";
  if (period === "ytd") return "ytd";
  return "30d";
}

function datesForCostPreset(
  preset: Exclude<CostPeriodPreset, "custom">,
  now: Date = new Date(),
): { start: string; end: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endIso = ymd(end);
  if (preset === "ytd") {
    return { start: `${end.getFullYear()}-01-01`, end: endIso };
  }
  const days = preset === "90d" ? 89 : 29;
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  return { start: ymd(start), end: endIso };
}

/** The server holds these back until every shift has a pay rate, so spend alone never reads as the cost. */
const RATES_HELD = "Hidden until every shift has a pay rate";
const ratesHeld = (r: Row): boolean =>
  (r.costPerSample == null && r.samples > 0) || (r.costPerUnitSold == null && r.unitsSold > 0);

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function buildCampaignMarginBrief(args: {
  startDate: string;
  endDate: string;
  rows: readonly Row[];
  rowFinance: Map<string, BrandRowFinance>;
  totals: {
    events: number;
    hours: number;
    labor: number;
    spend: number;
    totalCost: number;
    revenue: number | null;
    invoicedRevenue: number;
    margin: number | null;
    marginPct: number | null;
    unbilledEventsCount: number;
    unbilledEstimatedRevenue: number;
  };
  filterSummary?: string;
}): string {
  const { startDate, endDate, rows, rowFinance, totals, filterSummary } = args;
  const marginStr =
    totals.margin != null
      ? `${money(totals.margin)}${
          totals.marginPct != null ? ` (${fmtPct(totals.marginPct)})` : ""
        }`
      : "—";
  const revStr =
    totals.revenue != null
      ? `${money(totals.revenue)}${
          totals.invoicedRevenue > 0
            ? ` (${money(totals.invoicedRevenue)} invoiced)`
            : ""
        }`
      : "—";

  const lowMarginBrands = rows
    .filter((r) => isLowMarginBrand(rowFinance.get(r.tenantId)))
    .sort(
      (a, b) =>
        (rowFinance.get(a.tenantId)?.marginPct ?? Number.NEGATIVE_INFINITY) -
        (rowFinance.get(b.tenantId)?.marginPct ?? Number.NEGATIVE_INFINITY),
    );
  const unbilledBrands = rows
    .filter((r) => r.unbilledEventsCount > 0)
    .sort((a, b) => b.unbilledEstimatedRevenue - a.unbilledEstimatedRevenue);

  const lines = [
    `Brand Margin Brief (${startDate} to ${endDate}${filterSummary ? ` · ${filterSummary}` : ""})`,
    `Active brands: ${rows.length} · Events: ${totals.events} · Hours: ${totals.hours.toFixed(1)}`,
    `Billable revenue: ${revStr}`,
    `Total cost: ${money(totals.totalCost)} (Labor ${money(totals.labor)} + Spend ${money(totals.spend)})`,
    `Gross margin: ${marginStr}`,
    `Unbilled exposure: ${unbilledFigure(totals)} (${totals.unbilledEventsCount} shift${totals.unbilledEventsCount === 1 ? "" : "s"})`,
  ];

  if (lowMarginBrands.length > 0) {
    const topLow = lowMarginBrands
      .slice(0, 3)
      .map((r) => {
        const fin = rowFinance.get(r.tenantId);
        const pct = fin?.marginPct != null ? fmtPct(fin.marginPct) : "—";
        return `${r.tenantName} (${money(fin?.margin)} / ${pct})`;
      })
      .join("; ");
    lines.push(`Low margin (<25%, ${lowMarginBrands.length}): ${topLow}`);
  }

  if (unbilledBrands.length > 0) {
    const topUnbilled = unbilledBrands
      .slice(0, 3)
      .map(
        (r) =>
          `${r.tenantName} (${r.unbilledEventsCount} shift${r.unbilledEventsCount === 1 ? "" : "s"}, ${unbilledFigure(r)})`,
      )
      .join("; ");
    lines.push(`Top unbilled exposure: ${topUnbilled}`);
  }

  return lines.join("\n");
}

const SortGlyph: React.FC<{
  column: CostSortKey;
  activeKey: CostSortKey;
  dir: SortDir;
}> = ({ column, activeKey, dir }) => {
  if (activeKey === column) {
    return dir === "asc" ? (
      <ArrowUp size={12} strokeWidth={1.75} aria-hidden="true" />
    ) : (
      <ArrowDown size={12} strokeWidth={1.75} aria-hidden="true" />
    );
  }
  return (
    <ArrowUpDown
      size={12}
      strokeWidth={1.75}
      className="opacity-45"
      aria-hidden="true"
    />
  );
};

const Inner: React.FC<{
  startDate: string;
  endDate: string;
  initialFilter?: CostMarginTriage;
  initialSearch?: string;
}> = ({ startDate, endDate, initialFilter, initialSearch = "" }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [rateCardBrand, setRateCardBrand] = useState<Row | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<CampaignCostQueryType>(
    CampaignCostQuery,
    { startDate, endDate },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const report = data?.campaignCost;
  const rows: Row[] = useMemo(
    () => (report?.rows ?? []) as Row[],
    [report?.rows],
  );
  // Optional manual revenue override — only populated when a user explicitly
  // types a revenue estimate for a brand row without an active rate card.
  const [revenueOverrides, setRevenueOverrides] = useState<
    Record<string, string>
  >({});
  const [marginTriage, setMarginTriage] = useState<CostMarginTriage>(
    initialFilter ?? "all",
  );
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState<{ key: CostSortKey; dir: SortDir }>({
    key: "totalCost",
    dir: "desc",
  });
  const env = useRelayEnvironment();
  const [copied, setCopied] = useState<string | null>(null);
  const [briefCopied, setBriefCopied] = useState(false);
  const briefCopyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (briefCopyTimerRef.current != null) {
        window.clearTimeout(briefCopyTimerRef.current);
      }
    },
    [],
  );

  const shareLive = (tenantId: string) => {
    fetchQuery<ClientLiveTokenQueryType>(env, ClientLiveTokenQuery, {
      tenantId,
    })
      .toPromise()
      .then((res) => {
        const token = res?.clientLiveToken;
        if (!token) return;
        const url = clientLivePublicUrl(token);
        navigator.clipboard?.writeText(url).catch(() => {});
        setCopied(tenantId);
        window.setTimeout(
          () => setCopied((c) => (c === tenantId ? null : c)),
          2500,
        );
      })
      .catch(() => {});
  };

  const hasManualOverrides = useMemo(
    () => Object.values(revenueOverrides).some((v) => v.trim() !== ""),
    [revenueOverrides],
  );

  const rowFinance = useMemo(() => {
    const map = new Map<string, BrandRowFinance>();
    for (const r of rows) {
      const rawOverride = revenueOverrides[r.tenantId];
      const parsedOverride = parseLocaleNumber(rawOverride);
      if (r.billableRevenue == null && parsedOverride !== null) {
        const margin = parsedOverride - r.totalCost;
        const marginPct =
          parsedOverride > 0 ? (margin / parsedOverride) * 100 : null;
        map.set(r.tenantId, {
          revenue: parsedOverride,
          margin,
          marginPct,
          isManual: true,
        });
      } else if (r.billableRevenue != null) {
        const margin = r.grossMargin ?? r.billableRevenue - r.totalCost;
        const marginPct =
          r.grossMarginPct ??
          (r.billableRevenue > 0 ? (margin / r.billableRevenue) * 100 : null);
        map.set(r.tenantId, {
          revenue: r.billableRevenue,
          margin,
          marginPct,
          isManual: false,
        });
      } else {
        map.set(r.tenantId, {
          revenue: null,
          margin: null,
          marginPct: null,
          isManual: false,
        });
      }
    }
    return map;
  }, [rows, revenueOverrides]);

  const lowMarginCount = useMemo(
    () => rows.filter((r) => isLowMarginBrand(rowFinance.get(r.tenantId))).length,
    [rows, rowFinance],
  );

  const unbilledBrandCount = useMemo(
    () => rows.filter((r) => r.unbilledEventsCount > 0).length,
    [rows],
  );

  const marginTriageOptions = useMemo<
    readonly LeafTabOption<CostMarginTriage>[]
  >(
    () => [
      {
        key: "all",
        label: "All",
        count: rows.length,
        title: "Show all active brands in this reporting window",
      },
      {
        key: "low_margin",
        label: "Low margin (<25%)",
        count: lowMarginCount,
        title: "Isolate brands with gross margin below 25%",
      },
      {
        key: "unbilled",
        label: "Unbilled",
        count: unbilledBrandCount,
        title: "Isolate brands with unbilled completed shifts",
      },
    ],
    [rows.length, lowMarginCount, unbilledBrandCount],
  );

  const isFiltered = search.trim().length > 0 || marginTriage !== "all";

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (
        marginTriage === "low_margin" &&
        !isLowMarginBrand(rowFinance.get(r.tenantId))
      ) {
        return false;
      }
      if (marginTriage === "unbilled" && r.unbilledEventsCount <= 0) {
        return false;
      }
      if (q && !r.tenantName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, marginTriage, rowFinance, search]);

  const sortedRows = useMemo(() => {
    const dir = sort.dir === "asc" ? 1 : -1;
    const compareNullableNum = (
      av: number | null | undefined,
      bv: number | null | undefined,
    ) => {
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av - bv) * dir;
    };
    return [...filteredRows].sort((a, b) => {
      switch (sort.key) {
        case "tenantName":
          return a.tenantName.localeCompare(b.tenantName) * dir;
        case "events":
          return (a.events - b.events) * dir;
        case "hours":
          return (a.hours - b.hours) * dir;
        case "laborCost":
          return (a.laborCost - b.laborCost) * dir;
        case "spend":
          return (a.spend - b.spend) * dir;
        case "totalCost":
          return (a.totalCost - b.totalCost) * dir;
        case "costPerSample":
          return compareNullableNum(a.costPerSample, b.costPerSample);
        case "costPerUnitSold":
          return compareNullableNum(a.costPerUnitSold, b.costPerUnitSold);
        case "revenue":
          return compareNullableNum(
            rowFinance.get(a.tenantId)?.revenue,
            rowFinance.get(b.tenantId)?.revenue,
          );
        case "margin":
          return compareNullableNum(
            rowFinance.get(a.tenantId)?.margin,
            rowFinance.get(b.tenantId)?.margin,
          );
        case "unbilledEventsCount":
          return (a.unbilledEventsCount - b.unbilledEventsCount) * dir;
      }
    });
  }, [filteredRows, rowFinance, sort]);

  const visibleStats = useMemo(() => {
    let events = 0;
    let shifts = 0;
    let hours = 0;
    let labor = 0;
    let spend = 0;
    let totalCost = 0;
    let samples = 0;
    let unitsSold = 0;
    let revSum = 0;
    let invoicedSum = 0;
    let anyRev = false;
    let unbilledEvents = 0;
    let unbilledEstRev = 0;
    let maxCost = 0;
    let maxMargin = 0;

    for (const r of sortedRows) {
      events += r.events;
      shifts += r.shifts;
      hours += r.hours;
      labor += r.laborCost;
      spend += r.spend;
      totalCost += r.totalCost;
      samples += r.samples;
      unitsSold += r.unitsSold;
      unbilledEvents += r.unbilledEventsCount;
      unbilledEstRev += r.unbilledEstimatedRevenue;
      if (r.invoicedRevenue != null) invoicedSum += r.invoicedRevenue;
      if (r.totalCost > maxCost) maxCost = r.totalCost;
      const fin = rowFinance.get(r.tenantId);
      if (fin?.revenue != null) {
        revSum += fin.revenue;
        anyRev = true;
      }
      if (fin?.margin != null && Math.abs(fin.margin) > maxMargin) {
        maxMargin = Math.abs(fin.margin);
      }
    }

    const useReportTotals = !isFiltered && report != null;
    const finalLabor = useReportTotals ? report.totalLabor : labor;
    const finalSpend = useReportTotals ? report.totalSpend : spend;
    const finalCost = useReportTotals ? report.totalCost : totalCost;
    const finalInvoiced = useReportTotals
      ? (report.invoicedRevenue ?? 0)
      : invoicedSum;
    const finalUnbilledEvents = useReportTotals
      ? report.unbilledEventsCount
      : unbilledEvents;
    const finalUnbilledEstRev = useReportTotals
      ? report.unbilledEstimatedRevenue
      : unbilledEstRev;

    let finalRev: number | null;
    let finalMargin: number | null;
    let finalMarginPct: number | null;

    if (useReportTotals && !hasManualOverrides) {
      finalRev = report.billableRevenue ?? null;
      finalMargin = report.grossMargin ?? null;
      finalMarginPct = report.grossMarginPct ?? null;
    } else if (anyRev) {
      finalRev = revSum;
      finalMargin = revSum - finalCost;
      finalMarginPct = revSum > 0 ? (finalMargin / revSum) * 100 : null;
    } else {
      finalRev = null;
      finalMargin = null;
      finalMarginPct = null;
    }

    return {
      events,
      shifts,
      hours,
      labor: finalLabor,
      spend: finalSpend,
      totalCost: finalCost,
      samples,
      unitsSold,
      revenue: finalRev,
      invoicedRevenue: finalInvoiced,
      margin: finalMargin,
      marginPct: finalMarginPct,
      unbilledEventsCount: finalUnbilledEvents,
      unbilledEstimatedRevenue: finalUnbilledEstRev,
      maxTotalCost: maxCost,
      maxAbsMargin: maxMargin,
    };
  }, [sortedRows, isFiltered, report, hasManualOverrides, rowFinance]);

  const resetFilters = useCallback(() => {
    setSearch("");
    setMarginTriage("all");
  }, []);

  const handleCopyMarginBrief = useCallback(async () => {
    if (!report || sortedRows.length === 0) return;
    const activeFilterParts: string[] = [];
    if (marginTriage === "low_margin") {
      activeFilterParts.push("Low margin (<25%)");
    } else if (marginTriage === "unbilled") {
      activeFilterParts.push("Unbilled");
    }
    if (search.trim()) activeFilterParts.push(`Search: "${search.trim()}"`);

    const brief = buildCampaignMarginBrief({
      startDate,
      endDate,
      rows: sortedRows,
      rowFinance,
      totals: visibleStats,
      filterSummary:
        activeFilterParts.length > 0 ? activeFilterParts.join(", ") : undefined,
    });

    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      if (briefCopyTimerRef.current != null) {
        window.clearTimeout(briefCopyTimerRef.current);
      }
      briefCopyTimerRef.current = window.setTimeout(() => {
        setBriefCopied(false);
        briefCopyTimerRef.current = null;
      }, 2200);
      showAlert("Brand margin brief copied.", "success");
    } catch {
      showAlert("Could not copy margin brief.", "warning");
    }
  }, [
    report,
    sortedRows,
    marginTriage,
    search,
    startDate,
    endDate,
    rowFinance,
    visibleStats,
    showAlert,
  ]);

  const toggleSort = (key: CostSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "tenantName" ? "asc" : "desc" },
    );
  };

  const exportCsv = () => {
    if (!report || sortedRows.length === 0) return;
    const header = [
      "Campaign",
      "Events",
      "Shifts",
      "Hours",
      "Labor",
      "Spend",
      "Total Cost",
      "Samples",
      "Cost / Sample",
      "Units Sold",
      "Cost / Unit",
      "Low Sample (<10 units)",
      "Billable Revenue",
      "Gross Margin",
      "Gross Margin %",
      "Unbilled Shifts",
      "Unbilled Est. Revenue",
    ];
    const dataRows = sortedRows.map((r) => {
      const fin = rowFinance.get(r.tenantId);
      const isLowSample =
        r.costPerUnitSold != null &&
        r.unitsSold > 0 &&
        r.unitsSold < LOW_SAMPLE_UNITS_THRESHOLD;
      return [
        r.tenantName,
        r.events,
        r.shifts,
        r.hours,
        r.laborCost.toFixed(2),
        r.spend.toFixed(2),
        r.totalCost.toFixed(2),
        r.samples,
        r.costPerSample != null ? r.costPerSample.toFixed(2) : "",
        r.unitsSold,
        r.costPerUnitSold != null ? r.costPerUnitSold.toFixed(2) : "",
        isLowSample ? "yes" : "",
        fin?.revenue != null ? fin.revenue.toFixed(2) : "",
        fin?.margin != null ? fin.margin.toFixed(2) : "",
        fin?.marginPct != null ? fin.marginPct.toFixed(1) : "",
        r.unbilledEventsCount,
        r.unbilledEstimatedRevenue.toFixed(2),
      ];
    });
    const totalRow = [
      "TOTAL",
      visibleStats.events,
      visibleStats.shifts,
      visibleStats.hours.toFixed(1),
      visibleStats.labor.toFixed(2),
      visibleStats.spend.toFixed(2),
      visibleStats.totalCost.toFixed(2),
      visibleStats.samples,
      "",
      visibleStats.unitsSold,
      "",
      "",
      visibleStats.revenue != null ? visibleStats.revenue.toFixed(2) : "",
      visibleStats.margin != null ? visibleStats.margin.toFixed(2) : "",
      visibleStats.marginPct != null ? visibleStats.marginPct.toFixed(1) : "",
      visibleStats.unbilledEventsCount,
      visibleStats.unbilledEstimatedRevenue.toFixed(2),
    ];
    const csv = [
      header.map(escapeCsvCell).join(","),
      ...dataRows.map((row) => row.map(escapeCsvCell).join(",")),
      totalRow.map(escapeCsvCell).join(","),
    ].join("\n");
    const blob = new Blob([`${csv}\n`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `campaign-cost-${startDate}-to-${endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!report || rows.length === 0) {
    return (
      <p
        className="p-10 text-center text-sm"
        style={{ color: "var(--spark-text-meta)" }}
      >
        No campaign activity in this range.
      </p>
    );
  }

  const totalMarginColor =
    visibleStats.margin == null
      ? "rgba(var(--spark-ink-rgb),0.35)"
      : visibleStats.margin >= 0
        ? "var(--spark-ok-ink, var(--spark-lime))"
        : "var(--spark-orange)";

  const renderSortTh = (
    key: CostSortKey,
    label: string,
    align: "left" | "right" = "right",
  ) => (
    <th
      key={key}
      scope="col"
      aria-sort={
        sort.key === key
          ? sort.dir === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
      className={`text-xs px-3 py-2.5 whitespace-nowrap font-semibold ${
        align === "left" ? "text-left" : "text-right"
      }`}
      style={{
        color:
          sort.key === key ? "var(--spark-text)" : "var(--spark-text-meta)",
      }}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={`inline-flex items-center ${
          align === "left" ? "justify-start" : "justify-end"
        } gap-1 text-xs font-semibold bg-transparent border-0 p-0 cursor-pointer transition-colors hover:text-[var(--spark-text)]`}
        style={{ color: "inherit" }}
      >
        <span>{label}</span>
        <SortGlyph column={key} activeKey={sort.key} dir={sort.dir} />
      </button>
    </th>
  );

  return (
    <>
      <RateCardSheet
        brand={rateCardBrand}
        onClose={() => setRateCardBrand(null)}
        onSaved={(name) => {
          setRateCardBrand(null);
          setFetchKey((k) => k + 1);
          showAlert(`Saved the rate card for ${name}.`, "success");
        }}
      />
      {/* Live agency financial KPI strip */}
      <div className="spark-card overflow-hidden mb-5">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Billable revenue
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(visibleStats.revenue)}
            </p>
            <p
              className="mono text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {visibleStats.invoicedRevenue > 0
                ? `${money(visibleStats.invoicedRevenue)} invoiced`
                : `${sortedRows.length} brand${sortedRows.length === 1 ? "" : "s"}`}
            </p>
          </div>

          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Total cost
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(visibleStats.totalCost)}
            </p>
            <p
              className="mono text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {money(visibleStats.labor)} labor · {money(visibleStats.spend)}{" "}
              spend
            </p>
          </div>

          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Gross margin
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  visibleStats.margin == null
                    ? "var(--spark-text)"
                    : totalMarginColor,
              }}
            >
              {visibleStats.margin != null ? (
                <>
                  <span>{money(visibleStats.margin)}</span>
                  {visibleStats.marginPct != null ? (
                    <span className="mono text-sm font-semibold ml-1.5">
                      ({fmtPct(visibleStats.marginPct)})
                    </span>
                  ) : null}
                </>
              ) : (
                "—"
              )}
            </p>
            <p
              className="mono text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {hasManualOverrides
                ? "Live revenue + manual overrides"
                : "Live from invoices & rate cards"}
            </p>
          </div>

          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Unbilled exposure
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  visibleStats.unbilledEventsCount > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
              }}
            >
              {unbilledFigure(visibleStats)}
            </p>
            <p
              className="mono text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {visibleStats.unbilledEventsCount} unbilled shift
              {visibleStats.unbilledEventsCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </div>

      {/* Margin triage LeafTabs + search + Copy Margin Brief & Export CSV */}
      <div className="space-y-2.5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="overflow-x-auto max-w-full">
            <LeafTabs
              size="sm"
              ariaLabel="Brand margin triage"
              value={marginTriage}
              onChange={setMarginTriage}
              options={marginTriageOptions}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="campaign-cost-copy-margin-brief-btn"
              onClick={() => void handleCopyMarginBrief()}
              disabled={sortedRows.length === 0}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {briefCopied ? (
                <>
                  <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Brief copied</span>
                </>
              ) : (
                <>
                  <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Copy Margin Brief</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="campaign-cost-export-csv-btn"
              onClick={exportCsv}
              disabled={sortedRows.length === 0}
              className="spark-btn-primary !py-1.5 !px-3 !text-xs whitespace-nowrap"
            >
              <Download size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <label className="relative flex items-center w-full sm:w-64">
              <Search
                size={14}
                strokeWidth={1.75}
                className="absolute left-2.5 pointer-events-none"
                style={{ color: "var(--spark-text-meta)" }}
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search brands…"
                aria-label="Search brands"
                className="spark-input w-full text-xs rounded-lg pl-8 pr-7 py-1.5"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear brand search"
                  className="absolute right-2 p-0.5 rounded cursor-pointer bg-transparent border-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <X size={13} strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null}
            </label>

            {isFiltered ? (
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Showing {sortedRows.length} of {rows.length}
              </span>
            ) : null}
          </div>

          <p
            className="text-xs m-0 tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {sortedRows.length} brand{sortedRows.length === 1 ? "" : "s"} ·{" "}
            {visibleStats.events} event{visibleStats.events === 1 ? "" : "s"} ·{" "}
            {visibleStats.hours.toFixed(1)} hrs
          </p>
        </div>
      </div>

      {/* Stacked mobile brand margin cards */}
      <div
        data-testid="campaign-cost-mobile-cards"
        className="md:hidden space-y-3"
      >
        {sortedRows.length === 0 ? (
          <div
            className="rounded-xl p-6 text-center space-y-2"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              color: "var(--spark-text-meta)",
            }}
          >
            <p className="text-xs m-0">
              No brands match the current filter.
            </p>
            {isFiltered ? (
              <button
                type="button"
                onClick={resetFilters}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        ) : (
          sortedRows.map((r) => {
            const fin = rowFinance.get(r.tenantId);
            const m = fin?.margin ?? null;
            const mPct = fin?.marginPct ?? null;
            const isLowUnitSample =
              r.costPerUnitSold != null &&
              r.unitsSold > 0 &&
              r.unitsSold < LOW_SAMPLE_UNITS_THRESHOLD;
            const rowMarginColor =
              m == null
                ? "var(--spark-text-meta)"
                : m >= 0
                  ? "var(--spark-ok-ink, var(--spark-lime))"
                  : "var(--spark-orange)";
            return (
              <article
                key={r.tenantId}
                className="rounded-xl p-3.5 space-y-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold m-0 truncate">
                      {r.tenantName}
                    </p>
                    <p
                      className="text-xs m-0 mt-0.5 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {r.events} event{r.events === 1 ? "" : "s"} ·{" "}
                      {r.hours.toFixed(1)} hrs · {r.shifts} BA-shift
                      {r.shifts === 1 ? "" : "s"}
                      {r.eventsMissingRates > 0 ? (
                        <span style={{ color: "var(--spark-gold)" }}>
                          {" "}
                          · {r.eventsMissingRates} missing rate
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {isLowUnitSample ? (
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap"
                        style={{
                          background: "var(--spark-surface)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        }}
                        title={`Low sample (${r.unitsSold} unit${r.unitsSold === 1 ? "" : "s"} sold) — treat cost/unit with caution`}
                      >
                        Low sample
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => shareLive(r.tenantId)}
                      className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap"
                      style={
                        copied === r.tenantId
                          ? { color: "var(--spark-ok-ink, var(--spark-lime))" }
                          : undefined
                      }
                      title="Copy a no-login live link to share with this client"
                    >
                      {copied === r.tenantId ? "Copied" : "Share live link"}
                    </button>
                  </div>
                </div>

                <div
                  className="grid grid-cols-2 gap-3 pt-2.5"
                  style={{
                    borderTop:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div>
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Total cost
                    </p>
                    <p className="tab-num text-sm font-semibold m-0 mt-0.5">
                      {money(r.totalCost)}
                    </p>
                    <p
                      className="mono text-xs m-0 mt-0.5 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {money(r.laborCost)} labor · {money(r.spend)} spend
                    </p>
                  </div>

                  <div>
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Billable revenue
                    </p>
                    {r.billableRevenue != null ? (
                      <>
                        <p className="tab-num text-sm font-semibold m-0 mt-0.5">
                          {money(r.billableRevenue)}
                        </p>
                        <p
                          className="mono text-xs m-0 mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.invoicedRevenue != null && r.invoicedRevenue > 0
                            ? r.unbilledEventsCount === 0
                              ? "Invoiced"
                              : `${money(r.invoicedRevenue)} inv.`
                            : "Rate card est."}
                        </p>
                      </>
                    ) : (
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="No rate card"
                        aria-label={`Manual revenue override for ${r.tenantName}`}
                        value={revenueOverrides[r.tenantId] ?? ""}
                        onChange={(e) =>
                          setRevenueOverrides((prev) => ({
                            ...prev,
                            [r.tenantId]: e.target.value,
                          }))
                        }
                        className="spark-input w-full mt-1 text-right rounded-lg px-2 py-1 text-xs tab-num"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setRateCardBrand(r)}
                      className="text-xs font-medium underline underline-offset-2 mt-1 bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: "var(--spark-link)" }}
                    >
                      {r.billableRevenue != null ? "Edit rate card" : "Set rate card"}
                    </button>
                  </div>

                  <div>
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Gross margin
                    </p>
                    <p
                      className="tab-num text-sm font-semibold m-0 mt-0.5"
                      style={{ color: rowMarginColor }}
                    >
                      {m != null ? money(m) : "—"}
                    </p>
                    {mPct != null ? (
                      <p
                        className="mono text-xs m-0 mt-0.5 tab-num"
                        style={{ color: rowMarginColor }}
                      >
                        {fmtPct(mPct)}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Unbilled exposure
                    </p>
                    {r.unbilledEventsCount > 0 ? (
                      <>
                        <p
                          className="tab-num text-sm font-semibold m-0 mt-0.5"
                          style={{ color: "var(--spark-orange)" }}
                        >
                          {r.unbilledEventsCount} shift
                          {r.unbilledEventsCount === 1 ? "" : "s"}
                        </p>
                        <p
                          className="mono text-xs m-0 mt-0.5 tab-num"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.unbilledEstimatedRevenue > 0
                            ? `${money(r.unbilledEstimatedRevenue)} est.`
                            : "No rate card"}
                        </p>
                        <Link
                          to={`/billing?filter=unbilled&client=${encodeURIComponent(r.tenantId)}&brand=${encodeURIComponent(r.tenantName)}`}
                          className="text-xs font-medium underline underline-offset-2 mt-0.5 inline-block"
                          style={{ color: "var(--spark-link)" }}
                        >
                          Draft invoice →
                        </Link>
                      </>
                    ) : (
                      <p
                        className="mono text-xs m-0 mt-1"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        All billed
                      </p>
                    )}
                  </div>
                </div>

                {r.costPerSample != null || r.costPerUnitSold != null ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs tab-num"
                    style={{
                      borderTop:
                        "1px solid var(--spark-hairline, var(--spark-border))",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    <span>
                      Per sample:{" "}
                      <strong style={{ color: "var(--spark-text)" }}>
                        {r.costPerSample != null ? money(r.costPerSample) : "—"}
                      </strong>
                    </span>
                    <span>
                      Per sale:{" "}
                      <strong style={{ color: "var(--spark-text)" }}>
                        {r.costPerUnitSold != null
                          ? money(r.costPerUnitSold)
                          : "—"}
                      </strong>
                    </span>
                  </div>
                ) : null}
                {ratesHeld(r) ? (
                  <p className="text-xs m-0 pt-2" style={{ color: "var(--spark-text-meta)" }}>
                    Cost per sample and per sale: {RATES_HELD.toLowerCase()}.
                  </p>
                ) : null}
              </article>
            );
          })
        )}
      </div>

      <div
        className="hidden md:block spark-table-scroll max-h-[72vh] overflow-y-auto rounded-xl"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <table
          className="w-full text-sm"
          style={{ borderCollapse: "collapse", minWidth: 1120 }}
        >
          <thead className="spark-sticky-thead">
            <tr
              style={{
                background: "rgba(var(--spark-ink-rgb),0.04)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              {renderSortTh("tenantName", "Campaign", "left")}
              {renderSortTh("events", "Events")}
              {renderSortTh("hours", "Hours")}
              {renderSortTh("laborCost", "Labor")}
              {renderSortTh("spend", "Spend")}
              {renderSortTh("totalCost", "Cost")}
              {renderSortTh("costPerSample", "Per sample")}
              {renderSortTh("costPerUnitSold", "Per sale")}
              {renderSortTh("revenue", "Revenue")}
              {renderSortTh("margin", "Gross margin")}
              {renderSortTh("unbilledEventsCount", "Unbilled")}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-3 py-8 text-center text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <div className="space-y-2">
                    <p className="m-0">No brands match the current filter.</p>
                    {isFiltered ? (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium"
                      >
                        Reset filters
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : (
              sortedRows.map((r) => {
                const fin = rowFinance.get(r.tenantId);
                const m = fin?.margin ?? null;
                const mPct = fin?.marginPct ?? null;
                const costBarPct = computeMicroBarPct(
                  r.totalCost,
                  visibleStats.maxTotalCost,
                );
                const marginBarPct = computeMicroBarPct(
                  m != null ? Math.abs(m) : 0,
                  visibleStats.maxAbsMargin,
                );
                const isLowUnitSample =
                  r.costPerUnitSold != null &&
                  r.unitsSold > 0 &&
                  r.unitsSold < LOW_SAMPLE_UNITS_THRESHOLD;
                return (
                  <tr
                    key={r.tenantId}
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-medium m-0">{r.tenantName}</p>
                      <p
                        className="text-xs m-0 mt-0.5 tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {r.shifts} BA-shift{r.shifts === 1 ? "" : "s"}
                        {r.eventsMissingRates > 0 ? (
                          <span
                            title="Some events have BAs with no booked rate — labor is understated"
                            style={{ color: "var(--spark-gold)" }}
                          >
                            {"  "}· {r.eventsMissingRates} missing rate
                          </span>
                        ) : null}
                      </p>
                      <button
                        type="button"
                        onClick={() => shareLive(r.tenantId)}
                        className="spark-btn-ghost !py-0.5 !px-2 !text-xs mt-1.5 whitespace-nowrap"
                        style={
                          copied === r.tenantId
                            ? { color: "var(--spark-ok-ink, var(--spark-lime))" }
                            : undefined
                        }
                        title="Copy a no-login live link to share with this client"
                      >
                        {copied === r.tenantId ? "Copied" : "Share live link"}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-right tab-num">
                      {r.events}
                    </td>
                    <td className="px-3 py-2.5 text-right tab-num">
                      {r.hours}
                    </td>
                    <td className="px-3 py-2.5 text-right tab-num">
                      {money(r.laborCost)}
                    </td>
                    <td className="px-3 py-2.5 text-right tab-num">
                      {money(r.spend)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tab-num whitespace-nowrap min-w-[120px]">
                      <div className="relative inline-flex w-full justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                        {costBarPct > 0 ? (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                            style={{
                              width: `${costBarPct}%`,
                              background: "rgba(var(--spark-ink-rgb), 0.13)",
                            }}
                          />
                        ) : null}
                        <span className="relative z-[1]">
                          {money(r.totalCost)}
                        </span>
                      </div>
                    </td>
                    <td
                      className="px-3 py-2.5 text-right tab-num whitespace-nowrap"
                      title={
                        r.costPerSample != null
                          ? `${money(r.totalCost)} ÷ ${r.samples.toLocaleString("en-US")} samples` +
                            (r.costPerEngagement != null
                              ? ` · ${money(r.costPerEngagement)} per engagement`
                              : "")
                          : ratesHeld(r)
                            ? RATES_HELD
                            : "No samples recorded on approved recaps in this range"
                      }
                    >
                      {r.costPerSample != null ? money(r.costPerSample) : "—"}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right tab-num whitespace-nowrap"
                      title={
                        r.costPerUnitSold != null
                          ? `${money(r.totalCost)} ÷ ${r.unitsSold.toLocaleString("en-US")} units sold${
                              isLowUnitSample
                                ? " (Low sample: fewer than 10 units sold — unit cost may reflect small-volume outlier)"
                                : ""
                            }`
                          : ratesHeld(r)
                            ? RATES_HELD
                            : "No units sold recorded on approved recaps in this range"
                      }
                    >
                      {r.costPerUnitSold != null ? (
                        <div className="inline-flex flex-col items-end gap-0.5">
                          <span className={isLowUnitSample ? "opacity-75" : ""}>
                            {money(r.costPerUnitSold)}
                          </span>
                          {isLowUnitSample ? (
                            <span
                              data-testid="campaign-cost-low-sample-pill"
                              className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap"
                              style={{
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-meta)",
                                border: "1px solid var(--spark-border)",
                              }}
                              title={`Low sample (${r.unitsSold} unit${r.unitsSold === 1 ? "" : "s"} sold) — treat cost/unit with caution`}
                            >
                              Low sample
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tab-num">
                      {r.billableRevenue != null ? (
                        <div>
                          <span className="font-semibold">
                            {money(r.billableRevenue)}
                          </span>
                          <div
                            className="mono text-xs"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {r.invoicedRevenue != null && r.invoicedRevenue > 0
                              ? r.unbilledEventsCount === 0
                                ? "Invoiced"
                                : `${money(r.invoicedRevenue)} inv.`
                              : "Rate card est."}
                          </div>
                        </div>
                      ) : (
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="No rate card"
                          aria-label={`Manual revenue override for ${r.tenantName}`}
                          value={revenueOverrides[r.tenantId] ?? ""}
                          onChange={(e) =>
                            setRevenueOverrides((prev) => ({
                              ...prev,
                              [r.tenantId]: e.target.value,
                            }))
                          }
                          className="spark-input w-28 text-right rounded-lg px-2 py-1 text-xs tab-num"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setRateCardBrand(r)}
                        className="text-xs font-medium underline underline-offset-2 mt-1 bg-transparent border-0 p-0 cursor-pointer"
                        style={{ color: "var(--spark-link)" }}
                      >
                        {r.billableRevenue != null ? "Edit rate card" : "Set rate card"}
                      </button>
                    </td>
                    <td
                      className="px-3 py-2.5 text-right font-semibold whitespace-nowrap tab-num min-w-[132px]"
                      style={{
                        color:
                          m == null
                            ? "rgba(var(--spark-ink-rgb),0.35)"
                            : m >= 0
                              ? "var(--spark-ok-ink, var(--spark-lime))"
                              : "var(--spark-orange)",
                      }}
                    >
                      {m == null ? (
                        "—"
                      ) : (
                        <div className="relative inline-flex w-full flex-col items-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                          {marginBarPct > 0 ? (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                              style={{
                                width: `${marginBarPct}%`,
                                background:
                                  m >= 0
                                    ? "rgba(var(--spark-ok-rgb), 0.14)"
                                    : "rgba(239, 90, 42, 0.14)",
                              }}
                            />
                          ) : null}
                          <span className="relative z-[1]">{money(m)}</span>
                          {mPct != null ? (
                            <div className="relative z-[1] mono text-xs font-medium">
                              {fmtPct(mPct)}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tab-num">
                      {r.unbilledEventsCount > 0 ? (
                        <div>
                          <span
                            className="font-semibold"
                            style={{ color: "var(--spark-orange)" }}
                          >
                            {r.unbilledEventsCount} shift
                            {r.unbilledEventsCount === 1 ? "" : "s"}
                          </span>
                          <div
                            className="mono text-xs"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {r.unbilledEstimatedRevenue > 0
                              ? `${money(r.unbilledEstimatedRevenue)} est.`
                              : "No rate card"}
                          </div>
                          <Link
                            to={`/billing?filter=unbilled&client=${encodeURIComponent(r.tenantId)}&brand=${encodeURIComponent(r.tenantName)}`}
                            className="text-xs font-medium underline underline-offset-2 mt-0.5 inline-block"
                            style={{ color: "var(--spark-link)" }}
                          >
                            Draft invoice →
                          </Link>
                        </div>
                      ) : (
                        <span
                          className="mono text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          All billed
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {sortedRows.length > 0 ? (
            <tfoot>
              <tr className="font-bold tab-num">
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5">
                  Total
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {visibleStats.events}
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {visibleStats.hours.toFixed(1)}
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {money(visibleStats.labor)}
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {money(visibleStats.spend)}
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {money(visibleStats.totalCost)}
                </td>
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell" />
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell" />
                <td className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right">
                  {visibleStats.revenue != null
                    ? money(visibleStats.revenue)
                    : "—"}
                </td>
                <td
                  className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right whitespace-nowrap"
                  style={{
                    color: totalMarginColor,
                  }}
                >
                  {visibleStats.margin != null ? (
                    <div>
                      <span>{money(visibleStats.margin)}</span>
                      {visibleStats.marginPct != null ? (
                        <div className="mono text-xs font-semibold">
                          {fmtPct(visibleStats.marginPct)}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
                <td
                  className="sticky bottom-0 z-10 spark-sticky-tfoot-cell px-3 py-2.5 text-right whitespace-nowrap"
                  style={{
                    color:
                      visibleStats.unbilledEventsCount > 0
                        ? "var(--spark-orange)"
                        : "var(--spark-text-meta)",
                  }}
                >
                  {visibleStats.unbilledEventsCount > 0 ? (
                    <div>
                      <span>
                        {visibleStats.unbilledEventsCount} shift
                        {visibleStats.unbilledEventsCount === 1 ? "" : "s"}
                      </span>
                      <div className="mono text-xs font-medium">
                        {unbilledFigure(visibleStats)}
                      </div>
                    </div>
                  ) : (
                    "All billed"
                  )}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      <p
        className="text-xs mt-4"
        style={{ color: "var(--spark-text-meta)" }}
      >
        Labor = clocked hours × booked rate; spend = expense receipts. Cost per
        sample and per sale stay hidden until every shift has a pay rate. Revenue
        and gross margin default to live invoiced totals plus active rate-card
        estimates for unbilled shifts. Brands without a rate card allow a
        temporary manual revenue entry in your browser.
      </p>
    </>
  );
};

export default function SparkCampaignCost() {
  const [searchParams] = useSearchParams();
  const urlUnbilled = searchParams.get("filter") === "unbilled";
  const urlClient = searchParams.get("client") ?? "";
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const prevSharedPeriodRef = useRef<SharedReportingPeriod | null>(sharedPeriod);

  const initialPreset = useMemo<CostPeriodPreset>(
    () => presetFromSharedPeriod(useReportingPeriodStore.getState().period),
    [],
  );
  const initialDates = useMemo(
    () =>
      datesForCostPreset(initialPreset === "custom" ? "30d" : initialPreset),
    [initialPreset],
  );

  const [preset, setPreset] = useState<CostPeriodPreset>(initialPreset);
  const [start, setStart] = useState<string>(initialDates.start);
  const [end, setEnd] = useState<string>(initialDates.end);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod || preset === "custom") return;
    const nextPreset = presetFromSharedPeriod(sharedPeriod);
    const nextDates = datesForCostPreset(
      nextPreset === "custom" ? "30d" : nextPreset,
    );
    startTransition(() => {
      setPreset(nextPreset);
      setStart(nextDates.start);
      setEnd(nextDates.end);
    });
  }, [sharedPeriod, preset]);

  const handlePresetChange = useCallback(
    (next: CostPeriodPreset) => {
      if (next === "custom") {
        startTransition(() => setPreset("custom"));
        return;
      }
      const norm = normalizeSharedPeriod(next);
      if (norm) {
        prevSharedPeriodRef.current = norm;
        setSharedPeriod(norm);
      }
      const nextDates = datesForCostPreset(next);
      startTransition(() => {
        setPreset(next);
        setStart(nextDates.start);
        setEnd(nextDates.end);
      });
    },
    [setSharedPeriod],
  );

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <div className="space-y-2">
          <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Reports views" />
        </div>

        <SparkPageHeader
          eyebrow="Budget & P&L"
          title="Campaign cost & margin"
          support="Live program cost, invoiced and rate-card billable revenue, agency gross margin, and unbilled shift exposure across brands."
          action={
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <div className="overflow-x-auto max-w-full">
                <LeafTabs
                  size="sm"
                  ariaLabel="Campaign cost reporting window"
                  value={preset}
                  onChange={handlePresetChange}
                  options={PERIOD_OPTIONS}
                />
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs">
                <input
                  type="date"
                  aria-label="Start date"
                  value={start}
                  max={end}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    startTransition(() => {
                      setPreset("custom");
                      setStart(val);
                    });
                  }}
                  className="spark-input tab-num text-xs rounded-lg px-2.5 py-1.5"
                  style={{ colorScheme: inputColorScheme() }}
                />
                <span style={{ color: "var(--spark-text-meta)" }}>→</span>
                <input
                  type="date"
                  aria-label="End date"
                  value={end}
                  min={start}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    startTransition(() => {
                      setPreset("custom");
                      setEnd(val);
                    });
                  }}
                  className="spark-input tab-num text-xs rounded-lg px-2.5 py-1.5"
                  style={{ colorScheme: inputColorScheme() }}
                />
              </div>
            </div>
          }
        />

        <div
          className={`spark-card p-5${isPending ? " spark-pending-dim" : ""}`}
        >
          <Suspense
            fallback={
              <div data-testid="campaign-cost-skeleton">
                <PanelSkeleton label="Loading campaign costs" />
              </div>
            }
          >
            <Inner
              startDate={start}
              endDate={end}
              initialFilter={urlUnbilled ? "unbilled" : undefined}
              initialSearch={urlClient}
            />
          </Suspense>
        </div>
      </div>
    </Layout>
  );
}
