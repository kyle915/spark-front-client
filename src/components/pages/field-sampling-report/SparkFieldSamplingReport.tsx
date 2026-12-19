import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { LeafTabs } from "@/motion/LeafTabs";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import {
  matchesTerritoryScope,
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { EventTypeQuery } from "@/api/queries/EventTypeQuery";
import type { EventTypeQuery as EventTypeQueryType } from "@api/queries/__generated__/EventTypeQuery.graphql";
import { TenantMetroBreakdownQuery } from "@/api/queries/TenantMetroBreakdownQuery";
import type { TenantMetroBreakdownQuery as TenantMetroBreakdownQueryType } from "@api/queries/__generated__/TenantMetroBreakdownQuery.graphql";
import { TenantFieldSamplingReportQuery } from "@/api/queries/TenantFieldSamplingReportQuery";
import type { TenantFieldSamplingReportQuery as TenantFieldSamplingReportQueryType } from "@api/queries/__generated__/TenantFieldSamplingReportQuery.graphql";
import { GenerateFieldSamplingCalloutSummaryMutation } from "@/api/mutations/GenerateFieldSamplingCalloutSummaryMutation";
import type { GenerateFieldSamplingCalloutSummaryMutation as GenerateFieldSamplingCalloutSummaryMutationType } from "@api/mutations/__generated__/GenerateFieldSamplingCalloutSummaryMutation.graphql";
import { inputColorScheme } from "@/theme/inputColorScheme";
import ExpandableText from "@/shared/ExpandableText";
import { samplesBasisLabels } from "./samplesBasis";

/**
 * Field Sampling Report — a consolidated rollup for tenants running a
 * guerrilla field-sampling program across metro markets (Feel Free's
 * being the first). Kyle's ask, verbatim: "Samples per hour / Total
 * samples YTD (broken down in each SKU) / Total samples for that week
 * (broken down in each SKU) / Locations hit / What is coming up the next
 * week / Things to note or field call outs," with a market + date
 * selector, and Gemini "if it's worth it."
 *
 * Every number on this page is deterministic — see
 * `recaps/field_sampling_report.py` on the backend. The one AI touchpoint
 * (a Gemini narrative over the call-outs feed) is opt-in via the
 * "Summarize with AI" button, never generated automatically, matching
 * this codebase's precedent of keeping client-facing numbers off the AI
 * path (tenants/insights/service.py's docstring explains the same
 * decision for a different feature).
 */

const pad = (n: number) => String(n).padStart(2, "0");
const toIsoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// eslint-disable-next-line react-refresh/only-export-components
export const weeksAgoRange = (
  weeks: number,
  now: Date = new Date(),
): { start: string; end: string } => {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - (weeks * 7 - 1));
  return { start: toIsoDate(start), end: toIsoDate(end) };
};

function rangeFromSharedPeriod(
  period: SharedReportingPeriod | null,
  now: Date = new Date(),
): { start: string; end: string } {
  if (!period) return weeksAgoRange(1, now);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endIso = toIsoDate(end);
  if (period === "ytd") {
    return { start: `${end.getFullYear()}-01-01`, end: endIso };
  }
  const days = period === "30d" ? 29 : period === "90d" ? 89 : 179;
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  return { start: toIsoDate(start), end: endIso };
}

function inferSharedPeriodFromDates(
  start: string,
  end: string,
  now: Date = new Date(),
): SharedReportingPeriod {
  const todayIso = toIsoDate(now);
  if (start === `${now.getFullYear()}-01-01` && end === todayIso) {
    return "ytd";
  }
  const sMs = Date.parse(start);
  const eMs = Date.parse(end);
  if (Number.isFinite(sMs) && Number.isFinite(eMs) && eMs >= sMs) {
    const days = Math.round((eMs - sMs) / 86_400_000) + 1;
    if (days <= 45) return "30d";
    if (days <= 135) return "90d";
    return "180d";
  }
  return "30d";
}

// Plain "YYYY-MM-DD" -> "Jul 2", parsed as a local wall date (no UTC
// shift) — same construction as MetroBreakdownCard.tsx's shortDate.
const shortDate = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

const fmtDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const fmtNum = (v: number) => v.toLocaleString("en-US");

const PRESETS: { key: "1w" | "4w" | "8w"; label: string; weeks: number }[] = [
  { key: "1w", label: "This week", weeks: 1 },
  { key: "4w", label: "Last 4 weeks", weeks: 4 },
  { key: "8w", label: "Last 8 weeks", weeks: 8 },
];

// eslint-disable-next-line react-refresh/only-export-components
export function resolveActiveFieldSamplingPreset(
  startDate: string,
  endDate: string,
  now: Date = new Date(),
): "1w" | "4w" | "8w" | null {
  for (const preset of PRESETS) {
    const expected = weeksAgoRange(preset.weeks, now);
    if (startDate === expected.start && endDate === expected.end) {
      return preset.key;
    }
  }
  return null;
}

