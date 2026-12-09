import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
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
import { inputColorScheme } from "@/theme/inputColorScheme";
import { cleanEventName, formatEventDate } from "@/utils/eventLabel";

/**
 * P&L — live cost, billable revenue, and agency gross margin per activation.
 *
 * labor = first clock-in -> last clock-out per BA x their booked rate
 * (a booked BA with no clock pair falls back to the event's scheduled
 * duration — those rows say "est."); spend = expense receipts; revenue =
 * invoiced line items or active rate-card estimate.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const money = (v: number) =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

const moneyExact = (v: number) =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtPct = (v: number) => `${v.toFixed(1)}%`;

// A function so the colour scheme is read at render, not at import.
const inputStyle = (): React.CSSProperties => ({
  padding: "8px 10px",
  borderRadius: 8,
  background: "rgba(var(--spark-ink-rgb),0.04)",
  border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
  color: "var(--spark-text)",
  colorScheme: inputColorScheme(),
});

export interface PnlRow {
  readonly uuid: string;
  readonly date?: string | null;
  readonly name: string;
  readonly baCount: number;
  readonly hours: number;
  readonly laborCost: number;
  readonly spend: number;
  readonly totalCost: number;
  readonly estimated: boolean;
  readonly missingRates: number;
  readonly billableRevenue?: number | null;
  readonly invoicedRevenue?: number | null;
  readonly grossMargin?: number | null;
  readonly grossMarginPct?: number | null;
  readonly isBilled?: boolean | null;
}

export type PnlSortKey =
  | "date"
  | "name"
  | "baCount"
  | "hours"
  | "laborCost"
  | "spend"
  | "totalCost"
  | "billableRevenue"
  | "grossMargin";

export interface PnlSortState {
  key: PnlSortKey;
  direction: "asc" | "desc";
}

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
  return <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden />;
};

function billingBadgeMeta(row: PnlRow): {
  label: "Invoiced" | "Estimated" | "Unbilled";
  title: string;
  style: React.CSSProperties;
} | null {
  if (row.isBilled === true) {
    return {
      label: "Invoiced",
      title: "Linked to a non-void client invoice",
      style: {
        background: "var(--spark-ok-bg, rgba(197, 245, 70, 0.14))",
        color: "var(--spark-ok-ink, var(--spark-lime))",
        border: "1px solid var(--spark-ok-border, rgba(197, 245, 70, 0.35))",
      },
    };
  }
  if (row.isBilled === false) {
    if (row.billableRevenue != null) {
      return {
        label: "Estimated",
        title: "Unbilled shift — revenue estimated from active rate card",
        style: {
          background: "var(--spark-warn-badge-bg, rgba(245, 158, 11, 0.14))",
          color: "var(--spark-warn-badge-ink, var(--spark-gold))",
          border: "1px solid rgba(245, 158, 11, 0.32)",
        },
      };
    }
    return {
      label: "Unbilled",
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

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (flaggedOnly && !r.estimated && r.missingRates <= 0) return false;
      if (unbilledOnly && r.isBilled !== false) return false;
      if (!q) return true;
      const cleaned = (cleanEventName(r.name) || r.name).toLowerCase();
      const raw = (r.name ?? "").toLowerCase();
      const dateRaw = (r.date ?? "").toLowerCase();
      const dateFmt = r.date ? formatEventDate(r.date).toLowerCase() : "";
      return (
        cleaned.includes(q) ||
        raw.includes(q) ||
        dateRaw.includes(q) ||
        dateFmt.includes(q)
      );
    });
  }, [rows, search, flaggedOnly, unbilledOnly]);

  const sortedRows = useMemo(() => {
    if (!sort) return filteredRows;
    const { key, direction } = sort;
    const dir = direction === "asc" ? 1 : -1;
    return filteredRows
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        let cmp = 0;
        if (key === "name") {
          const an = cleanEventName(a.row.name) || a.row.name;
          const bn = cleanEventName(b.row.name) || b.row.name;
          cmp = an.localeCompare(bn, undefined, {
            numeric: true,
            sensitivity: "base",
          });
        } else if (key === "date") {
          const ad = a.row.date ?? "";
          const bd = b.row.date ?? "";
          if (!ad && !bd) return a.index - b.index;
          if (!ad) return 1;
          if (!bd) return -1;
          cmp = ad.localeCompare(bd);
        } else if (key === "billableRevenue" || key === "grossMargin") {
          const av = a.row[key];
          const bv = b.row[key];
          if (av == null && bv == null) return a.index - b.index;
          if (av == null) return 1;
          if (bv == null) return -1;
          cmp = av - bv;
        } else {
          cmp = a.row[key] - b.row[key];
        }
        if (cmp !== 0) return cmp * dir;
        return a.index - b.index;
      })
      .map(({ row }) => row);
  }, [filteredRows, sort]);

  const totals = useMemo(() => {
    const acc = sortedRows.reduce(
      (t, r) => ({
        baCount: t.baCount + r.baCount,
        labor: t.labor + r.laborCost,
        spend: t.spend + r.spend,
        total: t.total + r.totalCost,
        hours: t.hours + r.hours,
        missing: t.missing + r.missingRates,
        billableRevenue:
          t.billableRevenue + (r.billableRevenue != null ? r.billableRevenue : 0),
        invoicedRevenue:
          t.invoicedRevenue + (r.invoicedRevenue != null ? r.invoicedRevenue : 0),
        hasRevenue: t.hasRevenue || r.billableRevenue != null,
        unbilledCount: t.unbilledCount + (r.isBilled === false ? 1 : 0),
      }),
      {
        baCount: 0,
        labor: 0,
        spend: 0,
        total: 0,
        hours: 0,
        missing: 0,
        billableRevenue: 0,
        invoicedRevenue: 0,
        hasRevenue: false,
        unbilledCount: 0,
      },
    );
    const grossMargin = acc.hasRevenue ? acc.billableRevenue - acc.total : null;
    const grossMarginPct =
      grossMargin != null && acc.billableRevenue > 0
        ? (grossMargin / acc.billableRevenue) * 100
        : null;
    return { ...acc, grossMargin, grossMarginPct };
  }, [sortedRows]);

  const avgPerHour = totals.hours > 0 ? totals.total / totals.hours : null;
  const avgPerEvent =
    sortedRows.length > 0 ? totals.total / sortedRows.length : null;
  const isFiltered = search.trim().length > 0 || flaggedOnly || unbilledOnly;

  const toggleSort = (key: PnlSortKey) => {
    setSort((prev) => {
      const firstDir: "asc" | "desc" = key === "name" ? "asc" : "desc";
      const secondDir: "asc" | "desc" = firstDir === "asc" ? "desc" : "asc";
      if (!prev || prev.key !== key) return { key, direction: firstDir };
      if (prev.direction === firstDir) return { key, direction: secondDir };
      return null;
    });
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
      className={`${align === "left" ? "text-left" : "text-right"} px-3 py-2 font-medium whitespace-nowrap`}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={`inline-flex items-center ${
          align === "left" ? "justify-start" : "justify-end"
        } gap-1 font-medium cursor-pointer transition-colors hover:text-[var(--spark-text)]`}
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
    const lines = [
      [
        "Date",
        "Event",
        "BAs",
        "Hours",
        "Labor",
        "Spend",
        "Total",
        "Billable revenue",
        "Invoiced revenue",
        "Gross margin",
        "Gross margin %",
        "Billing status",
        "Estimated",
        "Missing rates",
      ].join(","),
      ...sortedRows.map((r) => {
        const badge = billingBadgeMeta(r);
        return [
          r.date ?? "",
          `"${(r.name ?? "").replace(/"/g, '""')}"`,
          r.baCount,
          r.hours,
          r.laborCost.toFixed(2),
          r.spend.toFixed(2),
          r.totalCost.toFixed(2),
          r.billableRevenue != null ? r.billableRevenue.toFixed(2) : "",
          r.invoicedRevenue != null ? r.invoicedRevenue.toFixed(2) : "",
          r.grossMargin != null ? r.grossMargin.toFixed(2) : "",
          r.grossMarginPct != null ? r.grossMarginPct.toFixed(1) : "",
          badge?.label ?? "",
          r.estimated ? "yes" : "",
          r.missingRates || "",
        ].join(",");
      }),
      [
        "",
        "TOTAL",
        totals.baCount,
        totals.hours.toFixed(1),
        totals.labor.toFixed(2),
        totals.spend.toFixed(2),
        totals.total.toFixed(2),
        totals.hasRevenue ? totals.billableRevenue.toFixed(2) : "",
        totals.invoicedRevenue > 0 ? totals.invoicedRevenue.toFixed(2) : "",
        totals.grossMargin != null ? totals.grossMargin.toFixed(2) : "",
        totals.grossMarginPct != null ? totals.grossMarginPct.toFixed(1) : "",
        totals.unbilledCount > 0 ? `${totals.unbilledCount} unbilled` : "",
        "",
        "",
      ].join(","),
    ];
    const blob = new Blob([lines.join("\n")], {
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
              totals.grossMarginPct != null ? ` (${fmtPct(totals.grossMarginPct)})` : ""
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
                className="mono text-[10.5px] mt-1 mb-0"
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
            {totals.missing} booked BA(s) in this range have no booked rate — labor totals are incomplete for their events. Set rates on the gig bookings to close the gap.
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
        className="rounded-xl overflow-x-auto"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr
              className="text-xs"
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
              <th scope="col" className="text-left px-3 py-2 font-medium whitespace-nowrap">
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
                      {r.estimated && (
                        <span
                          className="mono text-[9px] ml-2"
                          style={{ color: "var(--spark-flag-ink)" }}
                          title="No clock pair for at least one BA — scheduled duration used"
                        >
                          EST.
                        </span>
                      )}
                      {r.missingRates > 0 && (
                        <span
                          className="mono text-[9px] ml-2"
                          style={{ color: "var(--spark-orange)" }}
                          title="BAs without a booked rate — labor incomplete"
                        >
                          {r.missingRates} NO RATE
                        </span>
                      )}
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
                        {sharePct > 0 ? (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                            style={{
                              width: `${Math.min(100, Math.max(4, sharePct))}%`,
                              background: "rgba(var(--spark-ink-rgb), 0.14)",
                            }}
                          />
                        ) : null}
                        <span className="relative z-[1]">
                          {money(r.totalCost)}
                        </span>
                        {totals.total > 0 ? (
                          <span
                            className="relative z-[1] text-[10px] font-normal"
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
                        <span style={{ color: "var(--spark-text-meta)" }}>—</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-right tab-num font-semibold whitespace-nowrap"
                      style={{ color: rowMarginColor }}
                    >
                      {r.grossMargin != null ? (
                        <>
                          <span>{money(r.grossMargin)}</span>
                          {r.grossMarginPct != null ? (
                            <span
                              className="mono text-[10px] font-normal ml-1.5"
                              style={{ opacity: 0.85 }}
                            >
                              {fmtPct(r.grossMarginPct)}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {badge ? (
                        <span
                          title={badge.title}
                          className="mono text-[10px] font-semibold px-2 py-0.5 rounded-full inline-block"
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
                  borderTop: "1px solid var(--spark-border)",
                  background: "rgba(var(--spark-ink-rgb),0.04)",
                  color: "var(--spark-text)",
                }}
              >
                <td className="px-3 py-2.5 text-left text-xs tracking-wider uppercase">
                  TOTAL
                </td>
                <td
                  className="px-3 py-2.5 text-left text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {sortedRows.length} {sortedRows.length === 1 ? "event" : "events"}
                </td>
                <td className="px-3 py-2.5 text-right">{totals.baCount}</td>
                <td className="px-3 py-2.5 text-right">{totals.hours.toFixed(1)}</td>
                <td className="px-3 py-2.5 text-right">{money(totals.labor)}</td>
                <td className="px-3 py-2.5 text-right">{money(totals.spend)}</td>
                <td className="px-3 py-2.5 text-right">{money(totals.total)}</td>
                <td className="px-3 py-2.5 text-right">
                  {totals.hasRevenue ? money(totals.billableRevenue) : "—"}
                </td>
                <td
                  className="px-3 py-2.5 text-right whitespace-nowrap"
                  style={{ color: marginToneColor }}
                >
                  {totals.grossMargin != null ? (
                    <>
                      <span>{money(totals.grossMargin)}</span>
                      {totals.grossMarginPct != null ? (
                        <span className="mono text-[10px] font-normal ml-1.5">
                          {fmtPct(totals.grossMarginPct)}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td
                  className="px-3 py-2.5 text-left mono text-[10.5px] font-medium"
                  style={{
                    color:
                      totals.unbilledCount > 0
                        ? "var(--spark-orange)"
                        : "var(--spark-text-meta)",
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
    { fetchPolicy: "network-only" },
  );
  const rows = useMemo(() => data.eventPnl ?? [], [data.eventPnl]);
  return <EventPnlView rows={rows} start={start} end={end} />;
};

const SparkPnl: React.FC = () => {
  const { tenantId } = useAuthStore();
  const [start, setStart] = useState(isoLocal(daysAgo(30)));
  const [end, setEnd] = useState(isoLocal(new Date()));

  return (
    <Layout>
      <div className="w-full max-w-[1600px] space-y-5 spark-scale">
        <div className="flex flex-wrap items-center gap-2">
          <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
          <SparkHubTabs tabs={BUDGET_PNL_SUBTABS} ariaLabel="Budget & P&L views" />
        </div>
        <SparkPageHeader
          eyebrow="Budget & P&L · Internal"
          title="Event P&L"
          support="Labor (clock-in to clock-out × booked rate), expense-receipt spend, billable revenue, and live agency gross margin per event."
          action={
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                style={inputStyle()}
              />
              <span style={{ color: "var(--spark-text-meta)" }}>→</span>
              <input
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                style={inputStyle()}
              />
            </div>
          }
        />
        {tenantId ? (
          <Suspense
            fallback={
              <div
                className="text-sm py-8"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Crunching costs…
              </div>
            }
          >
            <Table tenantId={tenantId} start={start} end={end} />
          </Suspense>
        ) : (
          <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
            Pick a tenant first (top-left switcher).
          </p>
        )}
      </div>
    </Layout>
  );
};

export default SparkPnl;
