import { useEffect, useMemo, useState } from "react";
import { fetchQuery } from "react-relay";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import "@/lib/sparkChartRegister";
import { Bar, Line } from "react-chartjs-2";
import ChartBlock from "@/components/charts/ChartBlock";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import {
  computeMonthlyConversionSeries,
  type FusedKpiTabItem,
} from "@/components/charts/fusedKpiTabs";
import {
  MAX_SERIES,
  barSeries,
  chartOptions,
  hoverCrosshairPlugin,
  lineSeries,
  peakIndex,
  percentLabel,
  seriesColor,
  valueLabels,
} from "@/lib/sparkChart";
import { sparseMonthFlags, splitMonthlyTrend } from "@/lib/chartRows";
import { TenantKpisQuery } from "@/api/queries/TenantKpisQuery";
import type { TenantKpisQuery as TenantKpisQueryType } from "@api/queries/__generated__/TenantKpisQuery.graphql";
import { TenantKpiStatusQuery } from "@/api/queries/TenantKpiStatusQuery";
import type { TenantKpiStatusQuery as TenantKpiStatusQueryType } from "@api/queries/__generated__/TenantKpiStatusQuery.graphql";
import { KpiExplainTrigger } from "@/components/ai/KpiExplanation";
import {
  NOT_TRACKED_TEXT,
  isNotTracked,
  pendingHint,
  samplingTileMetric,
  type KpiMetric,
  type KpiStatus,
} from "@/lib/kpiExplain";
import { collapseSamplingKpis } from "@/lib/collapseSamplingKpis";
import { CountReel } from "@/motion/CountReel";
import SparkInfoTip from "@/shared/SparkInfoTip";
import { inkRgba } from "@/theme/chartInk";
import { useAppearance } from "@/theme/appearance";

/**
 * Phase 1 KPI panel for the dashboards.
 *
 * Loads `tenantKpis` for ONE client (tenant) and renders two things, dark-theme
 * styled to match the workspace:
 *   1. headline KPI stat tiles — consumers reached, samples distributed,
 *      products sold, total engagements, first-time / brand-aware / willing-to-
 *      purchase consumers, and
 *   2. the 12-month trend from `monthlyTrend` as two charts on one month
 *      axis: the measures the server names in `trendSeries`, and recaps.
 *      They are different scales, so they are never drawn on two y-axes.
 *
 * Mounted on both dashboards (admin DashboardEvent and the client
 * SparkClientDashboard) scoped to the active tenant via `useAuthStore()
 * .tenantId`, the same id every per-tenant surface uses. The caller renders
 * nothing when no tenant is in scope; this component itself is wrapped in a
 * <Suspense> by the dashboard (same as the other lazy-loaded dashboard cards),
 * so it loads the data the app's usual way rather than firing on a click.
 *
 * Empty state: when the tenant has no activity yet (all headline totals zero)
 * we show a quiet "No activity yet" card instead of a wall of zeros and an
 * empty chart.
 */

type MonthRow = {
  month: string;
  recaps: number;
  engagements: number;
  samples: number;
  consumersSampled: number;
  unitsSold: number;
};

type TrendSeries = { key: string; label: string };

const DEFAULT_SERIES: readonly TrendSeries[] = [
  { key: "engagements", label: "Engagements" },
  { key: "samples", label: "Samples" },
];

const seriesValue = (row: MonthRow, key: string): number =>
  Number((row as Record<string, unknown>)[key]) || 0;

const fmt = (n: number) => n.toLocaleString();

const lastValue = valueLabels("last");
const lastPctValue = valueLabels("last", percentLabel);

const NOTE_STYLE = { color: "var(--spark-text-meta)" } as const;

/* ───────────────────────── trend charts ───────────────────────── */