export interface FieldSamplingExecutiveBriefInput {
  startDate: string;
  endDate: string;
  market?: string | null;
  territoryLabel?: string | null;
  perHourLabel?: string;
  samplesLabel?: string;
  perHour?: number | null;
  windowSamples: number;
  hours: number;
  ytdSamples: number;
  stopsCount?: number;
  windowSkus: readonly { readonly product: string; readonly total: number }[];
  locations: readonly {
    readonly market?: string | null;
    readonly corridor?: string | null;
    readonly address?: string | null;
    readonly date?: string | null;
  }[];
  aiSummary?: string | null;
  summaryIsStale?: boolean;
}

// eslint-disable-next-line react-refresh/only-export-components
export function formatFieldSamplingExecutiveBrief(
  input: FieldSamplingExecutiveBriefInput,
): string {
  const {
    startDate,
    endDate,
    market,
    territoryLabel,
    perHourLabel = "Samples / hr",
    samplesLabel = "Window samples",
    perHour,
    windowSamples,
    hours,
    ytdSamples,
    stopsCount,
    windowSkus,
    locations,
    aiSummary,
    summaryIsStale = false,
  } = input;

  const scopeParts = [market, territoryLabel].filter(Boolean);
  const scopeSuffix =
    scopeParts.length > 0 ? ` · ${scopeParts.join(" · ")}` : "";
  const windowLabel =
    startDate && endDate ? `${startDate} to ${endDate}` : "Selected window";
  const resolvedStops = stopsCount ?? locations.length;

  const lines: string[] = [
    `Field Sampling Executive Brief (${windowLabel}${scopeSuffix})`,
    `• ${perHourLabel}: ${perHour != null && Number.isFinite(perHour) ? perHour.toFixed(2) : "—"} · ${samplesLabel}: ${fmtNum(windowSamples)} · Hours: ${hours.toFixed(1)} (${resolvedStops} ${resolvedStops === 1 ? "stop" : "stops"}) · Samples YTD: ${fmtNum(ytdSamples)}`,
  ];

  const sortedSkus = [...windowSkus]
    .filter((s) => s.product && Number.isFinite(s.total))
    .sort((a, b) => b.total - a.total);
  const skuTotal = sortedSkus.reduce((sum, s) => sum + s.total, 0);
  if (sortedSkus.length > 0) {
    lines.push("", "Top Window SKUs:");
    for (const sku of sortedSkus.slice(0, 5)) {
      const sharePct = skuTotal > 0 ? Math.round((sku.total / skuTotal) * 100) : 0;
      lines.push(`- ${sku.product}: ${fmtNum(sku.total)} (${sharePct}%)`);
    }
  }

  const marketCounts = new Map<string, number>();
  const corridorCounts = new Map<string, number>();
  for (const loc of locations) {
    const mkt = (loc.market ?? "").trim();
    if (mkt) marketCounts.set(mkt, (marketCounts.get(mkt) ?? 0) + 1);
    const cor = (loc.corridor ?? "").trim();
    if (cor) {
      const label = mkt ? `${cor} (${mkt})` : cor;
      corridorCounts.set(label, (corridorCounts.get(label) ?? 0) + 1);
    }
  }
  const topMarkets = [...marketCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5);
  const topCorridors = [...corridorCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5);

  if (topMarkets.length > 0 || topCorridors.length > 0) {
    lines.push("", "Top Markets & Corridors:");
    if (topMarkets.length > 0) {
      lines.push(
        `- Markets: ${topMarkets.map(([m, n]) => `${m} (${n})`).join(", ")}`,
      );
    }
    if (topCorridors.length > 0) {
      lines.push(
        `- Corridors: ${topCorridors.map(([c, n]) => `${c} (${n})`).join(", ")}`,
      );
    }
  }

  const trimmedAi = (aiSummary ?? "").trim();
  if (trimmedAi) {
    lines.push(
      "",
      summaryIsStale
        ? "Field Call-Out AI Summary (previous window):"
        : "Field Call-Out AI Summary:",
      trimmedAi,
    );
  }

  return lines.join("\n");
}

const dim: React.CSSProperties = { color: "var(--spark-text-meta)" };
const dimmer: React.CSSProperties = { color: "var(--spark-text-meta)" };

const modeLabel = (mode: string): string =>
  mode === "quantity"
    ? "Units"
    : mode === "sessions"
      ? "Sessions (approx.)"
      : "No data";

