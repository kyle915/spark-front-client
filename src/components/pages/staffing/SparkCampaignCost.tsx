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
import { fetchQuery } from "relay-runtime";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { BUDGET_PNL_SUBTABS, REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { CampaignCostQuery } from "@/api/queries/CampaignCostQuery";
import type { CampaignCostQuery as CampaignCostQueryType } from "@api/queries/__generated__/CampaignCostQuery.graphql";
import { ClientLiveTokenQuery } from "@/api/queries/ClientLiveTokenQuery";
import type { ClientLiveTokenQuery as ClientLiveTokenQueryType } from "@api/queries/__generated__/ClientLiveTokenQuery.graphql";
import {
  normalizeSharedPeriod,
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { clientLivePublicUrl } from "@/utils/publicHosts";

/**
 * Campaign cost & live agency gross margin — per-brand labor, receipt spend,
 * live billable/invoiced revenue from invoices + rate cards, real gross margin
 * (% and $), and unbilled completed shift exposure.
 */
type Report = CampaignCostQueryType["response"]["campaignCost"];
type Row = Report["rows"][number];

type CostPeriodPreset = "30d" | "90d" | "ytd" | "custom";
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

const PERIOD_OPTIONS: ReadonlyArray<{
  key: CostPeriodPreset;
  label: string;
}> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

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

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const SortGlyph: React.FC<{
  column: CostSortKey;
  activeKey: CostSortKey;
  dir: SortDir;
}> = ({ column, activeKey, dir }) => {
  if (activeKey === column) {
    return dir === "asc" ? (
      <ArrowUp size={11.5} strokeWidth={2} aria-hidden="true" />
    ) : (
      <ArrowDown size={11.5} strokeWidth={2} aria-hidden="true" />
    );
  }
  return (
    <ArrowUpDown
      size={11}
      strokeWidth={1.75}
      className="opacity-45"
      aria-hidden="true"
    />
  );
};

const CampaignCostSkeleton: React.FC = () => (
  <div
    className="space-y-5"
    aria-busy="true"
    aria-label="Loading campaign costs"
    data-testid="campaign-cost-skeleton"
  >
    {/* Fused 4-tile financial KPI strip */}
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
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-28 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-36 rounded" />
          </div>
        ))}
      </div>
    </div>

    {/* Toolbar skeleton */}
    <div className="flex items-center justify-between gap-2">
      <div className="spark-skeleton skeleton-block h-4 w-44 rounded" />
      <div className="spark-skeleton skeleton-block h-8 w-28 rounded-lg" />
    </div>

    {/* Tabular rows skeleton */}
    <div className="space-y-2.5">
      <div className="spark-skeleton skeleton-block h-8 w-full rounded" />
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div
          key={row}
          className="grid grid-cols-6 gap-3 py-2.5"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div className="spark-skeleton skeleton-block h-4 col-span-2 w-3/4 rounded" />
          <div className="spark-skeleton skeleton-block h-4 w-16 rounded ml-auto" />
          <div className="spark-skeleton skeleton-block h-4 w-20 rounded ml-auto" />
          <div className="spark-skeleton skeleton-block h-4 w-20 rounded ml-auto" />
          <div className="spark-skeleton skeleton-block h-4 w-20 rounded ml-auto" />
        </div>
      ))}
    </div>
  </div>
);

