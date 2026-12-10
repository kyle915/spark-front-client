import React, { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import type { Plugin } from "chart.js";
import { CalendarPlus, Download, Layers, Repeat } from "lucide-react";
import { buildRebookOneVisitWinnersUrl } from "./repeatWinnersUrl";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
import {
  TenantCohortMatrixQuery,
  TenantRepeatVisitCurveQuery,
} from "@/api/queries/CohortAnalyticsQueries";
import type { CohortAnalyticsQueriesCohortMatrixQuery as CohortQueryType } from "@api/queries/__generated__/CohortAnalyticsQueriesCohortMatrixQuery.graphql";
import type { CohortAnalyticsQueriesRepeatVisitCurveQuery as RepeatQueryType } from "@api/queries/__generated__/CohortAnalyticsQueriesRepeatVisitCurveQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import ChartBlock from "@/components/charts/ChartBlock";
import {
  barSeries,
  chartOptions,
  chartQuiet,
  peakIndex,
  percentLabel,
  valueLabels,
} from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import ErrorBoundary from "@/components/ErrorBoundary";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const allLabels = valueLabels("all");

function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const CohortMatrixBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  groupBy: "retailer" | "market";
  extraChains?: string[];
  extraStates?: string[];
  onCrossFilterChain?: (chain: string) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  groupBy,
  extraChains,
  extraStates,
  onCrossFilterChain,
}) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(extraStates && extraStates.length > 0
        ? { states: extraStates }
        : base.states
          ? { states: base.states }
          : {}),
      ...(extraChains && extraChains.length > 0
        ? { chains: extraChains }
        : base.chains
          ? { chains: base.chains }
          : {}),
    };
  }, [scope, extraChains, extraStates]);
  const [sortBy, setSortBy] = useState<"unitsSold" | "conversionPct" | "visits" | "osaRatePct">("unitsSold");

  const data = useLazyLoadQuery<CohortQueryType>(
    TenantCohortMatrixQuery,
    {
      tenantId,
      startDate,
      endDate,
      groupBy,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );

  const matrix = data.tenantCohortMatrix;
  const rows = useMemo(() => {
    const list = [...(matrix?.rows ?? [])];
    list.sort((a, b) => {
      const av = a[sortBy] ?? -1;
      const bv = b[sortBy] ?? -1;
      if (av !== bv) return Number(bv) - Number(av);
      return b.visits - a.visits;
    });
    return list;
  }, [matrix?.rows, sortBy]);

  if (!matrix || rows.length === 0) {
    return (
      <p className="text-sm" style={META}>
        No approved recaps in this date window to compare cohorts yet.
      </p>
    );
  }

  const handleExport = () => {
    downloadCsv(
      `spark-cohort-${groupBy}-${startDate}-to-${endDate}.csv`,
      [
        groupBy === "market" ? "Market" : "Retailer Banner",
        "Demos",
        "Unique Stores",
        "Consumers Sampled",
        "Units Sold",
        "Conversion %",
        "Units / Demo",
        "OSA %",
        "Avg Shelf Price ($)",
        "Price vs Target %",
        "POS Lift %",
        "Cost / Unit ($)",
      ],
      rows.map((r) => [
        r.label,
        r.visits,
        r.uniqueStores,
        r.consumers,
        r.unitsSold,
        r.conversionPct,
        r.avgUnitsPerDemo,
        r.osaRatePct,
        r.avgShelfPrice,
        r.priceVariancePct,
        r.posLiftPct,
        r.costPerUnit,
      ]),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs m-0 tab-num" style={META}>
          {rows.length} {groupBy === "market" ? "markets" : "retailer banners"} ·{" "}
          {matrix.totalVisits.toLocaleString("en-US")} demos ·{" "}
          {matrix.totalUnitsSold.toLocaleString("en-US")} units sold
          {matrix.overallConversionPct != null ? ` · ${matrix.overallConversionPct}% overall conversion` : ""}
          {matrix.targetMsrp != null ? ` · Target MSRP $${matrix.targetMsrp.toFixed(2)}` : ""}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 text-xs" style={META}>
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-lg px-2 py-1 text-xs"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-field-bg, var(--spark-surface))",
                color: "var(--spark-text)",
              }}
            >
              <option value="unitsSold">Units sold</option>
              <option value="conversionPct">Conversion %</option>
              <option value="visits">Demos run</option>
              <option value="osaRatePct">OSA %</option>
            </select>
          </label>
          <button
            type="button"
            onClick={handleExport}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={12.5} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
        <table className="w-full text-xs sm:text-sm" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr
              className="sticky top-0 z-[2]"
              style={{
                borderBottom: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <th className="text-left py-2.5 pr-3 font-medium whitespace-nowrap" style={META}>
                {groupBy === "market" ? "Market" : "Retailer banner"}
              </th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Demos</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Stores</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Sampled</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Units sold</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Conv %</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Units/demo</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>OSA %</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>Avg price</th>
              <th className="text-right py-2.5 px-2.5 font-medium whitespace-nowrap" style={META}>POS lift</th>
              <th className="text-right py-2.5 pl-2.5 font-medium whitespace-nowrap" style={META}>Cost/unit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr
                key={r.cohortKey}
                style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
              >
                <td className="py-2.5 pr-3 font-medium max-w-[200px] truncate" style={TEXT} title={r.label}>
                  {groupBy === "retailer" && onCrossFilterChain ? (
                    <button
                      type="button"
                      onClick={() => onCrossFilterChain(r.label)}
                      className="text-left font-medium truncate hover:underline bg-transparent border-0 p-0 cursor-pointer max-w-full"
                      style={TEXT}
                      title={`Filter Program Report to ${r.label}`}
                    >
                      {r.label}
                    </button>
                  ) : (
                    r.label
                  )}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">{r.visits}</td>
                <td className="py-2.5 px-2.5 text-right tab-num" style={META}>{r.uniqueStores}</td>
                <td className="py-2.5 px-2.5 text-right tab-num">{r.consumers.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-2.5 text-right tab-num font-semibold">{r.unitsSold.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-2.5 text-right tab-num font-semibold" style={{ color: r.conversionPct != null && (matrix.overallConversionPct == null || r.conversionPct >= matrix.overallConversionPct) ? "var(--spark-ok-ink)" : "var(--spark-text)" }}>
                  {r.conversionPct != null ? `${r.conversionPct}%` : "—"}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">
                  {r.avgUnitsPerDemo != null ? r.avgUnitsPerDemo.toFixed(1) : "—"}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">
                  {r.osaRatePct != null ? `${r.osaRatePct}%` : "—"}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap">
                  {r.avgShelfPrice != null ? (
                    <>
                      <span>${r.avgShelfPrice.toFixed(2)}</span>
                      {r.priceVariancePct != null && Math.abs(r.priceVariancePct) >= 1 ? (
                        <span className="ml-1 text-[11px]" style={META}>
                          ({r.priceVariancePct > 0 ? "+" : ""}{r.priceVariancePct}%)
                        </span>
                      ) : null}
                    </>
                  ) : "—"}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num" style={{ color: r.posLiftPct != null && r.posLiftPct > 0 ? "var(--spark-ok-ink)" : "var(--spark-text-meta)" }}>
                  {r.posLiftPct != null ? `${r.posLiftPct > 0 ? "+" : ""}${r.posLiftPct}%` : "—"}
                </td>
                <td className="py-2.5 pl-2.5 text-right tab-num">
                  {r.costPerUnit != null ? `$${r.costPerUnit.toFixed(2)}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const RepeatVisitBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
}> = ({ tenantId, startDate, endDate }) => {
  useAppearance();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<RepeatQueryType>(
    TenantRepeatVisitCurveQuery,
    {
      tenantId,
      startDate,
      endDate,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );

  const curve = data.tenantRepeatVisitCurve;
  const ordinals = curve?.byVisitOrdinal ?? [];
  const cadences = curve?.byCadence ?? [];
  const oneVisitWinners = curve?.oneVisitWinners ?? [];

  if (!curve || ordinals.length === 0) {
    return (
      <p className="text-sm" style={META}>
        No repeat-visit history in this window yet.
      </p>
    );
  }

  const hasConversion = ordinals.some((b) => b.conversionPct != null);
  const chartValues = ordinals.map((b) =>
    hasConversion ? (b.conversionPct ?? 0) : (b.avgUnitsSold ?? 0),
  );
  const chartData = {
    labels: ordinals.map((b) => b.label),
    datasets: [
      barSeries({
        label: hasConversion ? "Conversion %" : "Avg units / demo",
        data: chartValues,
        emphasis: peakIndex(chartValues),
      }),
    ],
  };

  return (
    <div className="space-y-4">
      {(curve.sweetSpotCallout || oneVisitWinners.length > 0) ? (
        <div
          className="rounded-xl p-3.5 space-y-2.5"
          style={{
            background: "var(--spark-ok-bg)",
            border: "1px solid var(--spark-ok-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p
                className="text-xs font-semibold uppercase tracking-wider m-0"
                style={{ color: "var(--spark-ok-ink)" }}
              >
                Repeat-Demo Cadence Sweet Spot
              </p>
              <p
                className="text-xs sm:text-sm font-medium m-0 leading-snug"
                style={TEXT}
              >
                {curve.sweetSpotCallout ||
                  curve.recommendedCadence ||
                  `${oneVisitWinners.length} high-converting 1-visit doors ready for Visit #2.`}
              </p>
            </div>
            {oneVisitWinners.length > 0 ? (
              <Link
                to={buildRebookOneVisitWinnersUrl(oneVisitWinners)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold no-underline shrink-0 transition hover:opacity-90"
                style={{
                  background: "var(--spark-text)",
                  color: "var(--spark-surface)",
                  border: "1px solid var(--spark-text)",
                }}
              >
                <CalendarPlus size={13} />
                <span>
                  Rebook {oneVisitWinners.length} 1-Visit{" "}
                  {oneVisitWinners.length === 1 ? "Winner" : "Winners"}
                </span>
              </Link>
            ) : null}
          </div>

          {oneVisitWinners.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {oneVisitWinners.slice(0, 6).map((w) => (
                <span
                  key={w.storeKey}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium tab-num"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <span className="font-semibold">{w.storeName}</span>
                  {w.state ? <span style={META}>({w.state})</span> : null}
                  {w.conversionPct != null ? (
                    <span style={{ color: "var(--spark-ok-ink)" }}>
                      · {w.conversionPct}% conv
                    </span>
                  ) : (
                    <span style={{ color: "var(--spark-ok-ink)" }}>
                      · {w.unitsSold} units
                    </span>
                  )}
                </span>
              ))}
              {oneVisitWinners.length > 6 ? (
                <span
                  className="inline-flex items-center px-2 py-1 text-[11px] tab-num"
                  style={META}
                >
                  +{oneVisitWinners.length - 6} more doors
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {(curve.headline || curve.recommendedCadence) ? (
        <div className="flex flex-wrap gap-2">
          {curve.headline ? (
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-lg"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              {curve.headline}
            </span>
          ) : null}
          {curve.recommendedCadence ? (
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-lg"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                ...BORDER,
              }}
            >
              {curve.recommendedCadence}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBlock
          title={hasConversion ? "Conversion % by store visit ordinal" : "Avg units sold by store visit ordinal"}
          headline={
            <p className="text-xs m-0 tab-num" style={META}>
              {curve.repeatStoreCount} repeat stores across {curve.totalVisits} demos
            </p>
          }
          categoryHeader="Visit"
          valueHeader={hasConversion ? "Conversion %" : "Avg units"}
          tableRows={ordinals.map((b) => ({
            label: b.label,
            value: hasConversion ? (b.conversionPct ?? 0) : (b.avgUnitsSold ?? 0),
            secondary: `${b.visits} demos`,
          }))}
          secondaryHeader="Demos"
          height={210}
        >
          <Suspense fallback={null}>
            <LazyBarCanvas
              data={chartData}
              options={chartOptions<"bar">({
                format: hasConversion ? percentLabel : undefined,
              })}
              plugins={[allLabels]}
            />
          </Suspense>
        </ChartBlock>

        <div className="space-y-3">
          <div className="overflow-x-auto">
            <h4 className="label-mini m-0 mb-2">Performance by visit ordinal</h4>
            <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                  <th className="text-left py-2 pr-2 font-medium" style={META}>Visit</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Demos</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Avg units</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Conv %</th>
                  <th className="text-right py-2 pl-2 font-medium" style={META}>First-time %</th>
                </tr>
              </thead>
              <tbody>
                {ordinals.map((b, idx) => (
                  <tr
                    key={b.key}
                    style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                  >
                    <td className="py-2 pr-2 font-medium">{b.label}</td>
                    <td className="py-2 px-2 text-right tab-num">{b.visits}</td>
                    <td className="py-2 px-2 text-right tab-num">
                      {b.avgUnitsSold != null ? b.avgUnitsSold.toFixed(1) : "—"}
                    </td>
                    <td className="py-2 px-2 text-right tab-num font-semibold">
                      {b.conversionPct != null ? `${b.conversionPct}%` : "—"}
                    </td>
                    <td className="py-2 pl-2 text-right tab-num" style={META}>
                      {b.firstTimePct != null ? `${b.firstTimePct}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {cadences.length > 0 ? (
            <div className="overflow-x-auto pt-2" style={{ borderTop: "1px solid var(--spark-hairline)" }}>
              <h4 className="label-mini m-0 mb-2">Optimal rebook cadence (weeks since prior demo)</h4>
              <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                    <th className="text-left py-1.5 pr-2 font-medium" style={META}>Gap</th>
                    <th className="text-right py-1.5 px-2 font-medium" style={META}>Revisits</th>
                    <th className="text-right py-1.5 px-2 font-medium" style={META}>Avg units</th>
                    <th className="text-right py-1.5 pl-2 font-medium" style={META}>Conv %</th>
                  </tr>
                </thead>
                <tbody>
                  {cadences.map((b, idx) => (
                    <tr
                      key={b.key}
                      style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                    >
                      <td className="py-1.5 pr-2 font-medium">{b.label}</td>
                      <td className="py-1.5 px-2 text-right tab-num">{b.visits}</td>
                      <td className="py-1.5 px-2 text-right tab-num">
                        {b.avgUnitsSold != null ? b.avgUnitsSold.toFixed(1) : "—"}
                      </td>
                      <td className="py-1.5 pl-2 text-right tab-num font-semibold">
                        {b.conversionPct != null ? `${b.conversionPct}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export const CohortAndRepeatSection: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  extraChains?: string[];
  extraStates?: string[];
  onCrossFilterChain?: (chain: string) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  extraChains,
  extraStates,
  onCrossFilterChain,
}) => {
  const [tab, setTab] = useState<"cohort" | "repeat">("cohort");
  const [groupBy, setGroupBy] = useState<"retailer" | "market">("retailer");

  return (
    <section
      id="report-cohorts"
      aria-label="Cohort matrix and repeat-visit curve"
      className="spark-card p-5 sm:p-6 space-y-4 spark-print-keep"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="display font-bold text-base m-0" style={{ letterSpacing: "-0.02em" }}>
            Cohort comparison &amp; repeat-visit lift
          </h3>
          <p className="text-xs mt-0.5 m-0" style={META}>
            Compare retailer banners or markets side-by-side, and track how stores perform across Visit #1 → #4+.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="inline-flex rounded-lg p-0.5"
            style={{ background: "var(--spark-surface-2)", ...BORDER }}
          >
            <button
              type="button"
              onClick={() => setTab("cohort")}
              className="px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={
                tab === "cohort"
                  ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                  : { color: "var(--spark-text-secondary)" }
              }
            >
              <Layers size={12.5} aria-hidden="true" />
              <span>Cohort matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("repeat")}
              className="px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={
                tab === "repeat"
                  ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                  : { color: "var(--spark-text-secondary)" }
              }
            >
              <Repeat size={12.5} aria-hidden="true" />
              <span>Repeat-visit curve</span>
            </button>
          </div>

          {tab === "cohort" ? (
            <div
              className="inline-flex rounded-lg p-0.5"
              style={{ background: "var(--spark-surface-2)", ...BORDER }}
            >
              <button
                type="button"
                onClick={() => setGroupBy("retailer")}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                style={
                  groupBy === "retailer"
                    ? { background: "var(--spark-surface)", color: "var(--spark-text)", ...BORDER }
                    : { color: "var(--spark-text-meta)" }
                }
              >
                By banner
              </button>
              <button
                type="button"
                onClick={() => setGroupBy("market")}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                style={
                  groupBy === "market"
                    ? { background: "var(--spark-surface)", color: "var(--spark-text)", ...BORDER }
                    : { color: "var(--spark-text-meta)" }
                }
              >
                By market
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <ErrorBoundary
        key={`cohort-rep|${tenantId}|${startDate}|${endDate}|${tab}|${groupBy}`}
        fallback={<p className="text-sm" style={META}>Could not load cohort analytics.</p>}
      >
        <Suspense fallback={<p className="text-sm" style={META}>Computing cohort analytics…</p>}>
          {tab === "cohort" ? (
            <CohortMatrixBody
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              groupBy={groupBy}
              extraChains={extraChains}
              extraStates={extraStates}
              onCrossFilterChain={onCrossFilterChain}
            />
          ) : (
            <RepeatVisitBody
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </section>
  );
};

export const SalesConversionVelocityPanel: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  mode: "sold" | "conversion";
}> = ({ tenantId, startDate, endDate, mode }) => {
  useAppearance();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<CohortQueryType>(
    TenantCohortMatrixQuery,
    {
      tenantId,
      startDate,
      endDate,
      groupBy: "retailer",
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );

  const rows = useMemo(() => {
    const raw = [...(data.tenantCohortMatrix?.rows ?? [])];
    if (mode === "conversion") {
      return raw
        .filter((r) => r.conversionPct != null)
        .sort((a, b) => (b.conversionPct ?? 0) - (a.conversionPct ?? 0))
        .slice(0, 12);
    }
    return raw
      .filter((r) => r.unitsSold > 0)
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 12);
  }, [data.tenantCohortMatrix?.rows, mode]);

  const values = useMemo(
    () =>
      rows.map((r) =>
        mode === "conversion" ? (r.conversionPct ?? 0) : r.unitsSold,
      ),
    [rows, mode],
  );
  const avgBenchmarkPlugin = useMemo<Plugin<"bar"> | null>(() => {
    if (values.length < 3) return null;
    const avg = values.reduce((s, n) => s + n, 0) / values.length;
    if (avg <= 0) return null;
    return {
      id: "sparkVelocityAvgLine",
      afterDatasetsDraw(chart) {
        const yScale = chart.scales.y;
        const { ctx, chartArea } = chart;
        if (!yScale || !chartArea) return;
        const y = yScale.getPixelForValue(avg);
        if (y < chartArea.top + 8 || y > chartArea.bottom - 8) return;
        ctx.save();
        ctx.strokeStyle = chartQuiet();
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(chartArea.left, y);
        ctx.lineTo(chartArea.right, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = "600 10.5px 'JetBrains Mono', ui-monospace, monospace";
        ctx.fillStyle = chartQuiet();
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(
          mode === "conversion" ? `Avg ${avg.toFixed(1)}%` : `Avg ${Math.round(avg)}`,
          chartArea.right - 4,
          y - 3,
        );
        ctx.restore();
      },
    };
  }, [values, mode]);

  if (rows.length === 0) {
    return (
      <p className="text-sm py-4" style={META}>
        {mode === "conversion"
          ? "No conversion data available for retailer banners in this window yet."
          : "No unit sales recorded in this window yet."}
      </p>
    );
  }

  const chartData = {
    labels: rows.map((r) => r.label),
    datasets: [
      barSeries({
        label: mode === "conversion" ? "Conversion %" : "Units sold",
        data: values,
        emphasis: peakIndex(values),
      }),
    ],
  };

  return (
    <div className="space-y-4">
      <ChartBlock
        title={
          mode === "conversion"
            ? "Conversion % by retailer banner"
            : "Units sold by retailer banner"
        }
        headline={
          <p className="text-xs m-0 tab-num" style={META}>
            {mode === "conversion"
              ? `${rows.length} banners ranked by retail conversion rate`
              : `${data.tenantCohortMatrix?.totalUnitsSold?.toLocaleString("en-US") ?? 0} total units sold across ${rows.length} top banners`}
          </p>
        }
        categoryHeader="Retailer banner"
        valueHeader={mode === "conversion" ? "Conversion %" : "Units sold"}
        secondaryHeader="Demos"
        tableRows={rows.map((r) => ({
          label: r.label,
          value: mode === "conversion" ? (r.conversionPct ?? 0) : r.unitsSold,
          secondary: `${r.visits} demos`,
        }))}
        height={256}
      >
        <Suspense fallback={null}>
          <LazyBarCanvas
            data={chartData}
            options={chartOptions<"bar">({
              format: mode === "conversion" ? percentLabel : undefined,
            })}
            plugins={avgBenchmarkPlugin ? [allLabels, avgBenchmarkPlugin] : [allLabels]}
          />
        </Suspense>
      </ChartBlock>
      <div className="flex justify-end">
        <a
          href="#report-cohorts"
          className="text-xs font-medium no-underline hover:underline"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          View full Cohort Matrix &amp; Repeat-Visit Curve ↓
        </a>
      </div>
    </div>
  );
};

export default CohortAndRepeatSection;