const FieldSamplingReportSkeleton: React.FC = () => (
  <div
    className="space-y-5"
    aria-busy="true"
    aria-label="Loading field sampling report"
    data-testid="field-sampling-skeleton"
  >
    {/* Controls skeleton */}
    <div className="spark-card p-4 flex flex-wrap items-center gap-2">
      <div className="spark-skeleton skeleton-block h-7 w-24 rounded-full" />
      <div className="spark-skeleton skeleton-block h-7 w-28 rounded-full" />
      <div className="spark-skeleton skeleton-block h-7 w-28 rounded-full" />
      <div className="spark-skeleton skeleton-block h-8 w-36 rounded-lg" />
      <div className="spark-skeleton skeleton-block h-8 w-36 rounded-lg" />
      <div className="spark-skeleton skeleton-block h-8 w-32 rounded-lg ml-auto" />
    </div>

    {/* 4-tile fused KPI band skeleton */}
    <div className="spark-card overflow-hidden">
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-28 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-20 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
          </div>
        ))}
      </div>
    </div>

    {/* 2-column SKU breakdowns skeleton */}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {[0, 1].map((col) => (
        <div key={col} className="spark-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="spark-skeleton skeleton-block h-4 w-44 rounded" />
            <div className="spark-skeleton skeleton-block h-5 w-16 rounded-full" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-3 py-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div className="spark-skeleton skeleton-block h-3.5 w-40 rounded" />
              <div className="spark-skeleton skeleton-block h-3.5 w-16 rounded" />
            </div>
          ))}
        </div>
      ))}
    </div>

    {/* Locations hit skeleton */}
    <div className="spark-card p-5 space-y-3">
      <div className="spark-skeleton skeleton-block h-4 w-32 rounded" />
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          className="spark-skeleton skeleton-block h-8 w-full rounded"
        />
      ))}
    </div>
  </div>
);

