import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useInRouterContext, useSearchParams } from "react-router";
import {
  AlertTriangle,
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
import { BUDGET_PNL_SUBTABS, REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { EventPnlQuery } from "@/api/queries/EventPnlQuery";
import type { EventPnlQuery as EventPnlQueryType } from "@api/queries/__generated__/EventPnlQuery.graphql";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  normalizeSharedPeriod,
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { cleanEventName, formatEventDate } from "@/utils/eventLabel";
import {
  buildPnlCsv,
  computePnlTotals,
  daysAgoDate as daysAgo,
  filterPnlRows,
  formatPnlMoney as money,
  formatPnlMoneyExact as moneyExact,
  formatPnlPct as fmtPct,
  isoLocalDate as isoLocal,
  nextPnlSortState,
  pnlBillingStatusLabel,
  sortPnlRows,
  type PnlRow,
  type PnlSortKey,
  type PnlSortState,
} from "./pnlHelpers";

export type { PnlRow, PnlSortKey, PnlSortState };

/**
 * P&L — live cost, billable revenue, and agency gross margin per activation.
 *
 * labor = first clock-in -> last clock-out per BA x their booked rate
 * (a booked BA with no clock pair falls back to the event's scheduled
 * duration — those rows say "est."); spend = expense receipts; revenue =
 * invoiced line items or active rate-card estimate.
 */

type PnlPeriodPreset = "30d" | "90d" | "ytd" | "custom";
type PnlMarginTriage = "all" | "low_margin" | "unbilled";

const LOW_MARGIN_PCT_THRESHOLD = 25;

const PNL_PERIOD_OPTIONS: ReadonlyArray<LeafTabOption<PnlPeriodPreset>> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

function isLowMarginPnlRow(row: PnlRow): boolean {
  if (row.grossMarginPct != null && Number.isFinite(row.grossMarginPct)) {
    return row.grossMarginPct < LOW_MARGIN_PCT_THRESHOLD;
  }
  if (row.grossMargin != null && Number.isFinite(row.grossMargin)) {
    if (row.billableRevenue != null && row.billableRevenue > 0) {
      return (
        (row.grossMargin / row.billableRevenue) * 100 < LOW_MARGIN_PCT_THRESHOLD
      );
    }
    return row.grossMargin < 0;
  }
  return false;
}

function buildPnlMarginBrief(args: {
  start: string;
  end: string;
  rows: readonly PnlRow[];
  totals: ReturnType<typeof computePnlTotals>;
  filterSummary?: string;
}): string {
  const { start, end, rows, totals, filterSummary } = args;
  const marginStr =
    totals.grossMargin != null
      ? `${money(totals.grossMargin)}${
          totals.grossMarginPct != null
            ? ` (${fmtPct(totals.grossMarginPct)})`
            : ""
        }`
      : "—";
  const revStr = totals.hasRevenue
    ? `${money(totals.billableRevenue)}${
        totals.invoicedRevenue > 0
          ? ` (${money(totals.invoicedRevenue)} invoiced)`
          : " (rate card est.)"
      }`
    : "— (no rate card or invoice)";

  const lowMarginRows = rows
    .filter(isLowMarginPnlRow)
    .sort(
      (a, b) =>
        (a.grossMarginPct ?? Number.NEGATIVE_INFINITY) -
        (b.grossMarginPct ?? Number.NEGATIVE_INFINITY),
    );
  const unbilledRows = rows.filter((r) => r.isBilled === false);

  const lines = [
    `Event P&L Margin Brief (${start} to ${end}${filterSummary ? ` · ${filterSummary}` : ""})`,
    `Events: ${rows.length} · Hours: ${totals.hours.toFixed(1)} · BAs: ${totals.baCount}`,
    `Billable revenue: ${revStr}`,
    `Total cost: ${money(totals.total)} (Labor ${money(totals.labor)} + Spend ${money(totals.spend)})`,
    `Gross margin: ${marginStr}`,
    `Attention: ${lowMarginRows.length} low-margin (<25%) · ${unbilledRows.length} unbilled`,
  ];

  if (lowMarginRows.length > 0) {
    const topLow = lowMarginRows
      .slice(0, 3)
      .map((r) => {
        const name = cleanEventName(r.name) || r.name;
        const m =
          r.grossMargin != null
            ? `${money(r.grossMargin)}${r.grossMarginPct != null ? ` / ${fmtPct(r.grossMarginPct)}` : ""}`
            : "—";
        return `${name} (${m})`;
      })
      .join("; ");
    lines.push(`Lowest margin: ${topLow}`);
  }

  if (unbilledRows.length > 0) {
    const topUnbilled = unbilledRows
      .slice(0, 3)
      .map((r) => {
        const name = cleanEventName(r.name) || r.name;
        const est =
          r.billableRevenue != null ? money(r.billableRevenue) : "no rate card";
        return `${name} (${est})`;
      })
      .join("; ");
    lines.push(`Top unbilled: ${topUnbilled}`);
  }

  return lines.join("\n");
}

function presetFromSharedPeriod(
  period: SharedReportingPeriod | null | undefined,
): PnlPeriodPreset {
  if (period === "90d" || period === "180d") return "90d";
  if (period === "ytd") return "ytd";
  return "30d";
}

function datesForPnlPreset(
  preset: Exclude<PnlPeriodPreset, "custom">,
  now: Date = new Date(),
): { start: string; end: string } {
  const end = isoLocal(now);
  if (preset === "ytd") {
    return { start: `${now.getFullYear()}-01-01`, end };
  }
  const days = preset === "90d" ? 89 : 29;
  return { start: isoLocal(daysAgo(days, now)), end };
}

const SortGlyph: React.FC<{
  column: PnlSortKey;
  sort: PnlSortState | null;
}> = ({ column, sort }) => {
  if (sort?.key === column) {
    return sort.direction === "asc" ? (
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

function billingBadgeMeta(row: PnlRow): {
  label: "Invoiced" | "Estimated" | "Unbilled";
  title: string;
  style: React.CSSProperties;
} | null {
  const label = pnlBillingStatusLabel(row);
  if (label === "Invoiced") {
    return {
      label,
      title: "Linked to a non-void client invoice",
      style: {
        background: "var(--spark-ok-bg)",
        color: "var(--spark-ok-ink)",
        border: "1px solid var(--spark-ok-border)",
      },
    };
  }
  if (label === "Estimated") {
    return {
      label,
      title: "Unbilled shift — revenue estimated from active rate card",
      style: {
        background: "var(--spark-warn-badge-bg, rgba(245, 158, 11, 0.14))",
        color: "var(--spark-warn-badge-ink, var(--spark-gold))",
        border: "1px solid rgba(245, 158, 11, 0.32)",
      },
    };
  }
  if (label === "Unbilled") {
    return {
      label,
      title: "Not yet invoiced — no active rate card matched",
      style: {
        background: "rgba(239, 90, 42, 0.12)",
        color: "var(--spark-orange)",
        border: "1px solid rgba(239, 90, 42, 0.35)",
      },
    };
  }
  return null;
}

export const EventPnlView: React.FC<{
  rows: readonly PnlRow[];
  start: string;
  end: string;
  initialSearch?: string;
  initialFlaggedOnly?: boolean;
  initialUnbilledOnly?: boolean;
  initialSort?: PnlSortState | null;
}> = ({
  rows,
  start,
  end,
  initialSearch = "",
  initialFlaggedOnly = false,
  initialUnbilledOnly = false,
  initialSort = null,
}) => {
  const inRouter = useInRouterContext();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [search, setSearch] = useState(initialSearch);
  const [flaggedOnly, setFlaggedOnly] = useState(initialFlaggedOnly);
  const [marginTriage, setMarginTriage] = useState<PnlMarginTriage>(() =>
    initialUnbilledOnly ? "unbilled" : "all",
  );
  const [sort, setSort] = useState<PnlSortState | null>(initialSort);
  const [briefCopied, setBriefCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    [],
  );

  const flaggedCount = useMemo(
    () => rows.filter((r) => r.estimated || r.missingRates > 0).length,
    [rows],
  );
  const lowMarginCount = useMemo(
    () => rows.filter(isLowMarginPnlRow).length,
    [rows],
  );
  const allUnbilledCount = useMemo(
    () => rows.filter((r) => r.isBilled === false).length,
    [rows],
  );

  const marginTriageOptions = useMemo<
    readonly LeafTabOption<PnlMarginTriage>[]
  >(
    () => [
      {
        key: "all",
        label: "All",
        count: rows.length,
        title: "Show all events in this reporting window",
      },
      {
        key: "low_margin",
        label: "Low margin (<25%)",
        count: lowMarginCount,
        title: "Isolate activations with gross margin below 25%",
      },
      {
        key: "unbilled",
        label: "Unbilled",
        count: allUnbilledCount,
        title: "Unbilled only — events not yet linked to a client invoice",
      },
    ],
    [rows.length, lowMarginCount, allUnbilledCount],
  );

  const filteredRows = useMemo(() => {
    const base = filterPnlRows(rows, {
      search,
      flaggedOnly,
      unbilledOnly: marginTriage === "unbilled",
    });
    return marginTriage === "low_margin"
      ? base.filter(isLowMarginPnlRow)
      : base;
  }, [rows, search, flaggedOnly, marginTriage]);

  const sortedRows = useMemo(
    () => sortPnlRows(filteredRows, sort),
    [filteredRows, sort],
  );

  const totals = useMemo(() => computePnlTotals(sortedRows), [sortedRows]);

  const { maxTotalCost, maxAbsMargin } = useMemo(() => {
    let maxCost = 0;
    let maxMargin = 0;
    for (const r of sortedRows) {
      if (r.totalCost > maxCost) maxCost = r.totalCost;
      if (r.grossMargin != null && Math.abs(r.grossMargin) > maxMargin) {
        maxMargin = Math.abs(r.grossMargin);
      }
    }
    return { maxTotalCost: maxCost, maxAbsMargin: maxMargin };
  }, [sortedRows]);

  const { avgPerHour, avgPerEvent } = totals;
  const isFiltered =
    search.trim().length > 0 || flaggedOnly || marginTriage !== "all";

  const resetFilters = useCallback(() => {
    setSearch("");
    setFlaggedOnly(false);
    setMarginTriage("all");
  }, []);

  const handleCopyMarginBrief = useCallback(async () => {
    if (sortedRows.length === 0) return;
    const activeFilterParts: string[] = [];
    if (marginTriage === "low_margin") {
      activeFilterParts.push("Low margin (<25%)");
    } else if (marginTriage === "unbilled") {
      activeFilterParts.push("Unbilled");
    }
    if (flaggedOnly) activeFilterParts.push("Incomplete / Est.");
    if (search.trim()) activeFilterParts.push(`Search: "${search.trim()}"`);

    const brief = buildPnlMarginBrief({
      start,
      end,
      rows: sortedRows,
      totals,
      filterSummary:
        activeFilterParts.length > 0 ? activeFilterParts.join(", ") : undefined,
    });

    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setBriefCopied(false);
        copyTimerRef.current = null;
      }, 2200);
      showAlert("Event P&L margin brief copied.", "success");
    } catch {
      showAlert("Could not copy margin brief.", "warning");
    }
  }, [
    sortedRows,
    marginTriage,
    flaggedOnly,
    search,
    start,
    end,
    totals,
    showAlert,
  ]);

  const toggleSort = (key: PnlSortKey) => {
    setSort((prev) => nextPnlSortState(prev, key));
  };

  const ariaSortFor = (
    key: PnlSortKey,
  ): "ascending" | "descending" | "none" => {
    if (sort?.key !== key) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
  };

  const renderSortTh = (
    key: PnlSortKey,
    label: string,
    align: "left" | "right" = "right",
  ) => (
    <th
      scope="col"
      aria-sort={ariaSortFor(key)}
      className={`${align === "left" ? "text-left" : "text-right"} px-3 py-2.5 text-xs font-semibold whitespace-nowrap`}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={`inline-flex items-center ${
          align === "left" ? "justify-start" : "justify-end"
        } gap-1 text-xs font-semibold cursor-pointer bg-transparent border-0 p-0 transition-colors hover:text-[var(--spark-text)]`}
        style={{
          color:
            sort?.key === key ? "var(--spark-text)" : "var(--spark-text-meta)",
        }}
      >
        <span>{label}</span>
        <SortGlyph column={key} sort={sort} />
      </button>
    </th>
  );

  const exportCsv = () => {
    const csv = buildPnlCsv(sortedRows, totals);
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pnl_${start}_${end}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const marginToneColor =
    totals.grossMargin == null
      ? "var(--spark-text)"
      : totals.grossMargin >= 0
        ? "var(--spark-ok-ink, var(--spark-lime))"
        : "var(--spark-orange)";

  const financeStats = [
    {
      label: "Billable revenue",
      value: totals.hasRevenue ? money(totals.billableRevenue) : "—",
      sub:
        totals.invoicedRevenue > 0
          ? `${money(totals.invoicedRevenue)} invoiced`
          : totals.hasRevenue
            ? "Rate card estimate"
            : "No rate card or invoice",
      color: "var(--spark-text)",
    },
    {
      label: "Total cost",
      value: money(totals.total),
      sub: `${sortedRows.length} ${sortedRows.length === 1 ? "event" : "events"}`,
      color: "var(--spark-text)",
    },
    {
      label: "Gross margin",
      value:
        totals.grossMargin != null
          ? `${money(totals.grossMargin)}${
              totals.grossMarginPct != null
                ? ` (${fmtPct(totals.grossMarginPct)})`
                : ""
            }`
          : "—",
      sub:
        totals.grossMargin != null
          ? "Revenue minus labor & spend"
          : "Add rate card or invoice",
      color: marginToneColor,
    },
    {
      label: "Unbilled shifts",
      value: String(totals.unbilledCount),
      sub:
        totals.unbilledCount > 0
          ? "Not yet linked to an invoice"
          : "All events in view billed",
      color:
        totals.unbilledCount > 0 ? "var(--spark-orange)" : "var(--spark-text)",
    },
  ];

  const breakdownStats = [
    { label: "Labor", value: money(totals.labor) },
    { label: "Spend", value: money(totals.spend) },
    { label: "Hours", value: totals.hours.toFixed(1) },
    {
      label: "Avg / hr",
      value: avgPerHour != null ? moneyExact(avgPerHour) : "—",
    },
    {
      label: "Avg / event",
      value: avgPerEvent != null ? money(avgPerEvent) : "—",
    },
  ];

  return (
    <>
      {/* Flattened hairline-divided financial & unit-cost KPI strip */}
      <div className="spark-card overflow-hidden mb-4">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{
            background: "var(--spark-hairline, var(--spark-border))",
            borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {financeStats.map((stat) => (
            <div
              key={stat.label}
              className="px-4 py-3.5"
              style={{ background: "var(--spark-surface)" }}
            >
              <p
                className="text-xs font-medium m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {stat.label}
              </p>
              <p
                className="tab-num mt-1 mb-0 text-xl font-bold"
                style={{ color: stat.color }}
              >
                {stat.value}
              </p>
              <p
                className="mono text-xs mt-1 mb-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {stat.sub}
              </p>
            </div>
          ))}
        </div>
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          {breakdownStats.map((stat) => (
            <div
              key={stat.label}
              className="px-4 py-3"
              style={{ background: "var(--spark-surface)" }}
            >
              <p
                className="text-xs font-medium m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {stat.label}
              </p>
              <p
                className="tab-num mt-1 mb-0 text-lg font-semibold"
                style={{ color: "var(--spark-text)" }}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {totals.missing > 0 && (
        <p
          className="text-xs mb-3 inline-flex items-center gap-1.5"
          style={{ color: "var(--spark-flag-ink)" }}
        >
          <AlertTriangle size={14} strokeWidth={1.75} className="shrink-0" />
          <span>
            {totals.missing} booked BA(s) in this range have no booked rate —
            labor totals are incomplete for their events. Set rates on the gig
            bookings to close the gap.
          </span>
        </p>
      )}

      {/* Margin triage LeafTabs + search + flagged toggle + Copy Margin Brief & Export CSV */}
      <div className="space-y-2.5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="overflow-x-auto max-w-full">
            <LeafTabs
              size="sm"
              ariaLabel="Event margin triage"
              value={marginTriage}
              onChange={setMarginTriage}
              options={marginTriageOptions}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="pnl-copy-margin-brief-btn"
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
              onClick={exportCsv}
              disabled={sortedRows.length === 0}
              className="spark-btn-primary !py-1.5 !px-3 !text-xs whitespace-nowrap"
            >
              <Download size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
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
              placeholder="Search events…"
              aria-label="Search events"
              className="spark-input w-full text-xs rounded-lg pl-8 pr-7 py-1.5"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 p-0.5 rounded cursor-pointer bg-transparent border-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={13} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </label>

          {flaggedCount > 0 ? (
            <button
              type="button"
              aria-pressed={flaggedOnly}
              onClick={() => setFlaggedOnly((v) => !v)}
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium whitespace-nowrap"
              style={
                flaggedOnly
                  ? {
                      background: "rgba(239, 90, 42, 0.14)",
                      borderColor: "rgba(239, 90, 42, 0.42)",
                      color: "var(--spark-flag-ink)",
                    }
                  : undefined
              }
            >
              <span>Incomplete / Est. only</span>
              <span className="tab-num opacity-80">({flaggedCount})</span>
            </button>
          ) : null}

          {isFiltered ? (
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Showing {sortedRows.length} of {rows.length}
            </span>
          ) : null}
        </div>
      </div>

      {/* Stacked mobile P&L cards */}
      <div data-testid="pnl-mobile-cards" className="md:hidden space-y-3">
        {sortedRows.length === 0 ? (
          <div
            className="spark-card p-6 text-center space-y-2"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <p className="text-xs m-0">
              {isFiltered
                ? "No events match the current filter."
                : "No staffed or cost-bearing events in this range."}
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
            const displayName = cleanEventName(r.name) || r.name;
            const badge = billingBadgeMeta(r);
            const rowMarginColor =
              r.grossMargin == null
                ? "var(--spark-text-meta)"
                : r.grossMargin >= 0
                  ? "var(--spark-ok-ink, var(--spark-lime))"
                  : "var(--spark-orange)";
            return (
              <article
                key={r.uuid}
                className="rounded-xl p-3.5 space-y-3"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {inRouter ? (
                      <Link
                        to={`/event/view/${r.uuid}`}
                        className="text-sm font-semibold no-underline hover:underline block truncate"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {displayName}
                      </Link>
                    ) : (
                      <a
                        href={`/event/view/${r.uuid}`}
                        className="text-sm font-semibold no-underline hover:underline block truncate"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {displayName}
                      </a>
                    )}
                    <p
                      className="mono text-xs m-0 mt-0.5 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {r.date ? formatEventDate(r.date) : "—"} · {r.baCount} BA
                      {r.baCount === 1 ? "" : "s"} · {r.hours.toFixed(1)} hrs
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {badge ? (
                      <span
                        title={badge.title}
                        className="mono text-xs font-semibold px-2 py-0.5 rounded-full inline-block"
                        style={badge.style}
                      >
                        {badge.label}
                      </span>
                    ) : null}
                    {r.estimated &&
                      (inRouter ? (
                        <Link
                          to="/timesheet"
                          className="mono text-xs font-semibold px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                          style={{
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-ink)",
                          }}
                          title="No check-in/out pair for at least one BA — review check-ins on Timesheet"
                        >
                          Est.
                        </Link>
                      ) : (
                        <a
                          href="/timesheet"
                          className="mono text-xs font-semibold px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                          style={{
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-ink)",
                          }}
                          title="No check-in/out pair for at least one BA — review check-ins on Timesheet"
                        >
                          Est.
                        </a>
                      ))}
                    {r.missingRates > 0 &&
                      (inRouter ? (
                        <Link
                          to={`/event/view/${r.uuid}`}
                          className="mono text-xs font-semibold px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                          style={{
                            background: "rgba(239, 90, 42, 0.12)",
                            color: "var(--spark-flag-ink, var(--spark-orange))",
                          }}
                          title="BAs without a booked rate — open event bookings to set rates"
                        >
                          {r.missingRates} no rate
                        </Link>
                      ) : (
                        <a
                          href={`/event/view/${r.uuid}`}
                          className="mono text-xs font-semibold px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                          style={{
                            background: "rgba(239, 90, 42, 0.12)",
                            color: "var(--spark-flag-ink, var(--spark-orange))",
                          }}
                          title="BAs without a booked rate — open event bookings to set rates"
                        >
                          {r.missingRates} no rate
                        </a>
                      ))}
                  </div>
                </div>

                <div
                  className="grid grid-cols-3 gap-2.5 pt-2.5"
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
                      Cost
                    </p>
                    <p className="tab-num text-sm font-semibold m-0 mt-0.5">
                      {money(r.totalCost)}
                    </p>
                    <p
                      className="mono text-xs m-0 mt-0.5 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {money(r.laborCost)} + {money(r.spend)}
                    </p>
                  </div>
                  <div>
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Revenue
                    </p>
                    <p className="tab-num text-sm font-semibold m-0 mt-0.5">
                      {r.billableRevenue != null
                        ? money(r.billableRevenue)
                        : "—"}
                    </p>
                  </div>
                  <div className="text-right">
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
                      {r.grossMargin != null ? money(r.grossMargin) : "—"}
                    </p>
                    {r.grossMarginPct != null ? (
                      <p
                        className="mono text-xs m-0 mt-0.5 tab-num"
                        style={{ color: rowMarginColor }}
                      >
                        {fmtPct(r.grossMarginPct)}
                      </p>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      <div
        className="hidden md:block spark-table-scroll max-h-[72vh] overflow-y-auto rounded-xl"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
          <thead className="spark-sticky-thead">
            <tr
              style={{
                background: "rgba(var(--spark-ink-rgb),0.04)",
                color: "var(--spark-text-meta)",
              }}
            >
              {renderSortTh("date", "Date", "left")}
              {renderSortTh("name", "Event", "left")}
              {renderSortTh("baCount", "BAs", "right")}
              {renderSortTh("hours", "Hours", "right")}
              {renderSortTh("laborCost", "Labor", "right")}
              {renderSortTh("spend", "Spend", "right")}
              {renderSortTh("totalCost", "Total", "right")}
              {renderSortTh("billableRevenue", "Revenue", "right")}
              {renderSortTh("grossMargin", "Margin", "right")}
              <th
                scope="col"
                className="text-left px-3 py-2.5 text-xs font-semibold whitespace-nowrap"
              >
                Billing
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-3 py-6 text-center text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <div className="space-y-2">
                    <p className="m-0">
                      {isFiltered
                        ? "No events match the current filter."
                        : "No staffed or cost-bearing events in this range."}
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
                </td>
              </tr>
            ) : (
              sortedRows.map((r) => {
                const sharePct =
                  totals.total > 0 && r.totalCost > 0
                    ? Math.min(100, (r.totalCost / totals.total) * 100)
                    : 0;
                const costBarPct = computeMicroBarPct(
                  r.totalCost,
                  maxTotalCost,
                );
                const marginBarPct = computeMicroBarPct(
                  r.grossMargin != null ? Math.abs(r.grossMargin) : 0,
                  maxAbsMargin,
                );
                const badge = billingBadgeMeta(r);
                const rowMarginColor =
                  r.grossMargin == null
                    ? "var(--spark-text-meta)"
                    : r.grossMargin >= 0
                      ? "var(--spark-ok-ink, var(--spark-lime))"
                      : "var(--spark-orange)";
                return (
                  <tr
                    key={r.uuid}
                    style={{
                      borderTop: "1px solid rgba(var(--spark-ink-rgb),0.05)",
                    }}
                  >
                    <td
                      className="px-3 py-2 mono text-xs whitespace-nowrap"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {r.date ? formatEventDate(r.date) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {/* Walk-in titles start with the date the Date column
                          already shows; print it once. */}
                      {inRouter ? (
                        <Link
                          to={`/event/view/${r.uuid}`}
                          className="no-underline hover:underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {cleanEventName(r.name) || r.name}
                        </Link>
                      ) : (
                        <a
                          href={`/event/view/${r.uuid}`}
                          className="no-underline hover:underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {cleanEventName(r.name) || r.name}
                        </a>
                      )}
                      {r.estimated &&
                        (inRouter ? (
                          <Link
                            to="/timesheet"
                            data-testid="pnl-badge-est"
                            className="mono text-xs font-semibold ml-2 px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                            style={{
                              background: "var(--spark-warn-bg)",
                              color: "var(--spark-warn-ink)",
                            }}
                            title="No check-in/out pair for at least one BA — review check-ins on Timesheet"
                          >
                            Est.
                          </Link>
                        ) : (
                          <a
                            href="/timesheet"
                            data-testid="pnl-badge-est"
                            className="mono text-xs font-semibold ml-2 px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                            style={{
                              background: "var(--spark-warn-bg)",
                              color: "var(--spark-warn-ink)",
                            }}
                            title="No check-in/out pair for at least one BA — review check-ins on Timesheet"
                          >
                            Est.
                          </a>
                        ))}
                      {r.missingRates > 0 &&
                        (inRouter ? (
                          <Link
                            to={`/event/view/${r.uuid}`}
                            data-testid="pnl-badge-no-rate"
                            className="mono text-xs font-semibold ml-2 px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                            style={{
                              background: "rgba(239, 90, 42, 0.12)",
                              color: "var(--spark-flag-ink, var(--spark-orange))",
                            }}
                            title="BAs without a booked rate — open event bookings to set rates"
                          >
                            {r.missingRates} no rate
                          </Link>
                        ) : (
                          <a
                            href={`/event/view/${r.uuid}`}
                            data-testid="pnl-badge-no-rate"
                            className="mono text-xs font-semibold ml-2 px-1.5 py-0.5 rounded no-underline hover:underline inline-flex items-center"
                            style={{
                              background: "rgba(239, 90, 42, 0.12)",
                              color: "var(--spark-flag-ink, var(--spark-orange))",
                            }}
                            title="BAs without a booked rate — open event bookings to set rates"
                          >
                            {r.missingRates} no rate
                          </a>
                        ))}
                    </td>
                    <td className="px-3 py-2 text-right tab-num">
                      {r.baCount}
                    </td>
                    <td className="px-3 py-2 text-right tab-num">
                      {r.hours.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-right tab-num">
                      {money(r.laborCost)}
                    </td>
                    <td className="px-3 py-2 text-right tab-num">
                      {money(r.spend)}
                    </td>
                    <td className="px-3 py-2 text-right tab-num font-semibold whitespace-nowrap min-w-[132px]">
                      <div className="relative inline-flex w-full items-center justify-end gap-1.5 px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                        {costBarPct > 0 ? (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                            style={{
                              width: `${costBarPct}%`,
                              background: "rgba(var(--spark-ink-rgb), 0.14)",
                            }}
                          />
                        ) : null}
                        <span className="relative z-[1]">
                          {money(r.totalCost)}
                        </span>
                        {totals.total > 0 ? (
                          <span
                            className="relative z-[1] text-xs font-normal"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {Math.round(sharePct)}%
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tab-num whitespace-nowrap">
                      {r.billableRevenue != null ? (
                        money(r.billableRevenue)
                      ) : (
                        <span style={{ color: "var(--spark-text-meta)" }}>
                          —
                        </span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-right tab-num font-semibold whitespace-nowrap min-w-[130px]"
                      style={{ color: rowMarginColor }}
                    >
                      {r.grossMargin != null ? (
                        <div className="relative inline-flex w-full items-center justify-end gap-1.5 px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                          {marginBarPct > 0 ? (
                            <span
                              aria-hidden
                              className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                              style={{
                                width: `${marginBarPct}%`,
                                background:
                                  r.grossMargin >= 0
                                    ? "rgba(var(--spark-ok-rgb), 0.14)"
                                    : "rgba(239, 90, 42, 0.14)",
                              }}
                            />
                          ) : null}
                          <span className="relative z-[1]">
                            {money(r.grossMargin)}
                          </span>
                          {r.grossMarginPct != null ? (
                            <span
                              className="relative z-[1] mono text-xs font-normal"
                              style={{ opacity: 0.85 }}
                            >
                              {fmtPct(r.grossMarginPct)}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {badge ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            title={badge.title}
                            className="mono text-xs font-semibold px-2 py-0.5 rounded-full inline-block"
                            style={badge.style}
                          >
                            {badge.label}
                          </span>
                          {badge.label === "Unbilled" && inRouter ? (
                            <Link
                              to="/billing?filter=unbilled"
                              className="text-xs font-medium underline underline-offset-2"
                              style={{ color: "var(--spark-link)" }}
                              title="Open unbilled shifts in Billing to draft an invoice"
                            >
                              Draft invoice →
                            </Link>
                          ) : null}
                        </div>
                      ) : (
                        <span
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          —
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
              <tr
                className="font-bold tab-num"
                style={{
                  color: "var(--spark-text)",
                }}
              >
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-left text-xs font-semibold"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  TOTAL
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-left text-xs font-medium"
                  style={{
                    color: "var(--spark-text-meta)",
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {sortedRows.length}{" "}
                  {sortedRows.length === 1 ? "event" : "events"}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {totals.baCount}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {totals.hours.toFixed(1)}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {money(totals.labor)}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {money(totals.spend)}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {money(totals.total)}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                  style={{
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {totals.hasRevenue ? money(totals.billableRevenue) : "—"}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-right whitespace-nowrap"
                  style={{
                    color: marginToneColor,
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {totals.grossMargin != null ? (
                    <>
                      <span>{money(totals.grossMargin)}</span>
                      {totals.grossMarginPct != null ? (
                        <span className="mono text-xs font-normal ml-1.5">
                          {fmtPct(totals.grossMarginPct)}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-left mono text-xs font-medium"
                  style={{
                    color:
                      totals.unbilledCount > 0
                        ? "var(--spark-orange)"
                        : "var(--spark-text-meta)",
                    background: "var(--spark-surface-2, var(--spark-surface))",
                    boxShadow: "inset 0 1px 0 var(--spark-border)",
                  }}
                >
                  {totals.unbilledCount > 0
                    ? `${totals.unbilledCount} unbilled`
                    : "All billed"}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </>
  );
};

const Table: React.FC<{
  tenantId: string;
  start: string;
  end: string;
  initialUnbilledOnly?: boolean;
  initialSearch?: string;
}> = ({ tenantId, start, end, initialUnbilledOnly, initialSearch }) => {
  const data = useLazyLoadQuery<EventPnlQueryType>(
    EventPnlQuery,
    { tenantId, startDate: start, endDate: end },
    { fetchPolicy: "store-and-network" },
  );
  const rows = useMemo(() => data.eventPnl ?? [], [data.eventPnl]);
  return (
    <EventPnlView
      rows={rows}
      start={start}
      end={end}
      initialUnbilledOnly={initialUnbilledOnly}
      initialSearch={initialSearch}
    />
  );
};

const SparkPnl: React.FC = () => {
  const { tenantId } = useAuthStore();
  const [searchParams] = useSearchParams();
  const urlUnbilledOnly = searchParams.get("filter") === "unbilled";
  const urlSearch = searchParams.get("client") ?? "";
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const prevSharedPeriodRef = useRef<SharedReportingPeriod | null>(sharedPeriod);

  const initialPreset = useMemo<PnlPeriodPreset>(
    () => presetFromSharedPeriod(useReportingPeriodStore.getState().period),
    [],
  );
  const initialDates = useMemo(
    () =>
      datesForPnlPreset(initialPreset === "custom" ? "30d" : initialPreset),
    [initialPreset],
  );

  const [preset, setPreset] = useState<PnlPeriodPreset>(initialPreset);
  const [start, setStart] = useState(initialDates.start);
  const [end, setEnd] = useState(initialDates.end);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod || preset === "custom") return;
    const nextPreset = presetFromSharedPeriod(sharedPeriod);
    const nextDates = datesForPnlPreset(
      nextPreset === "custom" ? "30d" : nextPreset,
    );
    startTransition(() => {
      setPreset(nextPreset);
      setStart(nextDates.start);
      setEnd(nextDates.end);
    });
  }, [sharedPeriod, preset]);

  const handlePresetChange = useCallback(
    (next: PnlPeriodPreset) => {
      if (next === "custom") {
        startTransition(() => setPreset("custom"));
        return;
      }
      const norm = normalizeSharedPeriod(next);
      if (norm) {
        prevSharedPeriodRef.current = norm;
        setSharedPeriod(norm);
      }
      const nextDates = datesForPnlPreset(next);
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
      <div className="w-full max-w-[1600px] space-y-5 spark-scale">
        <div className="flex flex-wrap items-center gap-2">
          <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
          <SparkHubTabs
            tabs={BUDGET_PNL_SUBTABS}
            ariaLabel="Budget & P&L views"
          />
        </div>
        <SparkPageHeader
          eyebrow="Budget & P&L · Internal"
          title="Event P&L"
          support="Labor (check-in to check-out × booked rate), expense-receipt spend, billable revenue, and live agency gross margin per event."
          action={
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <div className="overflow-x-auto max-w-full">
                <LeafTabs
                  size="sm"
                  ariaLabel="P&L reporting window"
                  value={preset}
                  onChange={handlePresetChange}
                  options={PNL_PERIOD_OPTIONS}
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
        {tenantId ? (
          <div className={isPending ? "spark-pending-dim" : undefined}>
            <Suspense
              fallback={
                <div data-testid="pnl-skeleton">
                  <PanelSkeleton label="Loading event P&L" />
                </div>
              }
            >
              <Table
                tenantId={tenantId}
                start={start}
                end={end}
                initialUnbilledOnly={urlUnbilledOnly}
                initialSearch={urlSearch}
              />
            </Suspense>
          </div>
        ) : (
          <p
            className="text-sm"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Pick a tenant first (top-left switcher).
          </p>
        )}
      </div>
    </Layout>
  );
};

export default SparkPnl;
