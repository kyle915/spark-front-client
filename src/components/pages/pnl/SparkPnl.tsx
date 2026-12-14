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
import { Link, useInRouterContext } from "react-router";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Search,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { BUDGET_PNL_SUBTABS, REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { EventPnlQuery } from "@/api/queries/EventPnlQuery";
import type { EventPnlQuery as EventPnlQueryType } from "@api/queries/__generated__/EventPnlQuery.graphql";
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

const PNL_PERIOD_OPTIONS: ReadonlyArray<{
  key: PnlPeriodPreset;
  label: string;
}> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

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

// A function so the colour scheme is read at render, not at import.
const inputStyle = (): React.CSSProperties => ({
  padding: "6px 10px",
  borderRadius: 8,
  background: "rgba(var(--spark-ink-rgb),0.04)",
  border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
  color: "var(--spark-text)",
  colorScheme: inputColorScheme(),
});

const SortGlyph: React.FC<{
  column: PnlSortKey;
  sort: PnlSortState | null;
}> = ({ column, sort }) => {
  if (sort?.key === column) {
    return sort.direction === "asc" ? (
      <ArrowUp size={12} strokeWidth={2} aria-hidden />
    ) : (
      <ArrowDown size={12} strokeWidth={2} aria-hidden />
    );
  }
  return (
    <ArrowUpDown
      size={11}
      strokeWidth={1.75}
      className="opacity-45"
      aria-hidden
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
        background: "var(--spark-ok-bg, rgba(197, 245, 70, 0.14))",
        color: "var(--spark-ok-ink, var(--spark-lime))",
        border: "1px solid var(--spark-ok-border, rgba(197, 245, 70, 0.35))",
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

const EventPnlSkeleton: React.FC = () => (
  <div
    className="space-y-4"
    aria-busy="true"
    aria-label="Loading event P&L"
    data-testid="pnl-skeleton"
  >
    {/* Fused KPI strip skeleton */}
    <div className="spark-card overflow-hidden">
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-px"
        style={{
          background: "var(--spark-hairline, var(--spark-border))",
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-32 rounded" />
          </div>
        ))}
      </div>
      <div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3 space-y-1.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-16 rounded" />
            <div className="spark-skeleton skeleton-block h-5 w-20 rounded" />
          </div>
        ))}
      </div>
    </div>

    {/* Filter bar skeleton */}
    <div className="flex items-center justify-between gap-2.5 flex-wrap">
      <div className="spark-skeleton skeleton-block h-8 w-64 rounded-lg" />
      <div className="spark-skeleton skeleton-block h-8 w-28 rounded-lg" />
    </div>

    {/* Tabular rows skeleton */}
    <div
      className="rounded-xl p-4 space-y-3"
      style={{
        border: "1px solid var(--spark-border)",
        background: "var(--spark-surface)",
      }}
    >
      <div className="spark-skeleton skeleton-block h-7 w-full rounded" />
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div
          key={row}
          className="grid grid-cols-6 gap-3 py-2"
          style={{ borderTop: "1px solid rgba(var(--spark-ink-rgb),0.05)" }}
        >
          <div className="spark-skeleton skeleton-block h-4 w-20 rounded" />
          <div className="spark-skeleton skeleton-block h-4 col-span-2 w-4/5 rounded" />
          <div className="spark-skeleton skeleton-block h-4 w-16 rounded ml-auto" />
          <div className="spark-skeleton skeleton-block h-4 w-20 rounded ml-auto" />
          <div className="spark-skeleton skeleton-block h-4 w-16 rounded ml-auto" />
        </div>
      ))}
    </div>
  </div>
);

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
  const [search, setSearch] = useState(initialSearch);
  const [flaggedOnly, setFlaggedOnly] = useState(initialFlaggedOnly);
  const [unbilledOnly, setUnbilledOnly] = useState(initialUnbilledOnly);
  const [sort, setSort] = useState<PnlSortState | null>(initialSort);

  const flaggedCount = useMemo(
    () => rows.filter((r) => r.estimated || r.missingRates > 0).length,
    [rows],
  );
  const allUnbilledCount = useMemo(
    () => rows.filter((r) => r.isBilled === false).length,
    [rows],
  );

  const filteredRows = useMemo(
    () => filterPnlRows(rows, { search, flaggedOnly, unbilledOnly }),
    [rows, search, flaggedOnly, unbilledOnly],
  );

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
  const isFiltered = search.trim().length > 0 || flaggedOnly || unbilledOnly;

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

      {/* Instant search + filter pills + Export CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <label className="relative flex items-center w-full sm:w-64">
            <Search
              size={14}
              strokeWidth={1.75}
              className="absolute left-2.5 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden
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
                className="absolute right-2 p-0.5 rounded cursor-pointer"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={12} strokeWidth={2} aria-hidden />
              </button>
            ) : null}
          </label>

          {flaggedCount > 0 ? (
            <button
              type="button"
              aria-pressed={flaggedOnly}
              onClick={() => setFlaggedOnly((v) => !v)}
              className="text-xs px-2.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
              style={
                flaggedOnly
                  ? {
                      background: "rgba(239, 90, 42, 0.14)",
                      border: "1px solid rgba(239, 90, 42, 0.42)",
                      color: "var(--spark-flag-ink)",
                    }
                  : {
                      background: "transparent",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                    }
              }
            >
              <span>Incomplete / Est. only</span>
              <span className="tab-num opacity-80">({flaggedCount})</span>
            </button>
          ) : null}

          {allUnbilledCount > 0 ? (
            <button
              type="button"
              aria-pressed={unbilledOnly}
              onClick={() => setUnbilledOnly((v) => !v)}
              className="text-xs px-2.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
              style={
                unbilledOnly
                  ? {
                      background: "rgba(245, 158, 11, 0.14)",
                      border: "1px solid rgba(245, 158, 11, 0.42)",
                      color: "var(--spark-warn-badge-ink, var(--spark-gold))",
                    }
                  : {
                      background: "transparent",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                    }
              }
            >
              <span>Unbilled only</span>
              <span className="tab-num opacity-80">({allUnbilledCount})</span>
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

        <button
          type="button"
          onClick={exportCsv}
          disabled={sortedRows.length === 0}
          className="text-xs px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          style={{
            background: "var(--spark-lime, #f2f3ee)",
            color: "var(--spark-on-accent)",
          }}
        >
          <Download size={14} strokeWidth={1.75} aria-hidden />
          Export CSV
        </button>
      </div>

      <div
        className="spark-table-scroll max-h-[72vh] overflow-y-auto rounded-xl"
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
                  {isFiltered
                    ? "No events match the current filter."
                    : "No staffed or cost-bearing events in this range."}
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
                      {cleanEventName(r.name) || r.name}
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
                            title="No clock pair for at least one BA — review clock-ins on Timesheet"
                          >
                            EST.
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
                            title="No clock pair for at least one BA — review clock-ins on Timesheet"
                          >
                            EST.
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
                            {r.missingRates} NO RATE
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
                            {r.missingRates} NO RATE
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
                        <span
                          title={badge.title}
                          className="mono text-xs font-semibold px-2 py-0.5 rounded-full inline-block"
                          style={badge.style}
                        >
                          {badge.label}
                        </span>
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
                  className="sticky bottom-0 z-10 px-3 py-2.5 text-left text-xs tracking-wider uppercase"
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

const Table: React.FC<{ tenantId: string; start: string; end: string }> = ({
  tenantId,
  start,
  end,
}) => {
  const data = useLazyLoadQuery<EventPnlQueryType>(
    EventPnlQuery,
    { tenantId, startDate: start, endDate: end },
    { fetchPolicy: "store-and-network" },
  );
  const rows = useMemo(() => data.eventPnl ?? [], [data.eventPnl]);
  return <EventPnlView rows={rows} start={start} end={end} />;
};

const SparkPnl: React.FC = () => {
  const { tenantId } = useAuthStore();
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
          support="Labor (clock-in to clock-out × booked rate), expense-receipt spend, billable revenue, and live agency gross margin per event."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="pill-group"
                role="group"
                aria-label="P&L reporting window"
              >
                {PNL_PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={preset === opt.key}
                    onClick={() => handlePresetChange(opt.key)}
                    className={`pill-btn ${preset === opt.key ? "on" : ""}`}
                  >
                    {opt.label}
                  </button>
                ))}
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
                  className="tab-num"
                  style={inputStyle()}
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
                  className="tab-num"
                  style={inputStyle()}
                />
              </div>
            </div>
          }
        />
        {tenantId ? (
          <div className={isPending ? "spark-pending-dim" : undefined}>
            <Suspense fallback={<EventPnlSkeleton />}>
              <Table tenantId={tenantId} start={start} end={end} />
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