const SkuBreakdownCard: React.FC<{
  title: string;
  subtitle: string;
  mode: string;
  items: readonly { readonly product: string; readonly total: number }[];
}> = ({ title, subtitle, mode, items }) => {
  const total = items.reduce((sum, i) => sum + i.total, 0);
  const maxItem = Math.max(0, ...items.map((i) => i.total));
  return (
    <div className="spark-card p-5">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h3 className="font-semibold text-sm">{title}</h3>
        <span
          className={`chip ${
            mode === "quantity"
              ? "chip-lime"
              : mode === "sessions"
                ? "chip-orange"
                : "chip-muted"
          }`}
        >
          {modeLabel(mode)}
        </span>
      </div>
      <p className="text-xs mb-3" style={dimmer}>
        {subtitle}
      </p>
      {items.length === 0 ? (
        <p className="text-xs py-4 text-center" style={dim}>
          No SKU data in this window.
        </p>
      ) : (
        <div className="spark-table-scroll max-h-[380px] overflow-y-auto">
          <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
            <thead className="spark-sticky-thead">
              <tr
                className="text-[11px] uppercase tracking-wider"
                style={{
                  color: "var(--spark-text-meta)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <th scope="col" className="text-left py-2 pr-3 font-semibold">
                  SKU
                </th>
                <th
                  scope="col"
                  className="text-right py-2 px-2 font-semibold whitespace-nowrap"
                >
                  Share
                </th>
                <th
                  scope="col"
                  className="text-right py-2 pl-2 font-semibold whitespace-nowrap"
                >
                  {mode === "sessions" ? "Sessions" : "Total"}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const barPct = computeMicroBarPct(item.total, maxItem);
                const sharePct =
                  total > 0 ? Math.round((item.total / total) * 100) : 0;
                return (
                  <tr
                    key={item.product}
                    style={{
                      borderBottom:
                        "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.06))",
                    }}
                  >
                    <td
                      className="py-2 pr-3 font-medium"
                      style={{ color: "var(--spark-text)" }}
                    >
                      <span className="block truncate">{item.product}</span>
                    </td>
                    <td
                      className="py-2 px-2 text-right tab-num whitespace-nowrap"
                      style={dim}
                    >
                      {sharePct}%
                    </td>
                    <td className="py-2 pl-2 text-right tab-num font-semibold whitespace-nowrap">
                      <div className="relative inline-flex min-w-[76px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                        {barPct > 0 ? (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                            style={{
                              width: `${barPct}%`,
                              background: "rgba(var(--spark-ink-rgb), 0.13)",
                            }}
                          />
                        ) : null}
                        <span className="relative z-[1]">
                          {fmtNum(item.total)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr
                className="font-semibold tab-num"
                style={{
                  borderTop: "1px solid var(--spark-border)",
                  background: "var(--spark-surface)",
                }}
              >
                <td className="pt-2.5 pb-1 pr-3" style={dim}>
                  Total
                </td>
                <td className="pt-2.5 pb-1 px-2 text-right" style={dim}>
                  100%
                </td>
                <td
                  className="pt-2.5 pb-1 pl-2 text-right"
                  style={{ color: "var(--spark-text)" }}
                >
                  {fmtNum(total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};

function downloadFieldSamplingCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [
    headers.map(esc).join(","),
    ...rows.map((r) => r.map(esc).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ReportBody: React.FC<{
  tenantId: string;
  scope: ActiveTerritoryScope;
}> = ({ tenantId, scope }) => {
  const { showAlert } = useAlertStore();
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const prevSharedPeriodRef = useRef<SharedReportingPeriod | null>(sharedPeriod);

  const initialRange = useMemo(
    () => rangeFromSharedPeriod(useReportingPeriodStore.getState().period),
    [],
  );
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [isPending, startTransition] = useTransition();
  const [refreshNonce, setRefreshNonce] = useState(0);

  // 2-way sync when shared reporting period changes externally (Overview / Reports)
  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod) return;
    const next = rangeFromSharedPeriod(sharedPeriod);
    startTransition(() => {
      setStartDate(next.start);
      setEndDate(next.end);
    });
  }, [sharedPeriod]);

  // undefined = auto-detect "Field Sampling"; null = user picked "All
  // event types" — same three-state convention as MetroBreakdownCard.
  const [eventTypeOverride, setEventTypeOverride] = useState<
    string | null | undefined
  >(undefined);
  const [market, setMarket] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [briefCopied, setBriefCopied] = useState(false);

  const queryPolicy =
    refreshNonce > 0 ? "network-only" : "store-and-network";

  const eventTypesData = useLazyLoadQuery<EventTypeQueryType>(
    EventTypeQuery,
    { filters: { tenantId: tenantId ?? "" }, first: 50 },
    {
      fetchPolicy: queryPolicy,
      fetchKey: `fs-event-types|${tenantId}|${refreshNonce}`,
    },
  );
  const eventTypes = useMemo(
    () =>
      (eventTypesData?.eventTypes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [eventTypesData],
  );
  const defaultEventTypeId = useMemo(() => {
    const match = eventTypes.find(
      (t) => (t.name ?? "").trim().toLowerCase() === "field sampling",
    );
    return match ? String(match.id) : null;
  }, [eventTypes]);
  const effectiveEventTypeId =
    eventTypeOverride !== undefined ? eventTypeOverride : defaultEventTypeId;

  // A fixed, wide (~2-year) probe window purely to populate the market
  // dropdown's options — independent of the report's own date range.
  const marketProbeRange = useMemo(() => weeksAgoRange(104), []);
  const marketsData = useLazyLoadQuery<TenantMetroBreakdownQueryType>(
    TenantMetroBreakdownQuery,
    {
      tenantId,
      startDate: marketProbeRange.start,
      endDate: marketProbeRange.end,
      eventTypeId: effectiveEventTypeId,
    },
    {
      fetchPolicy: queryPolicy,
      fetchKey: `fs-markets|${tenantId}|${effectiveEventTypeId ?? ""}|${refreshNonce}`,
    },
  );
  const markets = marketsData?.tenantMetroBreakdown?.metros ?? [];

  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<TenantFieldSamplingReportQueryType>(
    TenantFieldSamplingReportQuery,
    {
      tenantId,
      startDate,
      endDate,
      eventTypeId: effectiveEventTypeId,
      market,
      ...territoryArgs,
    },
    {
      fetchPolicy: queryPolicy,
      fetchKey: `fs-report|${tenantId}|${startDate}|${endDate}|${effectiveEventTypeId ?? ""}|${market ?? ""}|${refreshNonce}`,
    },
  );
  const report = data.tenantFieldSamplingReport;

  const ytdTotal = report.ytdSkuBreakdown.items.reduce((s, i) => s + i.total, 0);
  const basisLabels = samplesBasisLabels(report.samplesPerHour.basis);
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const scopedLocations = useMemo(
    () =>
      scope.active
        ? report.locationsHit.filter((loc) =>
            matchesTerritoryScope(scope, {
              market: loc.market,
              text: `${loc.corridor ?? ""} ${loc.address ?? ""}`,
            }),
          )
        : report.locationsHit,
    [report.locationsHit, scope],
  );
  const visibleLocations = useMemo(
    () =>
      normalizedSearch
        ? scopedLocations.filter((loc) =>
            `${loc.market ?? ""} ${loc.corridor ?? ""} ${loc.address ?? ""} ${loc.date ?? ""}`
              .toLowerCase()
              .includes(normalizedSearch),
          )
        : scopedLocations,
    [scopedLocations, normalizedSearch],
  );
  const visibleUpcoming = useMemo(
    () =>
      scope.active
        ? report.upcoming.items.filter((sh) =>
            matchesTerritoryScope(scope, {
              market: sh.market,
              text: `${sh.name ?? ""} ${sh.corridor ?? ""} ${sh.address ?? ""}`,
            }),
          )
        : report.upcoming.items,
    [report.upcoming.items, scope],
  );
  const scopedCallouts = useMemo(
    () =>
      scope.active
        ? report.callouts.filter((c) =>
            matchesTerritoryScope(scope, {
              market: c.market,
              text: `${c.corridor ?? ""} ${c.text}`,
            }),
          )
        : report.callouts,
    [report.callouts, scope],
  );
  const visibleCallouts = useMemo(
    () =>
      normalizedSearch
        ? scopedCallouts.filter((c) =>
            `${c.market ?? ""} ${c.corridor ?? ""} ${c.date ?? ""} ${c.text}`
              .toLowerCase()
              .includes(normalizedSearch),
          )
        : scopedCallouts,
    [scopedCallouts, normalizedSearch],
  );

  // Market stop density for inline micro-bars in Locations Hit
  const { marketStopCounts, maxMarketStops } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loc of visibleLocations) {
      const key = (loc.market ?? "Unspecified").trim() || "Unspecified";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let maxCount = 0;
    for (const c of counts.values()) {
      if (c > maxCount) maxCount = c;
    }
    return { marketStopCounts: counts, maxMarketStops: maxCount };
  }, [visibleLocations]);

  const kpiItems = useMemo<FusedKpiTabItem[]>(
    () => [
      {
        key: "perHour",
        label: basisLabels.perHour,
        figure:
          report.samplesPerHour.perHour != null
            ? report.samplesPerHour.perHour.toFixed(2)
            : "—",
        note: report.samplesPerHour.estimated
          ? "Includes scheduled shift duration"
          : "Clocked sampling velocity",
      },
      {
        key: "windowSamples",
        label: basisLabels.total,
        figure: fmtNum(report.samplesPerHour.samples),
        note: `${shortDate(startDate)} – ${shortDate(endDate)}`,
      },
      {
        key: "hours",
        label: "Hours (window)",
        figure: report.samplesPerHour.hours.toFixed(1),
        note: `${visibleLocations.length} stop${visibleLocations.length === 1 ? "" : "s"} in window`,
      },
      {
        key: "ytd",
        label: "Samples YTD",
        figure: fmtNum(ytdTotal),
        note: "Jan 1 – Today",
      },
    ],
    [
      basisLabels.perHour,
      basisLabels.total,
      report.samplesPerHour.perHour,
      report.samplesPerHour.estimated,
      report.samplesPerHour.samples,
      report.samplesPerHour.hours,
      startDate,
      endDate,
      visibleLocations.length,
      ytdTotal,
    ],
  );

  const [commitSummary, summaryInFlight] =
    useMutation<GenerateFieldSamplingCalloutSummaryMutationType>(
      GenerateFieldSamplingCalloutSummaryMutation,
    );
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [summaryWindowKey, setSummaryWindowKey] = useState<string | null>(null);
  const windowKey = `${startDate}|${endDate}|${effectiveEventTypeId ?? ""}|${market ?? ""}`;
  const summaryIsStale = aiSummary !== null && summaryWindowKey !== windowKey;

  const requestSummary = () => {
    commitSummary({
      variables: {
        tenantId,
        startDate,
        endDate,
        eventTypeId: effectiveEventTypeId,
        market,
      },
      onCompleted: (res) => {
        const summary = res.generateFieldSamplingCalloutSummary?.summary ?? null;
        setAiSummary(summary);
        setSummaryWindowKey(windowKey);
        if (!summary) {
          showAlert(
            "No summary is available for this window yet. Try a wider date range, or try again in a minute.",
            "info",
          );
        }
      },
      onError: (err) =>
        showAlert(`Couldn't generate summary: ${err.message}`, "error"),
    });
  };

  const commitDateRange = useCallback(
    (nextStart: string, nextEnd: string) => {
      const inferred = inferSharedPeriodFromDates(nextStart, nextEnd);
      prevSharedPeriodRef.current = inferred;
      setSharedPeriod(inferred);
      startTransition(() => {
        setStartDate(nextStart);
        setEndDate(nextEnd);
      });
    },
    [setSharedPeriod],
  );

  const applyPreset = (weeks: number) => {
    const r = weeksAgoRange(weeks);
    commitDateRange(r.start, r.end);
  };

  const activePreset = useMemo(
    () => resolveActiveFieldSamplingPreset(startDate, endDate),
    [startDate, endDate],
  );

  const handleCopyFieldBrief = async () => {
    const brief = formatFieldSamplingExecutiveBrief({
      startDate,
      endDate,
      market,
      territoryLabel: scope.active ? scope.summaryLabel : null,
      perHourLabel: basisLabels.perHour,
      samplesLabel: basisLabels.total,
      perHour: report.samplesPerHour.perHour,
      windowSamples: report.samplesPerHour.samples,
      hours: report.samplesPerHour.hours,
      ytdSamples: ytdTotal,
      stopsCount: visibleLocations.length,
      windowSkus: report.weekSkuBreakdown.items,
      locations: visibleLocations,
      aiSummary,
      summaryIsStale,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("Field sampling brief copied.", "success");
    } catch {
      showAlert("Could not copy field sampling brief.", "warning");
    }
  };

  return (
    <div className={isPending ? "space-y-5 spark-pending-dim" : "space-y-5"}>
      {/* Controls */}
      <div className="spark-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <LeafTabs
            size="sm"
            ariaLabel="Quick date range presets"
            value={activePreset ?? ("" as "1w" | "4w" | "8w")}
            onChange={(key) => {
              const found = PRESETS.find((p) => p.key === key);
              if (found) applyPreset(found.weeks);
            }}
            options={PRESETS.map((p) => ({
              key: p.key,
              label: p.label,
              testId: `field-sampling-preset-${p.key}`,
            }))}
          />
          <span className="mono text-[11px] mx-1" style={dimmer}>
            OR
          </span>
          <input
            type="date"
            aria-label="Start date"
            value={startDate}
            max={endDate}
            onChange={(e) => {
              const nextStart = e.target.value;
              if (nextStart) commitDateRange(nextStart, endDate);
            }}
            className="spark-input rounded-lg px-2 py-1.5 text-xs tab-num"
            style={{ colorScheme: inputColorScheme() }}
          />
          <span style={dimmer}>–</span>
          <input
            type="date"
            aria-label="End date"
            value={endDate}
            min={startDate}
            onChange={(e) => {
              const nextEnd = e.target.value;
              if (nextEnd) commitDateRange(startDate, nextEnd);
            }}
            className="spark-input rounded-lg px-2 py-1.5 text-xs tab-num"
            style={{ colorScheme: inputColorScheme() }}
          />
          <select
            aria-label="Filter by market"
            value={market ?? ""}
            onChange={(e) =>
              startTransition(() => setMarket(e.target.value || null))
            }
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs ml-auto"
            style={{ colorScheme: inputColorScheme() }}
          >
            <option value="">All markets</option>
            {markets.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {eventTypes.length > 1 && (
            <select
              aria-label="Filter by event type"
              value={effectiveEventTypeId ?? ""}
              onChange={(e) =>
                startTransition(() =>
                  setEventTypeOverride(e.target.value || null),
                )
              }
              className="spark-input rounded-lg px-2.5 py-1.5 text-xs"
              style={{ colorScheme: inputColorScheme() }}
            >
              <option value="">All event types</option>
              {eventTypes.map((t) => (
                <option key={String(t.id)} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => startTransition(() => setRefreshNonce((n) => n + 1))}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
            title="Refresh report from server"
            data-testid="field-sampling-refresh-btn"
          >
            <RefreshCw
              size={12.5}
              strokeWidth={1.75}
              className={isPending ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            data-testid="field-sampling-copy-brief-btn"
            onClick={() => void handleCopyFieldBrief()}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            {briefCopied ? (
              <>
                <Check size={12.5} strokeWidth={1.75} aria-hidden="true" />
                <span>Copied brief</span>
              </>
            ) : (
              <>
                <Copy size={12.5} strokeWidth={1.75} aria-hidden="true" />
                <span>Copy Field Brief</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFieldSamplingCsv(
                `field-sampling-${startDate}-to-${endDate}.csv`,
                [
                  "Section",
                  "Date / SKU",
                  "Market",
                  "Corridor / Value",
                  "Address / Notes",
                ],
                [
                  ...report.weekSkuBreakdown.items.map((item) => [
                    "Window SKU",
                    item.product,
                    market ?? "All",
                    item.total,
                    report.weekSkuBreakdown.mode,
                  ]),
                  ...visibleLocations.map((loc) => [
                    "Location Hit",
                    loc.date ?? "",
                    loc.market ?? "",
                    loc.corridor ?? "",
                    loc.address ?? "",
                  ]),
                  ...visibleCallouts.map((c) => [
                    "Call-Out",
                    c.date ?? "",
                    c.market ?? "",
                    c.corridor ?? "",
                    c.text,
                  ]),
                ],
              )
            }
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex items-center w-full sm:max-w-sm">
            <Search
              size={13.5}
              strokeWidth={1.75}
              className="pointer-events-none absolute left-2.5"
              style={dim}
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="field-sampling-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter markets, corridors, addresses, or call-outs…"
              aria-label="Filter markets, corridors, addresses, or call-outs"
              className="spark-input w-full rounded-lg pl-8 pr-7 py-1.5 text-xs outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear field sampling search"
                className="absolute right-2 inline-flex items-center justify-center cursor-pointer bg-transparent border-0"
                style={dim}
              >
                <X size={13} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {normalizedSearch ? (
            <span className="text-xs tab-num" style={dim}>
              {visibleLocations.length} of {scopedLocations.length} stops ·{" "}
              {visibleCallouts.length} of {scopedCallouts.length} call-outs
            </span>
          ) : null}
        </div>
      </div>

      {/* Fused KPI Header Band */}
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          items={kpiItems}
          ariaLabel="Field sampling summary metrics"
        />
      </div>

      {basisLabels.note ? (
        <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
          {basisLabels.note}
        </p>
      ) : null}
      {report.samplesPerHour.estimated && (
        <p
          className="text-xs inline-flex items-center gap-1.5"
          style={{ color: "var(--spark-flag-ink)" }}
        >
          <AlertTriangle size={14} strokeWidth={1.75} className="shrink-0" />
          <span>
            At least one shift in this window has no real check-in/out pair —
            scheduled duration was used for hours.
          </span>
        </p>
      )}

      {/* SKU breakdowns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SkuBreakdownCard
          title="YTD SKU Breakdown"
          subtitle="Jan 1 – Today"
          mode={report.ytdSkuBreakdown.mode}
          items={report.ytdSkuBreakdown.items}
        />
        <SkuBreakdownCard
          title="This Window's SKU Breakdown"
          subtitle={`${shortDate(startDate)} – ${shortDate(endDate)}`}
          mode={report.weekSkuBreakdown.mode}
          items={report.weekSkuBreakdown.items}
        />
      </div>

      {/* Locations hit */}
      <div className="spark-card p-5">
        <h3 className="font-bold text-sm mb-1">Locations Hit</h3>
        <p className="text-xs mb-3 tab-num" style={dimmer}>
          {normalizedSearch
            ? `${visibleLocations.length} of ${scopedLocations.length} stops matching`
            : `${visibleLocations.length} stop${visibleLocations.length === 1 ? "" : "s"} in window`}
        </p>
        {visibleLocations.length === 0 ? (
          <p className="text-xs py-4 text-center" style={dim}>
            {normalizedSearch ? (
              <>
                No stops match “{searchQuery.trim()}”.{" "}
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Clear filter
                </button>
              </>
            ) : (
              "No stops recorded in this window."
            )}
          </p>
        ) : (
          <>
            {/* Mobile stop cards */}
            <div
              data-testid="field-sampling-mobile-locations"
              className="md:hidden divide-y rounded-lg border border-[var(--spark-border)]"
            >
              {visibleLocations.map((loc, i) => {
                const marketKey =
                  (loc.market ?? "Unspecified").trim() || "Unspecified";
                const marketCount = marketStopCounts.get(marketKey) ?? 0;
                const isMarketActive = Boolean(loc.market && market === loc.market);
                return (
                  <article
                    key={i}
                    className="p-3 space-y-1.5 text-xs"
                    style={{
                      borderColor: "var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {loc.market ? (
                            <button
                              type="button"
                              aria-pressed={isMarketActive}
                              onClick={() =>
                                startTransition(() =>
                                  setMarket(isMarketActive ? null : (loc.market ?? null)),
                                )
                              }
                              className="font-semibold text-sm text-left hover:underline cursor-pointer bg-transparent border-0 p-0"
                              style={{
                                color: isMarketActive
                                  ? "var(--spark-ok-ink)"
                                  : "var(--spark-text)",
                              }}
                              title={
                                isMarketActive
                                  ? "Clear market filter"
                                  : `Filter report to ${loc.market}`
                              }
                            >
                              {loc.market}
                            </button>
                          ) : (
                            <span
                              className="font-semibold text-sm"
                              style={{ color: "var(--spark-text)" }}
                            >
                              —
                            </span>
                          )}
                          <span
                            className="chip chip-sm chip-muted tab-num"
                            title={`${marketCount} stop${marketCount === 1 ? "" : "s"} in ${marketKey}`}
                          >
                            {marketCount} {marketCount === 1 ? "stop" : "stops"}
                          </span>
                        </div>
                        {loc.corridor ? (
                          <p
                            className="font-medium m-0 mt-0.5"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {loc.corridor}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className="mono text-[11px] tab-num whitespace-nowrap shrink-0"
                        style={dim}
                      >
                        {shortDate(loc.date)}
                      </span>
                    </div>
                    {loc.address ? (
                      <p className="m-0 leading-snug" style={dim}>
                        {loc.address}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {/* Desktop locations table */}
            <div className="hidden md:block spark-table-scroll max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px] uppercase tracking-wider"
                    style={{
                      borderBottom: "1px solid var(--spark-border)",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    <th
                      scope="col"
                      className="text-left py-2 pr-3 font-semibold mono"
                    >
                      DATE
                    </th>
                    <th
                      scope="col"
                      className="text-left py-2 pr-3 font-semibold mono"
                    >
                      MARKET
                    </th>
                    <th
                      scope="col"
                      className="text-left py-2 pr-3 font-semibold mono"
                    >
                      CORRIDOR
                    </th>
                    <th
                      scope="col"
                      className="text-left py-2 pr-3 font-semibold mono"
                    >
                      ADDRESS
                    </th>
                    <th
                      scope="col"
                      className="text-right py-2 pl-2 font-semibold mono whitespace-nowrap"
                    >
                      MARKET STOPS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLocations.map((loc, i) => {
                    const marketKey =
                      (loc.market ?? "Unspecified").trim() || "Unspecified";
                    const marketCount = marketStopCounts.get(marketKey) ?? 0;
                    const barPct = computeMicroBarPct(
                      marketCount,
                      maxMarketStops,
                    );
                    const isMarketActive = Boolean(
                      loc.market && market === loc.market,
                    );
                    return (
                      <tr
                        key={i}
                        style={{
                          borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.05)",
                        }}
                      >
                        <td
                          className="py-2 pr-3 tab-num whitespace-nowrap"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {shortDate(loc.date)}
                        </td>
                        <td className="py-2 pr-3 font-semibold">
                          {loc.market ? (
                            <button
                              type="button"
                              aria-pressed={isMarketActive}
                              onClick={() =>
                                startTransition(() =>
                                  setMarket(isMarketActive ? null : (loc.market ?? null)),
                                )
                              }
                              className="font-semibold text-left hover:underline cursor-pointer bg-transparent border-0 p-0"
                              style={{
                                color: isMarketActive
                                  ? "var(--spark-ok-ink)"
                                  : "var(--spark-text)",
                              }}
                              title={
                                isMarketActive
                                  ? "Clear market filter"
                                  : `Filter report to ${loc.market}`
                              }
                            >
                              {loc.market}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td
                          className="py-2 pr-3"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {loc.corridor ?? "—"}
                        </td>
                        <td className="py-2 pr-3" style={dim}>
                          {loc.address ?? "—"}
                        </td>
                        <td className="py-2 pl-2 text-right tab-num whitespace-nowrap">
                          <div className="relative inline-flex min-w-[54px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                            {barPct > 0 ? (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                style={{
                                  width: `${barPct}%`,
                                  background: "rgba(var(--spark-ink-rgb), 0.11)",
                                }}
                              />
                            ) : null}
                            <span className="relative z-[1] font-semibold">
                              {marketCount}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Upcoming */}
      <div className="spark-card p-5">
        <div className="flex items-baseline justify-between mb-1">
          <h3 className="font-bold text-sm">Coming Up — Next 7 Days</h3>
          {report.upcoming.total > report.upcoming.items.length && (
            <span className="mono text-[11px] tab-num" style={dimmer}>
              +{report.upcoming.total - report.upcoming.items.length} MORE
            </span>
          )}
        </div>
        <p className="mono text-[11px] mb-3 tab-num" style={dimmer}>
          {report.upcoming.total} SHIFT{report.upcoming.total === 1 ? "" : "S"}{" "}
          SCHEDULED
        </p>
        {visibleUpcoming.length === 0 ? (
          <p className="text-xs py-4 text-center" style={dim}>
            Nothing scheduled in the next 7 days.
          </p>
        ) : (
          <ul className="space-y-2">
            {visibleUpcoming.map((shift, i) => (
              <li
                key={i}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                style={{
                  borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.05)",
                }}
              >
                <div>
                  <span className="font-semibold text-xs">
                    {shift.market ?? shift.name ?? "—"}
                  </span>
                  {shift.corridor && (
                    <span className="text-xs ml-2" style={dim}>
                      {shift.corridor}
                    </span>
                  )}
                  {shift.address && (
                    <div className="text-xs mt-0.5" style={dimmer}>
                      {shift.address}
                    </div>
                  )}
                </div>
                <span
                  className="mono text-[11px] tab-num"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  {fmtDateTime(shift.startTime)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Field call-outs */}
      <div className="spark-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="font-bold text-sm">Field Call-Outs</h3>
            <p className="mono text-[11px] mt-1 tab-num" style={dimmer}>
              {normalizedSearch
                ? `${visibleCallouts.length} OF ${scopedCallouts.length} NOTES MATCHING`
                : `${scopedCallouts.length} NOTE${scopedCallouts.length === 1 ? "" : "S"} IN WINDOW`}
            </p>
          </div>
          <button
            type="button"
            onClick={requestSummary}
            disabled={summaryInFlight || report.callouts.length === 0}
            title={
              report.callouts.length === 0
                ? "No field call-outs in this window to summarize."
                : undefined
            }
            className="text-xs px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            <FileText size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {summaryInFlight ? "Summarizing…" : "Summarize with AI"}
            </span>
          </button>
        </div>

        {aiSummary && (
          <div
            className="rounded-xl p-3 mb-4 text-xs whitespace-pre-line"
            style={{
              background: "rgba(var(--spark-accent-rgb),0.06)",
              border: "1px solid rgba(var(--spark-accent-rgb),0.25)",
              color: "var(--spark-text)",
            }}
          >
            <p
              className="mono text-[11px] mb-2"
              style={{
                color: "var(--spark-ok-ink)",
                letterSpacing: "0.08em",
              }}
            >
              AI SUMMARY
              {summaryIsStale
                ? " · FROM A PREVIOUS WINDOW — RE-SUMMARIZE FOR THIS ONE"
                : ""}
            </p>
            {aiSummary}
          </div>
        )}

        {visibleCallouts.length === 0 ? (
          <p className="text-xs py-4 text-center" style={dim}>
            {normalizedSearch ? (
              <>
                No field call-outs match “{searchQuery.trim()}”.{" "}
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Clear filter
                </button>
              </>
            ) : (
              "No field notes or feedback in this window."
            )}
          </p>
        ) : (
          <ul className="space-y-2">
            {visibleCallouts.map((c, i) => (
              <li
                key={i}
                className="py-2"
                style={{
                  borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.05)",
                }}
              >
                <p className="mono text-[11px] mb-1" style={dimmer}>
                  {[c.market, c.corridor].filter(Boolean).join(" · ") ||
                    "FIELD NOTE"}
                  {c.date ? ` · ${shortDate(c.date).toUpperCase()}` : ""}
                </p>
                <p className="text-sm" style={{ color: "var(--spark-text)" }}>
                  <ExpandableText text={c.text} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const SparkFieldSamplingReport: React.FC = () => {
  const { tenantId } = useAuthStore();
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);

  return (
    <Layout>
      <div className="w-full max-w-[1600px] space-y-5 spark-scale">
        <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
        <SparkPageHeader
          eyebrow="Reports & ROI · Field sampling"
          title="Field sampling report"
          support="Samples per hour, YTD and weekly SKU breakdowns, locations hit, upcoming shifts, and field call-outs grouped by metro market."
        />
        <TerritoryScopeBadge
          scope={scope}
          onResetToNational={() => setMode("national")}
        />
        {tenantId ? (
          <Suspense fallback={<FieldSamplingReportSkeleton />}>
            <ReportBody tenantId={tenantId} scope={scope} />
          </Suspense>
        ) : (
          <p className="text-sm" style={dim}>
            Pick a tenant first (top-left switcher).
          </p>
        )}
      </div>
    </Layout>
  );
};

export default SparkFieldSamplingReport;