const Inner: React.FC<{ startDate: string; endDate: string }> = ({
  startDate,
  endDate,
}) => {
  const data = useLazyLoadQuery<CampaignCostQueryType>(
    CampaignCostQuery,
    { startDate, endDate },
    { fetchPolicy: "store-and-network" },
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
  const [sort, setSort] = useState<{ key: CostSortKey; dir: SortDir }>({
    key: "totalCost",
    dir: "desc",
  });
  const env = useRelayEnvironment();
  const [copied, setCopied] = useState<string | null>(null);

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
    const map = new Map<
      string,
      {
        revenue: number | null;
        margin: number | null;
        marginPct: number | null;
        isManual: boolean;
      }
    >();
    for (const r of rows) {
      const rawOverride = revenueOverrides[r.tenantId];
      const parsedOverride =
        rawOverride !== undefined && rawOverride.trim() !== ""
          ? parseFloat(rawOverride)
          : NaN;
      if (r.billableRevenue == null && !Number.isNaN(parsedOverride)) {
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
    return [...rows].sort((a, b) => {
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
  }, [rows, rowFinance, sort]);

  const { maxTotalCost, maxAbsMargin, totalEvents, totalHours } = useMemo(() => {
    let maxCost = 0;
    let maxMargin = 0;
    let eventsSum = 0;
    let hoursSum = 0;
    for (const r of rows) {
      eventsSum += r.events;
      hoursSum += r.hours;
      if (r.totalCost > maxCost) maxCost = r.totalCost;
      const m = rowFinance.get(r.tenantId)?.margin;
      if (m != null && Math.abs(m) > maxMargin) {
        maxMargin = Math.abs(m);
      }
    }
    return {
      maxTotalCost: maxCost,
      maxAbsMargin: maxMargin,
      totalEvents: eventsSum,
      totalHours: hoursSum,
    };
  }, [rows, rowFinance]);

  const summary = useMemo(() => {
    if (!report) {
      return {
        revenue: null as number | null,
        margin: null as number | null,
        marginPct: null as number | null,
      };
    }
    if (!hasManualOverrides) {
      return {
        revenue: report.billableRevenue ?? null,
        margin: report.grossMargin ?? null,
        marginPct: report.grossMarginPct ?? null,
      };
    }
    let revSum = 0;
    let anyRev = false;
    for (const r of rows) {
      const fin = rowFinance.get(r.tenantId);
      if (fin?.revenue != null) {
        revSum += fin.revenue;
        anyRev = true;
      }
    }
    if (!anyRev) {
      return { revenue: null, margin: null, marginPct: null };
    }
    const margin = revSum - report.totalCost;
    const marginPct = revSum > 0 ? (margin / revSum) * 100 : null;
    return { revenue: revSum, margin, marginPct };
  }, [report, rows, rowFinance, hasManualOverrides]);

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
      totalEvents,
      rows.reduce((sum, r) => sum + r.shifts, 0),
      totalHours.toFixed(1),
      report.totalLabor.toFixed(2),
      report.totalSpend.toFixed(2),
      report.totalCost.toFixed(2),
      rows.reduce((sum, r) => sum + r.samples, 0),
      "",
      rows.reduce((sum, r) => sum + r.unitsSold, 0),
      "",
      "",
      summary.revenue != null ? summary.revenue.toFixed(2) : "",
      summary.margin != null ? summary.margin.toFixed(2) : "",
      summary.marginPct != null ? summary.marginPct.toFixed(1) : "",
      report.unbilledEventsCount,
      report.unbilledEstimatedRevenue.toFixed(2),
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
    summary.margin == null
      ? "rgba(var(--spark-ink-rgb),0.35)"
      : summary.margin >= 0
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
      className={`mono text-[11px] px-3 py-2.5 whitespace-nowrap uppercase font-semibold ${
        align === "left" ? "text-left" : "text-right"
      }`}
      style={{
        letterSpacing: "0.08em",
        color:
          sort.key === key ? "var(--spark-text)" : "var(--spark-text-meta)",
      }}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={`inline-flex items-center ${
          align === "left" ? "justify-start" : "justify-end"
        } gap-1 uppercase font-semibold bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]`}
        style={{ color: "inherit", letterSpacing: "inherit" }}
      >
        <span>{label}</span>
        <SortGlyph column={key} activeKey={sort.key} dir={sort.dir} />
      </button>
    </th>
  );

  return (
    <>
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
              {money(summary.revenue)}
            </p>
            <p
              className="mono text-[11px] mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {report.invoicedRevenue != null && report.invoicedRevenue > 0
                ? `${money(report.invoicedRevenue)} invoiced`
                : `${rows.length} campaign${rows.length === 1 ? "" : "s"}`}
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
              {money(report.totalCost)}
            </p>
            <p
              className="mono text-[11px] mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {money(report.totalLabor)} labor · {money(report.totalSpend)}{" "}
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
                  summary.margin == null
                    ? "var(--spark-text)"
                    : totalMarginColor,
              }}
            >
              {summary.margin != null ? (
                <>
                  <span>{money(summary.margin)}</span>
                  {summary.marginPct != null ? (
                    <span className="mono text-sm font-semibold ml-1.5">
                      ({fmtPct(summary.marginPct)})
                    </span>
                  ) : null}
                </>
              ) : (
                "—"
              )}
            </p>
            <p
              className="mono text-[11px] mt-1 mb-0"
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
                  report.unbilledEventsCount > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
              }}
            >
              {money(report.unbilledEstimatedRevenue)}
            </p>
            <p
              className="mono text-[11px] mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {report.unbilledEventsCount} unbilled shift
              {report.unbilledEventsCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </div>

      {/* Table utility bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p
          className="text-xs m-0 tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {sortedRows.length} brand{sortedRows.length === 1 ? "" : "s"} ·{" "}
          {totalEvents} event{totalEvents === 1 ? "" : "s"} ·{" "}
          {totalHours.toFixed(1)} hrs
        </p>
        <button
          type="button"
          data-testid="campaign-cost-export-csv-btn"
          onClick={exportCsv}
          className="text-xs px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98]"
          style={{
            background: "var(--spark-lime, #f2f3ee)",
            color: "var(--spark-on-accent)",
          }}
        >
          <Download size={13.5} strokeWidth={1.85} aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="spark-table-scroll max-h-[72vh] overflow-y-auto">
        <table
          className="w-full text-sm"
          style={{ borderCollapse: "collapse", minWidth: 1120 }}
        >
          <thead className="spark-sticky-thead">
            <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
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
            {sortedRows.map((r) => {
              const fin = rowFinance.get(r.tenantId);
              const m = fin?.margin ?? null;
              const mPct = fin?.marginPct ?? null;
              const costBarPct = computeMicroBarPct(r.totalCost, maxTotalCost);
              const marginBarPct = computeMicroBarPct(
                m != null ? Math.abs(m) : 0,
                maxAbsMargin,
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
                      className="text-[11px] m-0 mt-0.5 tab-num"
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
                      className="mono text-[11px] mt-1 cursor-pointer"
                      style={{
                        letterSpacing: "0.04em",
                        color:
                          copied === r.tenantId
                            ? "var(--spark-lime)"
                            : "rgba(var(--spark-ink-rgb),0.55)",
                        background: "transparent",
                        border: "1px solid var(--spark-border)",
                        borderRadius: 999,
                        padding: "2px 8px",
                      }}
                      title="Copy a no-login live link to share with this client"
                    >
                      {copied === r.tenantId ? "COPIED" : "Share live link"}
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
                            className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap"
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
                          className="mono text-[11px]"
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
                        type="number"
                        inputMode="decimal"
                        placeholder="No rate card"
                        aria-label={`Manual revenue override for ${r.tenantName}`}
                        value={revenueOverrides[r.tenantId] ?? ""}
                        onChange={(e) =>
                          setRevenueOverrides((prev) => ({
                            ...prev,
                            [r.tenantId]: e.target.value,
                          }))
                        }
                        className="w-28 text-right rounded px-2 py-1 text-xs tab-num"
                        style={{
                          background: "var(--spark-bg, #0d0f10)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      />
                    )}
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
                          <div className="relative z-[1] mono text-[11px] font-medium">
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
                          className="mono text-[11px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.unbilledEstimatedRevenue > 0
                            ? `${money(r.unbilledEstimatedRevenue)} est.`
                            : "No rate card"}
                        </div>
                      </div>
                    ) : (
                      <span
                        className="mono text-[11px]"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        All billed
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold tab-num">
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                Total
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {totalEvents}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {totalHours.toFixed(1)}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {money(report.totalLabor)}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {money(report.totalSpend)}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {money(report.totalCost)}
              </td>
              <td
                className="sticky bottom-0 z-10"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              />
              <td
                className="sticky bottom-0 z-10"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              />
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {summary.revenue != null ? money(summary.revenue) : "—"}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right whitespace-nowrap"
                style={{
                  color: totalMarginColor,
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {summary.margin != null ? (
                  <div>
                    <span>{money(summary.margin)}</span>
                    {summary.marginPct != null ? (
                      <div className="mono text-[11px] font-semibold">
                        {fmtPct(summary.marginPct)}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  "—"
                )}
              </td>
              <td
                className="sticky bottom-0 z-10 px-3 py-2.5 text-right whitespace-nowrap"
                style={{
                  color:
                    report.unbilledEventsCount > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-text-meta)",
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  boxShadow: "inset 0 1px 0 var(--spark-border)",
                }}
              >
                {report.unbilledEventsCount > 0 ? (
                  <div>
                    <span>{report.unbilledEventsCount} shifts</span>
                    <div className="mono text-[11px] font-medium">
                      {money(report.unbilledEstimatedRevenue)}
                    </div>
                  </div>
                ) : (
                  "All billed"
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p
        className="text-[11px] mt-4"
        style={{ color: "var(--spark-text-meta)" }}
      >
        Labor = clocked hours × booked rate; spend = expense receipts. Revenue
        and gross margin default to live invoiced totals plus active rate-card
        estimates for unbilled shifts. Brands without a rate card allow a
        temporary manual revenue entry in your browser.
      </p>
    </>
  );
};

export default function SparkCampaignCost() {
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

  const inputStyle: React.CSSProperties = {
    background: "rgba(var(--spark-ink-rgb),0.04)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
    borderRadius: 8,
    padding: "6px 10px",
    colorScheme: inputColorScheme(),
  };

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <div className="space-y-2">
          <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Reports views" />
          <SparkHubTabs
            tabs={BUDGET_PNL_SUBTABS}
            ariaLabel="Budget and P&L views"
          />
        </div>

        <SparkPageHeader
          eyebrow="Budget & P&L"
          title="Campaign cost & margin"
          support="Live program cost, invoiced and rate-card billable revenue, agency gross margin, and unbilled shift exposure across brands."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="pill-group"
                role="group"
                aria-label="Campaign cost reporting window"
              >
                {PERIOD_OPTIONS.map((opt) => (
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
                  style={inputStyle}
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
                  style={inputStyle}
                />
              </div>
            </div>
          }
        />

        <div
          className={`spark-card p-5${isPending ? " spark-pending-dim" : ""}`}
        >
          <Suspense fallback={<CampaignCostSkeleton />}>
            <Inner startDate={start} endDate={end} />
          </Suspense>
        </div>
      </div>
    </Layout>
  );
}