export const MonthlyTrendSection: React.FC<{
  data: readonly MonthRow[];
  series: readonly TrendSeries[];
  note?: string | null;
  defaultTableMode?: boolean;
  /** Optional KPI tab key to focus a single metric series below the fused KPI header band. */
  activeSeriesKey?: string | null;
}> = ({ data, series, note, defaultTableMode = false, activeSeriesKey = null }) => {
  useAppearance();
  const { labels, measures, recaps } = useMemo(
    () => splitMonthlyTrend(data, series.slice(0, MAX_SERIES)),
    [data, series],
  );
  const sparseCount = useMemo(
    () => sparseMonthFlags(data, series).filter(Boolean).length,
    [data, series],
  );
  const several = measures.length > 1;
  const primaryMeasure = measures[0];
  const secondaryMeasure = measures[1];

  const conversionTrend = useMemo(
    () => computeMonthlyConversionSeries(data),
    [data],
  );

  const focusedSingle = useMemo(() => {
    if (!activeSeriesKey || activeSeriesKey === "all") return null;
    if (activeSeriesKey === "conversion") {
      return {
        kind: "percent" as const,
        title: "Conversion % by month",
        measureLabel: "Conversion %",
        values: conversionTrend.values,
        hasData: conversionTrend.hasData,
      };
    }
    if (activeSeriesKey === "recaps") {
      return {
        kind: "count" as const,
        title: "Events with recaps by month",
        measureLabel: "Recaps",
        values: recaps as Array<number | null>,
        hasData: recaps.some((v) => v > 0),
      };
    }
    const matchedIdx = series
      .slice(0, MAX_SERIES)
      .findIndex((s) => s.key === activeSeriesKey);
    const matched = matchedIdx >= 0 ? measures[matchedIdx] : null;
    if (matched) {
      return {
        kind: "count" as const,
        title: `${matched.label} by month`,
        measureLabel: matched.label,
        values: matched.data as Array<number | null>,
        hasData: matched.data.some((v) => v > 0),
      };
    }
    if (
      activeSeriesKey === "consumersSampled" ||
      activeSeriesKey === "unitsSold" ||
      activeSeriesKey === "engagements" ||
      activeSeriesKey === "samples"
    ) {
      const labelMap: Record<string, string> = {
        consumersSampled: "Consumers sampled",
        unitsSold: "Units sold",
        engagements: "Engagements",
        samples: "Samples",
      };
      const vals = data.map((row) => seriesValue(row, activeSeriesKey));
      return {
        kind: "count" as const,
        title: `${labelMap[activeSeriesKey]} by month`,
        measureLabel: labelMap[activeSeriesKey],
        values: vals as Array<number | null>,
        hasData: vals.some((v) => v > 0),
      };
    }
    return null;
  }, [activeSeriesKey, conversionTrend, data, measures, recaps, series]);

  const primaryTableRows = useMemo(
    () =>
      labels.map((month, idx) => ({
        label: month,
        value: primaryMeasure?.data[idx] ?? 0,
        secondary: secondaryMeasure
          ? (secondaryMeasure.data[idx] ?? 0)
          : (recaps[idx] ?? 0),
      })),
    [labels, primaryMeasure, secondaryMeasure, recaps],
  );

  const recapsTableRows = useMemo(
    () =>
      labels.map((month, idx) => ({
        label: month,
        value: recaps[idx] ?? 0,
        secondary: primaryMeasure ? (primaryMeasure.data[idx] ?? 0) : undefined,
      })),
    [labels, recaps, primaryMeasure],
  );

  const summary = useMemo(() => {
    const vals =
      focusedSingle && focusedSingle.kind === "count"
        ? focusedSingle.values.map((v) => v ?? 0)
        : primaryMeasure
          ? primaryMeasure.data
          : recaps;
    const total = vals.reduce((sum, v) => sum + v, 0);
    const months = vals.length;
    const avg = months > 0 ? Math.round(total / months) : 0;
    const bestIdx = peakIndex(vals);
    const peakLabel = bestIdx >= 0 ? labels[bestIdx] : null;
    const peakVal = bestIdx >= 0 ? vals[bestIdx] : 0;
    const measureName =
      focusedSingle && focusedSingle.kind === "count"
        ? focusedSingle.measureLabel
        : primaryMeasure
          ? primaryMeasure.label
          : "Recaps";
    return { total, months, avg, peakLabel, peakVal, measureName };
  }, [focusedSingle, labels, primaryMeasure, recaps]);

  if (focusedSingle) {
    const tableRows = labels.map((month, idx) => ({
      label: month,
      value:
        focusedSingle.values[idx] == null
          ? "—"
          : focusedSingle.kind === "percent"
            ? `${focusedSingle.values[idx]}%`
            : (focusedSingle.values[idx] as number),
      secondary: recaps[idx] ?? 0,
    }));
    return (
      <div className="flex flex-col gap-4">
        {focusedSingle.hasData ? (
          <ChartBlock
            title={focusedSingle.title}
            height={230}
            categoryHeader="Month"
            valueHeader={focusedSingle.measureLabel}
            secondaryHeader="Recaps"
            tableRows={tableRows}
            defaultMode={defaultTableMode ? "table" : "chart"}
          >
            <Line
              data={{
                labels,
                datasets: [
                  lineSeries({
                    label: focusedSingle.measureLabel,
                    data: focusedSingle.values,
                    area: true,
                  }),
                ],
              }}
              options={
                focusedSingle.kind === "percent"
                  ? chartOptions<"line">({ format: percentLabel })
                  : chartOptions<"line">()
              }
              plugins={[
                focusedSingle.kind === "percent" ? lastPctValue : lastValue,
                hoverCrosshairPlugin,
              ]}
            />
          </ChartBlock>
        ) : (
          <div className="spark-chart-empty min-h-[180px]">
            No monthly {focusedSingle.measureLabel.toLowerCase()} data yet.
          </div>
        )}
        {sparseCount > 0 && (
          <p className="text-xs" style={NOTE_STYLE}>
            {sparseCount} light month{sparseCount === 1 ? "" : "s"}: low volume
            against the peak, so percentage swings there can mislead.
          </p>
        )}
        {note && (
          <p className="text-xs" style={NOTE_STYLE}>
            {note}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {summary.months > 0 ? (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2 px-3 rounded-lg text-xs tab-num"
          style={{
            background: "rgba(var(--spark-ink-rgb), 0.025)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <span>
            <span style={NOTE_STYLE}>{summary.months}-mo total: </span>
            <strong className="font-semibold" style={{ color: "var(--spark-text)" }}>
              {fmt(summary.total)}
            </strong>{" "}
            <span style={NOTE_STYLE}>{summary.measureName.toLowerCase()}</span>
          </span>
          <span aria-hidden style={NOTE_STYLE}>
            ·
          </span>
          <span>
            <span style={NOTE_STYLE}>Peak month: </span>
            <strong className="font-semibold" style={{ color: "var(--spark-text)" }}>
              {summary.peakLabel && summary.peakVal > 0
                ? `${summary.peakLabel} (${fmt(summary.peakVal)})`
                : "—"}
            </strong>
          </span>
          <span aria-hidden style={NOTE_STYLE}>
            ·
          </span>
          <span>
            <span style={NOTE_STYLE}>Monthly avg: </span>
            <strong className="font-semibold" style={{ color: "var(--spark-text)" }}>
              {fmt(summary.avg)}
            </strong>
          </span>
        </div>
      ) : null}
      <ChartBlock
        title={`${measures.map((m) => m.label).join(" and ")} by month`}
        height={220}
        categoryHeader="Month"
        valueHeader={primaryMeasure?.label ?? "Total"}
        secondaryHeader={secondaryMeasure?.label ?? "Recaps"}
        tableRows={primaryTableRows}
        defaultMode={defaultTableMode ? "table" : "chart"}
      >
        <Bar
          data={{
            labels,
            datasets: measures.map((m, i) =>
              barSeries({
                label: m.label,
                data: m.data,
                // Colour only tells several measures apart; one is ink.
                color: several ? seriesColor(i) : undefined,
              }),
            ),
          }}
          options={chartOptions<"bar">({ legend: several })}
        />
      </ChartBlock>
      <ChartBlock
        title="Recaps by month"
        height={130}
        categoryHeader="Month"
        valueHeader="Recaps"
        secondaryHeader={primaryMeasure?.label}
        tableRows={recapsTableRows}
        defaultMode={defaultTableMode ? "table" : "chart"}
      >
        <Line
          data={{
            labels,
            datasets: [lineSeries({ label: "Recaps", data: recaps, area: true })],
          }}
          options={chartOptions<"line">()}
          plugins={[lastValue, hoverCrosshairPlugin]}
        />
      </ChartBlock>
      {sparseCount > 0 && (
        <p className="text-xs" style={NOTE_STYLE}>
          {sparseCount} light month{sparseCount === 1 ? "" : "s"}: low volume
          against the peak, so percentage swings there can mislead.
        </p>
      )}
      {note && (
        <p className="text-xs" style={NOTE_STYLE}>
          {note}
        </p>
      )}
    </div>
  );
};

/* ───────────────────────── primary + quiet supporting stats ───────────────────────── */

type KpiTile = {
  key: string;
  label: string;
  value: string;
  count?: number;
  sub?: string;
  primary?: boolean;
  /** Server metric this tile shows; set when the tile can explain itself. */
  metric?: KpiMetric;
  /** Which monthlyTrend series key clicking this tab plots below. */
  seriesKey?: string;
  sparklinePoints?: readonly number[];
};

type TileState = {
  /** No form has a field for this number: say so instead of a bare 0. */
  untracked?: boolean;
  /** "+3 pending approval" when recaps waiting would add to it. */
  pending?: string | null;
};

/**
 * Untracked metrics + pending-approval counts for the tiles. Its own request,
 * fired after the tiles paint (not a suspense read), so the dashboard never
 * waits on it; until it answers the tiles read exactly as before.
 */
function useKpiStatus(tenantId: string, year: number | null): KpiStatus | null {
  const environment = useRelayEnvironment();
  const [status, setStatus] = useState<KpiStatus | null>(null);
  useEffect(() => {
    let live = true;
    setStatus(null);
    const sub = fetchQuery<TenantKpiStatusQueryType>(
      environment,
      TenantKpiStatusQuery,
      { tenantId, year },
    ).subscribe({
      next: (data) => {
        if (live && data?.tenantKpiStatus) setStatus(data.tenantKpiStatus);
      },
      error: () => {
        /* Optional detail: the tiles stand on their own without it. */
      },
    });
    return () => {
      live = false;
      sub.unsubscribe();
    };
  }, [environment, tenantId, year]);
  return status;
}

/* ───────────────────────── year dropdown ───────────────────────── */

// "All time" is modelled as null (trailing-12-month / all-time view on the
// backend); a real year selects that calendar year's totals + Jan→current-month
// (current year) or Jan→Dec (past year).
type YearChoice = number | null;

const YEAR_ALL = "all" as const;

const useYearOptions = () =>
  useMemo(() => {
    const now = new Date().getFullYear();
    return [
      { value: String(now), label: "This year", year: now as YearChoice },
      {
        value: String(now - 1),
        label: "Last year",
        year: (now - 1) as YearChoice,
      },
      { value: YEAR_ALL, label: "All time", year: null as YearChoice },
    ];
  }, []);

/* ───────────────────────── panel ───────────────────────── */

const TenantKpiCharts: React.FC<{
  tenantId: string;
  /** Honest label when a page-level range does not drive this year API. */
  scopeNote?: string;
  /** Skip outer spark-card when nested in a connected bento. */
  chromeless?: boolean;
  /** Lock calendar year from a parent page so no second range dropdown competes. */
  lockedYear?: number | null;
  /** Hide the internal year `<select>` when controlled by a parent page. */
  hideYearSelect?: boolean;
}> = ({
  tenantId,
  scopeNote,
  chromeless = false,
  lockedYear,
  hideYearSelect = false,
}) => {
  const yearOptions = useYearOptions();
  // Default = This year (current calendar year). The selected value drives the
  // query variable below, so changing it refetches via useLazyLoadQuery.
  const [yearValue, setYearValue] = useState<string>(yearOptions[0].value);
  const selectedYear: YearChoice =
    lockedYear !== undefined
      ? lockedYear
      : (yearOptions.find((o) => o.value === yearValue)?.year ?? null);

  const data = useLazyLoadQuery<TenantKpisQueryType>(
    TenantKpisQuery,
    { tenantId, year: selectedYear },
    { fetchPolicy: "store-or-network" },
  );

  const kpis = data?.tenantKpis;
  const status = useKpiStatus(tenantId, selectedYear);
  const [activeTabKey, setActiveTabKey] = useState<string | null>(null);
  const tileState = (t: KpiTile): TileState => ({
    untracked: isNotTracked(t.metric, t.count ?? -1, status),
    pending: pendingHint(t.metric, status),
  });

  const trend = useMemo(() => kpis?.monthlyTrend ?? [], [kpis?.monthlyTrend]);
  const series: readonly TrendSeries[] = useMemo(
    () => (kpis?.trendSeries?.length ? kpis.trendSeries : DEFAULT_SERIES),
    [kpis?.trendSeries],
  );

  const { tabs, audienceTiles } = useMemo((): {
    tabs: KpiTile[];
    audienceTiles: KpiTile[];
  } => {
    if (!kpis) return { tabs: [], audienceTiles: [] };
    const program = kpis.program;
    const sparkFor = (key: string) => trend.map((m) => seriesValue(m, key));
    const recapsSpark = trend.map((m) => m.recaps);
    const convSpark = computeMonthlyConversionSeries(trend).values.map(
      (v) => v ?? 0,
    );

    if (program) {
      const audience = [
        {
          key: "first_time",
          label: "First-time consumers",
          value: program.firstTimeConsumers,
          metric: "first_time_consumers" as KpiMetric,
        },
        {
          key: "brand_aware",
          label: "Brand-aware",
          value: program.brandAwareConsumers,
          metric: "brand_aware_consumers" as KpiMetric,
        },
        {
          key: "willing",
          label: "Willing to purchase",
          value: program.willingToPurchase,
          metric: "willing_to_purchase" as KpiMetric,
        },
      ]
        .filter((t) => t.value > 0)
        .map((t) => ({ ...t, value: fmt(t.value), count: t.value }));
      const avgPerDemo =
        program.demos > 0
          ? Math.round(program.consumersSampled / program.demos)
          : null;
      const formula =
        program.dryDemos > 0
          ? "Units sold ÷ sampled · incl. dry demos"
          : "Units sold ÷ consumers sampled";
      const tabs: KpiTile[] = [
        {
          key: "consumersSampled",
          label: "Consumers sampled",
          value: fmt(program.consumersSampled),
          count: program.consumersSampled,
          metric: "consumers_reached",
          seriesKey: "consumersSampled",
          sparklinePoints: sparkFor("consumersSampled"),
          sub:
            program.dryDemos > 0
              ? `${fmt(program.demos)} demos · incl. ${fmt(program.dryDemos)} dry`
              : `${fmt(program.demos)} demos`,
        },
        {
          key: "unitsSold",
          label: "Units sold",
          value: fmt(program.unitsSold),
          count: program.unitsSold,
          metric: "products_sold",
          seriesKey: "unitsSold",
          sparklinePoints: sparkFor("unitsSold"),
          sub: `${fmt(program.cansSold)} cans · ${fmt(program.packsSold)} packs`,
        },
        {
          key: "conversion",
          label: "Conversion %",
          value:
            program.conversionPct == null ? "—" : `${program.conversionPct}%`,
          seriesKey: "conversion",
          sparklinePoints: convSpark,
          sub: formula,
          primary: true,
        },
        {
          key: "recaps",
          label: "Events run",
          value: fmt(program.demos),
          count: program.demos,
          seriesKey: "recaps",
          sparklinePoints: recapsSpark,
          sub: `${fmt(program.recaps)} recaps approved`,
        },
        {
          key: "avg",
          label: "Avg / event",
          value: avgPerDemo != null ? fmt(avgPerDemo) : "—",
          count: avgPerDemo ?? undefined,
          seriesKey: "consumersSampled",
          sub: "consumers per demo",
        },
      ];
      return { tabs, audienceTiles: audience };
    }

    const sampling = collapseSamplingKpis({
      consumersReached: kpis.consumersReached,
      samplesDistributed: kpis.samplesDistributed,
      totalEngagements: kpis.totalEngagements,
    }).map((t) => {
      const sKey =
        t.key === "samplesDistributed"
          ? "samples"
          : t.key === "totalEngagements"
            ? "engagements"
            : "consumersSampled";
      return {
        key: sKey,
        label: t.label,
        value: fmt(t.value),
        count: t.value,
        ...(t.note ? { sub: t.note } : {}),
        metric: samplingTileMetric(t.key, kpis),
        seriesKey: sKey,
        sparklinePoints: sparkFor(sKey),
      };
    });
    const avgPerEvent =
      kpis.events > 0
        ? Math.round(
            (kpis.consumersReached || kpis.samplesDistributed || kpis.totalEngagements) /
              kpis.events,
          )
        : null;
    const tabs: KpiTile[] = [
      ...sampling,
      {
        key: "unitsSold",
        label: "Products sold",
        value: fmt(kpis.productsSold),
        count: kpis.productsSold,
        primary: true,
        metric: "products_sold",
        seriesKey: "unitsSold",
        sparklinePoints: sparkFor("unitsSold"),
      },
      {
        key: "recaps",
        label: "Events run",
        value: fmt(kpis.events),
        count: kpis.events,
        seriesKey: "recaps",
        sparklinePoints: recapsSpark,
        sub: `${fmt(kpis.recaps)} recaps`,
      },
      ...(avgPerEvent != null && sampling.length <= 2
        ? [
            {
              key: "avg",
              label: "Avg / event",
              value: fmt(avgPerEvent),
              count: avgPerEvent,
              seriesKey: series[0]?.key ?? "engagements",
              sub: "per event with recap",
            },
          ]
        : []),
    ];
    const optional: KpiTile[] = [
      {
        key: "first_time",
        label: "First-time consumers",
        value: kpis.firstTimeConsumers,
        metric: "first_time_consumers" as KpiMetric,
      },
      {
        key: "brand_aware",
        label: "Brand-aware",
        value: kpis.brandAwareConsumers,
        metric: "brand_aware_consumers" as KpiMetric,
      },
      {
        key: "willing",
        label: "Willing to purchase",
        value: kpis.willingToPurchase,
        metric: "willing_to_purchase" as KpiMetric,
      },
    ]
      .filter((t) => t.value > 0)
      .map((t) => ({
        key: t.key,
        label: t.label,
        value: fmt(t.value),
        count: t.value,
        metric: t.metric,
      }));
    return { tabs, audienceTiles: optional };
  }, [kpis, trend, series]);

  if (!kpis) return null;

  // All-zero / empty: a brand-new tenant with nothing logged yet. Show a quiet
  // empty state rather than a grid of zeros and a blank chart.
  const hasActivity =
    kpis.events > 0 ||
    kpis.recaps > 0 ||
    kpis.consumersReached > 0 ||
    kpis.samplesDistributed > 0 ||
    kpis.productsSold > 0 ||
    kpis.totalEngagements > 0;

  const hasTrend = trend.some(
    (m) => m.recaps > 0 || series.some((s) => seriesValue(m, s.key) > 0),
  );

  const resolvedActiveKey =
    activeTabKey && tabs.some((t) => t.key === activeTabKey)
      ? activeTabKey
      : (tabs[0]?.key ?? null);
  const activeTile = tabs.find((t) => t.key === resolvedActiveKey) ?? null;

  const fusedItems: FusedKpiTabItem[] = tabs.map((t) => {
    const state = tileState(t);
    return {
      key: t.key,
      label: t.label,
      figure: state.untracked ? (
        NOT_TRACKED_TEXT
      ) : typeof t.count === "number" ? (
        <CountReel value={t.count} />
      ) : (
        t.value
      ),
      untracked: state.untracked,
      note: [t.sub, state.pending].filter(Boolean).join(" · ") || undefined,
      sparklinePoints: t.sparklinePoints,
      title: `Switch monthly trend to ${t.label}`,
    };
  });

  return (
    <div
      className={chromeless ? undefined : "spark-card overflow-hidden"}
    >
      <div
        className={`flex items-center justify-between flex-wrap gap-2 ${
          chromeless ? "mb-4" : "px-5 pt-5 pb-3.5 lg:px-6 lg:pt-6"
        }`}
        style={
          chromeless
            ? undefined
            : { borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }
        }
      >
        <div className="flex items-center gap-1.5">
          <h2 className="display text-lg lg:text-xl font-bold">
            Program KPIs
          </h2>
          {scopeNote ? (
            <SparkInfoTip note={scopeNote} label="Program KPI scope" />
          ) : null}
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {!scopeNote ? (
            <p
              className="display text-[12px]"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {kpis.events > 0
                ? `${fmt(kpis.events)} with recaps · ${fmt(kpis.recaps)} recaps`
                : selectedYear === null
                  ? "All time"
                  : `${selectedYear}`}
            </p>
          ) : null}
          {!hideYearSelect ? (
            <select
              aria-label="KPI time range"
              value={yearValue}
              onChange={(e) => setYearValue(e.target.value)}
              className="display text-[12px] rounded-[8px] px-2.5 py-1.5 cursor-pointer"
              style={{
                background: inkRgba(0.04),
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              {yearOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {!hasActivity ? (
        <p
          className="text-sm py-10 text-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No activity yet. KPIs show up here as events and recaps come in.
        </p>
      ) : (
        <>
          <FusedKpiHeaderBand
            items={fusedItems}
            activeKey={resolvedActiveKey}
            onSelect={(key) => setActiveTabKey(key)}
            ariaLabel="Program KPI metric tabs"
          />

          <div className={chromeless ? "pt-5" : "p-5 lg:p-6"}>
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <div className="flex items-center gap-3 flex-wrap">
                <p
                  className="display text-[13px] font-medium m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Monthly trend
                  {activeTile ? ` · ${activeTile.label}` : ""}
                </p>
                {activeTile?.metric ? (
                  <KpiExplainTrigger
                    tenantId={tenantId}
                    metric={activeTile.metric}
                    year={selectedYear}
                    label={activeTile.label}
                  >
                    <span
                      className="text-xs underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      How this is calculated
                    </span>
                  </KpiExplainTrigger>
                ) : null}
              </div>
              {activeTabKey ? (
                <button
                  type="button"
                  onClick={() => setActiveTabKey(null)}
                  className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Show all series
                </button>
              ) : null}
            </div>
            {hasTrend ? (
              <MonthlyTrendSection
                data={trend}
                series={series}
                note={kpis.trendNote}
                activeSeriesKey={activeTabKey ? activeTile?.seriesKey ?? null : null}
              />
            ) : (
              <div className="spark-chart-empty min-h-[180px]">
                No monthly trend data yet.
              </div>
            )}

            {audienceTiles.length > 0 ? (
              <div
                className="mt-5 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4"
                style={{
                  borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                {audienceTiles.map((t) => {
                  const st = tileState(t);
                  return (
                    <KpiExplainTrigger
                      key={t.key}
                      tenantId={tenantId}
                      metric={t.metric}
                      year={selectedYear}
                      label={t.label}
                    >
                      <div className="min-w-0">
                        <p
                          className="text-xs font-medium m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {t.label}
                        </p>
                        <p
                          className="display tab-num text-lg font-semibold m-0 mt-1"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {st.untracked ? NOT_TRACKED_TEXT : t.value}
                        </p>
                      </div>
                    </KpiExplainTrigger>
                  );
                })}
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
};

export default TenantKpiCharts;
