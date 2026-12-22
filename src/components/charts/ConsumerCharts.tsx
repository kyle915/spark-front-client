import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import ChartBlock from "@/components/charts/ChartBlock";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
import { ChartHeadlineMetric } from "@/components/charts/ChartHeadlineMetric";
import {
  ChartHoverCard,
  type ChartHoverCardOverlay,
} from "@/components/charts/ChartHoverCard";
import { RankedBarList, RankedBarModeToggle } from "@/components/charts/RankedBarList";
import type { RankedBarCardRow } from "@/shared/copyBrandedCard";
import type { RankedDisplayMode } from "@/components/charts/rankedBarListMath";
import { computeWeeklyScrubReadout } from "@/components/charts/weeklyScrubMath";
import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";
import AskAboutChart from "@/components/explain/AskAboutChart";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { extractCleanSkuFocusName } from "@/components/pages/reports/cohortAndRepeatHelpers";
import { useConsumerBreakdown, type ConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { ConsumersPerEventQuery } from "@/api/queries/ConsumersPerEventQuery";
import type { ConsumersPerEventQuery as ConsumersPerEventQueryType } from "@api/queries/__generated__/ConsumersPerEventQuery.graphql";
import { StoreLinksQuery } from "@/api/queries/StoreLinksQuery";
import type { StoreLinksQuery as StoreLinksQueryType } from "@api/queries/__generated__/StoreLinksQuery.graphql";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import { linksForLabels } from "@/lib/storeProfile";
import { recentDecline } from "@/components/charts/recentDecline";
import {
  barTitle,
  findProvisionalWeekIndex,
  perEvent,
  perEventSentence,
  productSplit,
  rankedSplit,
  weeksWindowWithCurrent,
  type RankedSplit,
} from "@/lib/consumerBreakdown";
import {
  alignPriorWeeklyValues,
  alignWeeklyOverlayValues,
  computePriorDateWindow,
  metricAxisTitle,
  transformSplitRowsByMetric,
  transformWeeklyByMetric,
  type ReportChartMetric,
  type WeeklyOverlayMetric,
  type WeeklySalesSeriesPoint,
} from "@/components/pages/reports/programReportHelpers";
import type { ChartKind } from "@/lib/dashboardExplain";
import type { Chart as ChartJS, ChartDataset, ChartOptions, Plugin, TooltipItem } from "chart.js";
import {
  buildHoverComparisonCardData,
  chartInk,
  chartOptions,
  chartQuiet,
  chartSurface,
  compactNumber,
  colorWithAlpha,
  hoverCrosshairPlugin,
  lineSeries,
  seriesColor,
  valueLabels,
} from "@/lib/sparkChart";
import { computeTypicalWeeksScale } from "@/lib/typicalWeeksScale";
import { formatPriorLegendLabel } from "./programPerformanceHelpers";
import { coverageLabel, weekCoverage } from "./weekCoverage";
import { ChartNoteList } from "./ChartNoteList";
import { noteLabel, notesInWeek, useChartNotes } from "./chartNotes";
import { holidayLabel, holidaysInWeek } from "./usHolidays";
import type { ChartTool } from "./ChartToolsMenu";
import { useAppearance } from "@/theme/appearance";
import { CanEdit } from "@/shared/ViewOnly";

const lastValue = valueLabels("last");
const nonZeroValues = valueLabels("nonzero");
const lastNonZeroValue = valueLabels("last", (v) => (v === 0 ? "" : compactNumber(v)));
const NO_RECAPS_YET = "No approved recaps yet";

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

const count = (n: number) => n.toLocaleString("en-US");

function addDaysToYmd(ymd: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  if (Number.isNaN(dt.getTime())) return ymd;
  const yr = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, "0");
  const dy = String(dt.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}

function formatFriendlyWeekSpan(weekStart: string, weekEnd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || !/^\d{4}-\d{2}-\d{2}$/.test(weekEnd)) {
    return weekStart;
  }
  const [sy, sm, sd] = weekStart.split("-").map(Number);
  const [ey, em, ed] = weekEnd.split("-").map(Number);
  const s = new Date(sy, sm - 1, sd);
  const e = new Date(ey, em - 1, ed);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return weekStart;
  const sLabel = s.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const eLabel =
    sy === ey && sm === em
      ? `${ed}, ${ey}`
      : e.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${sLabel} – ${eLabel}`;
}

function formatOverlayMetricValue(
  value: number | null | undefined,
  overlayMetric: WeeklyOverlayMetric,
  isPercent: boolean,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (isPercent || overlayMetric === "conversion") {
    return `${value.toFixed(1)}%`;
  }
  if (overlayMetric === "avg") {
    return Number.isInteger(value) ? count(value) : value.toFixed(1);
  }
  return count(Math.round(value));
}

function formatOverlayWowDelta(
  current: number | null | undefined,
  prior: number | null | undefined,
  isPercent: boolean,
): string | null {
  if (
    current == null ||
    !Number.isFinite(current) ||
    prior == null ||
    !Number.isFinite(prior)
  ) {
    return null;
  }
  if (isPercent) {
    const diffPp = Math.round((current - prior) * 10) / 10;
    if (Math.abs(diffPp) < 0.2) return "0pp WoW";
    return `${diffPp > 0 ? "+" : ""}${diffPp.toFixed(1)}pp WoW`;
  }
  if (prior <= 0) {
    return current > 0 ? "New" : null;
  }
  const pct = ((current - prior) / prior) * 100;
  const rounded = Math.round(pct * 10) / 10;
  if (Math.abs(rounded) < 0.5) return "0% WoW";
  const pctText =
    Math.abs(rounded) >= 10 ? String(Math.round(rounded)) : rounded.toFixed(1);
  return `${rounded > 0 ? "+" : ""}${pctText}% WoW`;
}

/** One short sentence where a chart has nothing to draw, under its title. */
const Nothing: React.FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <figure className="m-0">
    <figcaption className="mb-1 text-[13px] font-medium" style={SECONDARY}>
      {title}
    </figcaption>
    <p className="text-sm py-3" style={META}>
      {children}
    </p>
  </figure>
);

export type { WeeklyOverlayMetric, WeeklySalesSeriesPoint };

type Window = {
  tenantId: string;
  startDate: string;
  endDate: string;
  metric?: ReportChartMetric;
  comparePrior?: boolean;
  /** Suppress the resting KPI headline when fused under a KPI header band. */
  hideRestingHeadline?: boolean;
  /** Optional plot height override in px. */
  height?: number;
  /** Optional second measure, drawn as its own chart under this one (never a second axis). */
  overlayMetric?: WeeklyOverlayMetric;
  /** Optional Monday-aligned weekly units & conversion series for dual-axis overlay. */
  weeklyUnitsSeries?: ReadonlyArray<WeeklySalesSeriesPoint>;
  /** Whether to draw the canvas Avg benchmark line and Peak callout pill (default true). */
  showBenchmark?: boolean;
  /** Suppress the inline "Ask about this chart" trigger (e.g. Client Home). */
  hideAskAboutChart?: boolean;
  phoneTools?: readonly ChartTool[];
  /** See ChartBlock: the caller's title row, where the chart controls go. */
  toolsSlot?: HTMLElement | null;
};

/** Keeps one chart's failed or slow query from taking the page with it. */
const Guard: React.FC<Window & { title: string; height: number; children: ReactNode }> = ({
  title,
  height,
  children,
  tenantId,
  startDate,
  endDate,
}) => (
  <ErrorBoundary
    key={`${tenantId}|${startDate}|${endDate}`}
    fallback={<Nothing title={title}>This chart could not load.</Nothing>}
  >
    <Suspense
      fallback={
        <ChartBlock title={title} height={height} expandable={false}>
          <div
            className="flex items-center justify-center rounded-lg px-4"
            style={{
              height,
              background: "rgba(var(--spark-ink-rgb, 20, 22, 15), 0.025)",
            }}
          >
            <SparkWorkingIndicator label={title || "Loading chart"} compact />
          </div>
        </ChartBlock>
      }
    >
      {children}
    </Suspense>
  </ErrorBoundary>
);

/* ───────────────────────── weekly trend ───────────────────────── */

const WEEKLY_HEIGHT = 224;
const NO_WEEKS: ReadonlyArray<{ weekStart: string }> = [];

export const WeeklyPlot: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  breakdown: ConsumerBreakdown | null;
  priorBreakdown?: ConsumerBreakdown | null;
  priorShortLabel?: string;
  metric: ReportChartMetric;
  note?: string;
  hideRestingHeadline?: boolean;
  height?: number;
  overlayMetric?: WeeklyOverlayMetric;
  weeklyUnitsSeries?: ReadonlyArray<WeeklySalesSeriesPoint>;
  /** Draw the dashed period Avg line and Peak callout pill on the canvas (default true). */
  showBenchmark?: boolean;
  /** Suppress the inline "Ask about this chart" trigger (e.g. Client Home). */
  hideAskAboutChart?: boolean;
  /** Stage controls hidden on phones, offered in the chart's More menu instead. */
  phoneTools?: readonly ChartTool[];
  toolsSlot?: HTMLElement | null;
  /** Optional initial hovered week index (useful for deterministic previews/tests). */
  initialHoveredIndex?: number | null;
  /** Optional initial selected week index opening the Week Drill-Down sheet. */
  initialSelectedWeekIndex?: number | null;
}> = ({
  tenantId,
  startDate,
  endDate,
  breakdown,
  priorBreakdown = null,
  priorShortLabel = "prior window",
  metric,
  note,
  hideRestingHeadline = false,
  height = WEEKLY_HEIGHT,
  overlayMetric = "none",
  weeklyUnitsSeries,
  showBenchmark = true,
  hideAskAboutChart = false,
  phoneTools,
  toolsSlot,
  initialHoveredIndex = null,
  initialSelectedWeekIndex = null,
}) => {
  const appearance = useAppearance();
  const [focusTypical, setFocusTypical] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(initialHoveredIndex);
  const [hoveredXPct, setHoveredXPct] = useState<number>(50);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | null>(
    initialSelectedWeekIndex,
  );
  const lastHoveredIndexRef = useRef<number | null>(initialHoveredIndex);
  const lastHoveredXPctRef = useRef<number>(50);
  const canvasCleanupRef = useRef<(() => void) | null>(null);
  const axisCopy = metricAxisTitle("week", metric);

  const setHoveredIndexSafe = useCallback((next: number | null, xPct?: number) => {
    if (lastHoveredIndexRef.current === next) {
      if (
        next !== null &&
        typeof xPct === "number" &&
        Number.isFinite(xPct) &&
        Math.abs(xPct - lastHoveredXPctRef.current) >= 2
      ) {
        lastHoveredXPctRef.current = xPct;
        setHoveredXPct(xPct);
      }
      return;
    }
    lastHoveredIndexRef.current = next;
    if (typeof xPct === "number" && Number.isFinite(xPct)) {
      lastHoveredXPctRef.current = xPct;
      setHoveredXPct(xPct);
    }
    setHoveredIndex(next);
  }, []);

  const resetHover = useCallback(() => {
    setHoveredIndexSafe(null);
  }, [setHoveredIndexSafe]);

  const attachChartRef = useCallback(
    (instance: ChartJS<"bar", Array<number | null>, string> | null | undefined) => {
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
      const canvas = instance?.canvas;
      if (!canvas) return;
      const onLeave = () => {
        canvas.style.cursor = "default";
        resetHover();
      };
      canvas.addEventListener("mouseleave", onLeave);
      canvasCleanupRef.current = () => {
        canvas.removeEventListener("mouseleave", onLeave);
      };
    },
    [resetHover],
  );

  useEffect(() => () => canvasCleanupRef.current?.(), []);

  const trend = useMemo(
    () => transformWeeklyByMetric(breakdown?.byWeek ?? [], metric),
    [breakdown, metric],
  );

  const provisionalIdx = useMemo(
    () => findProvisionalWeekIndex(trend.labels),
    [trend.labels],
  );

  const coverage = useMemo(
    () => (breakdown?.byWeek ?? []).map((w) => weekCoverage(w.weekStart, startDate, endDate)),
    [breakdown, startDate, endDate],
  );
  const holidays = useMemo(
    () => (breakdown?.byWeek ?? []).map((w) => holidaysInWeek(w.weekStart).map(holidayLabel)),
    [breakdown],
  );
  const holidayNames = holidays.flat();
  const chartNotes = useChartNotes(tenantId, breakdown?.byWeek ?? NO_WEEKS);
  /** What each week's bar is marked with: its holidays, then the notes people wrote. */
  const weekMarks = useMemo(
    () =>
      (breakdown?.byWeek ?? []).map((w, i) => [
        ...(holidays[i] ?? []),
        ...notesInWeek(chartNotes.notes, w.weekStart).map(noteLabel),
      ]),
    [breakdown, holidays, chartNotes.notes],
  );
  const isPartWeek = useCallback(
    (i: number): boolean =>
      (provisionalIdx !== null && i >= provisionalIdx) || Boolean(coverage[i]?.partial),
    [coverage, provisionalIdx],
  );
  /** The week in progress has nothing approved: say so rather than print a zero. */
  const currentWeekEmpty =
    provisionalIdx !== null && (breakdown?.byWeek?.[provisionalIdx]?.recaps ?? 0) === 0;
  const hasPartWeekBefore = coverage.some((w, i) => w.partial && i !== provisionalIdx);

  const alignedPrior = useMemo(() => {
    if (!priorBreakdown) return null;
    const vals = alignPriorWeeklyValues(
      trend.values.length,
      priorBreakdown.byWeek ?? [],
      metric,
    );
    return vals.some((v) => v != null && v > 0) ? vals : null;
  }, [priorBreakdown, trend.values.length, metric]);

  const alignedOverlay = useMemo(
    () =>
      alignWeeklyOverlayValues(
        breakdown?.byWeek ?? [],
        overlayMetric,
        weeklyUnitsSeries,
      ),
    [breakdown?.byWeek, overlayMetric, weeklyUnitsSeries],
  );

  const companionDatasets = useMemo<ChartDataset<"bar", Array<number | null>>[]>(() => {
    void appearance;
    if (!alignedOverlay) return [];
    const fill = seriesColor(0);
    return [
      {
        type: "bar",
        label: alignedOverlay.label,
        data: alignedOverlay.values,
        backgroundColor: alignedOverlay.values.map((_, i) =>
          isPartWeek(i) ? colorWithAlpha(fill, 0.35) : fill,
        ),
        maxBarThickness: 28,
        borderRadius: 4,
        borderSkipped: "bottom",
        categoryPercentage: 0.72,
        barPercentage: 0.88,
      },
    ];
  }, [alignedOverlay, isPartWeek, appearance]);
  const companionOptions = useMemo(() => {
    void appearance;
    const base = chartOptions<"bar">({ legend: false });
    const pct = Boolean(alignedOverlay?.isPercent);
    const y = base.scales?.y;
    return {
      ...base,
      scales: {
        ...base.scales,
        y: {
          ...y,
          min: 0,
          ticks: {
            ...(y && "ticks" in y ? y.ticks : {}),
            maxTicksLimit: 4,
            callback: (val: string | number) => (pct ? `${val}%` : `${val}`),
          },
        },
      },
    } as ChartOptions<"bar">;
  }, [alignedOverlay?.isPercent, appearance]);
  const decline = useMemo(
    () =>
      metric === "sampled"
        ? recentDecline(
            (breakdown?.byWeek ?? []).filter((_, i) => !isPartWeek(i)),
            null,
          )
        : null,
    [metric, breakdown?.byWeek, isPartWeek],
  );

  const nonZeroWeeks = useMemo(
    () =>
      trend.values.filter(
        (v) => typeof v === "number" && Number.isFinite(v) && v > 0,
      ).length,
    [trend.values],
  );
  const isSparseSeries = nonZeroWeeks > 0 && nonZeroWeeks <= 3;

  const spikeMeta = useMemo(
    () =>
      metric === "sampled" && !alignedPrior && !alignedOverlay
        ? computeTypicalWeeksScale(trend.values, trend.labels)
        : null,
    [trend.values, trend.labels, metric, alignedPrior, alignedOverlay],
  );

  const isFirstWindowRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstWindowRenderRef.current) {
      isFirstWindowRenderRef.current = false;
      return;
    }
    resetHover();
    setSelectedWeekIndex(null);
  }, [
    tenantId,
    startDate,
    endDate,
    metric,
    focusTypical,
    alignedPrior,
    trend.values.length,
    resetHover,
  ]);

  const datasets = useMemo<ChartDataset<"bar" | "line", Array<number | null>>[]>(() => {
    void appearance;
    const ink = chartInk();
    const provisionalFill = colorWithAlpha(ink, 0.26);
    const provisionalBorder = colorWithAlpha(ink, 0.55);
    if (!focusTypical || !spikeMeta) {
      const main: ChartDataset<"bar", Array<number | null>> = {
        type: "bar",
        label: alignedPrior ? "This period" : axisCopy.measure,
        data: trend.values,
        backgroundColor: trend.values.map((_, i) =>
          isPartWeek(i) ? provisionalFill : ink,
        ),
        borderColor: trend.values.map((_, i) =>
          isPartWeek(i) ? provisionalBorder : ink,
        ),
        borderWidth: trend.values.map((_, i) => (isPartWeek(i) ? 1 : 0)),
        maxBarThickness: 28,
        borderRadius: 4,
        borderSkipped: "bottom",
        categoryPercentage: 0.72,
        barPercentage: 0.88,
      };
      const out: ChartDataset<"bar" | "line", Array<number | null>>[] = [main];
      if (alignedPrior) {
        out.push({
          type: "line",
          ...lineSeries({
            label: formatPriorLegendLabel(priorShortLabel),
            data: alignedPrior,
            quiet: true,
          }),
          borderDash: [4, 4],
          // Straight between weeks: a curve suggests values nobody recorded.
          cubicInterpolationMode: "default",
          tension: 0,
        });
      }
      return out;
    }

    const cappedValues = trend.values.map((v) =>
      Math.min(v, spikeMeta.axisMax),
    );
    const cappedMain: ChartDataset<"bar", Array<number | null>> = {
      type: "bar",
      label: axisCopy.measure,
      data: cappedValues,
      backgroundColor: trend.values.map((v, i) => {
        if (isPartWeek(i)) return provisionalFill;
        if (v > spikeMeta.axisMax) return colorWithAlpha(ink, 0.42);
        return ink;
      }),
      borderColor: trend.values.map((v, i) =>
        isPartWeek(i) || v > spikeMeta.axisMax ? provisionalBorder : ink,
      ),
      borderWidth: trend.values.map((v, i) =>
        isPartWeek(i) || v > spikeMeta.axisMax ? 1 : 0,
      ),
      maxBarThickness: 28,
      borderRadius: 4,
      borderSkipped: "bottom",
      categoryPercentage: 0.72,
      barPercentage: 0.88,
    };

    return [cappedMain];
  }, [
    focusTypical,
    spikeMeta,
    trend.values,
    isPartWeek,
    alignedPrior,
    priorShortLabel,
    axisCopy.measure,
    appearance,
  ]);

  const cappedPeakPlugin = useMemo<Plugin<"bar"> | null>(() => {
    void appearance;
    if (!focusTypical || !spikeMeta) return null;
    const rawValues = trend.values;
    const capVal = spikeMeta.axisMax;
    return {
      id: "sparkCappedPeakBadge",
      afterDatasetsDraw(chart) {
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length) return;
        const { ctx, chartArea } = chart;
        const pillBg = chartInk();
        const pillFg = chartSurface();
        ctx.save();
        ctx.font = "600 12px 'Space Grotesk', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        meta.data.forEach((pt, idx) => {
          const raw = rawValues[idx] ?? 0;
          if (raw <= capVal || !pt) return;
          const text = `↑ ${count(raw)}`;
          const padX = 8;
          const pillH = 20;
          const pillW = Math.ceil(ctx.measureText(text).width + padX * 2);
          const halfW = pillW / 2;
          const cx = Math.min(
            Math.max(pt.x, chartArea.left + halfW + 2),
            chartArea.right - halfW - 2,
          );
          const cy = Math.max(pillH / 2 + 2, chartArea.top - pillH / 2 - 4);

          ctx.beginPath();
          ctx.arc(pt.x, chartArea.top, 3, 0, Math.PI * 2);
          ctx.fillStyle = pillBg;
          ctx.fill();

          ctx.beginPath();
          ctx.roundRect(cx - halfW, cy - pillH / 2, pillW, pillH, 999);
          ctx.fillStyle = pillBg;
          ctx.fill();

          ctx.fillStyle = pillFg;
          ctx.fillText(text, cx, cy + 0.5);
        });
        ctx.restore();
      },
    };
  }, [focusTypical, spikeMeta, trend.values, appearance]);

  const benchmarkAndPeakPlugin = useMemo<Plugin<"bar"> | null>(() => {
    void appearance;
    if (!showBenchmark) return null;
    const completedEntries = trend.values
      .map((v, idx) => ({ v, idx }))
      .filter(
        (entry) =>
          typeof entry.v === "number" &&
          Number.isFinite(entry.v) &&
          !isPartWeek(entry.idx),
      );
    if (completedEntries.length < 3) return null;
    const avg =
      completedEntries.reduce((s, entry) => s + entry.v, 0) /
      completedEntries.length;
    if (avg <= 0) return null;

    let bestIdx = -1;
    let bestVal = -Infinity;
    completedEntries.forEach(({ v, idx }) => {
      if (v > bestVal) {
        bestVal = v;
        bestIdx = idx;
      }
    });
    const lastIdx = trend.values.length - 1;
    const showPeakCallout =
      !focusTypical &&
      !isSparseSeries &&
      bestIdx >= 0 &&
      bestIdx !== lastIdx &&
      bestVal > avg * 1.15;

    return {
      id: "sparkWeeklyBenchmarkAndPeak",
      afterDatasetsDraw(chart) {
        const yScale = chart.scales.y;
        const { ctx, chartArea } = chart;
        if (!yScale || !chartArea) return;
        const avgY = yScale.getPixelForValue(avg);
        ctx.save();
        if (avgY >= chartArea.top + 8 && avgY <= chartArea.bottom - 8) {
          ctx.strokeStyle = chartQuiet();
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(chartArea.left, avgY);
          ctx.lineTo(chartArea.right, avgY);
          ctx.stroke();
          ctx.setLineDash([]);

          const avgText = `Avg ${count(Math.round(avg))}`;
          ctx.font = "600 12px 'JetBrains Mono', ui-monospace, monospace";
          const avgW = Math.ceil(ctx.measureText(avgText).width);
          const padX = 5;
          const badgeH = 18;
          const badgeX = chartArea.right - avgW - padX * 2 - 2;
          const badgeY = Math.max(chartArea.top + 2, avgY - badgeH - 6);
          ctx.save();
          ctx.fillStyle = chartSurface();
          ctx.beginPath();
          ctx.roundRect(badgeX, badgeY, avgW + padX * 2, badgeH, 4);
          ctx.fill();
          ctx.fillStyle = chartQuiet();
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillText(avgText, chartArea.right - padX - 2, badgeY + badgeH / 2);
          ctx.restore();
        }

        if (showPeakCallout) {
          const pt = chart.getDatasetMeta(0)?.data?.[bestIdx];
          if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
            const label = `Peak ${count(bestVal)}`;
            ctx.font = "600 12px 'Space Grotesk', system-ui, sans-serif";
            const tw = Math.ceil(ctx.measureText(label).width);
            const pillW = tw + 12;
            const pillH = 20;
            const px = Math.min(
              Math.max(pt.x - pillW / 2, chartArea.left + 2),
              chartArea.right - pillW - 2,
            );
            const py = Math.max(chartArea.top + 2, pt.y - pillH - 8);
            ctx.beginPath();
            ctx.roundRect(px, py, pillW, pillH, 999);
            ctx.fillStyle = chartInk();
            ctx.fill();
            ctx.fillStyle = chartSurface();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
          }
        }
        ctx.restore();
      },
    };
  }, [showBenchmark, trend.values, isPartWeek, focusTypical, isSparseSeries, appearance]);

  const barOptions = useMemo(() => {
    void appearance;
    // WeeklyPlot renders our React <ChartHoverCard> directly above the plot;
    // keep Chart.js tooltip external as a no-op so hoverCrosshairPlugin stays active
    // without painting Chart.js's built-in #14160f canvas tooltip.
    const base = chartOptions<"bar">({
      legend: Boolean(alignedPrior && !focusTypical),
      externalTooltip: false,
    });
    const baseXTicks =
      base.scales?.x && "ticks" in base.scales.x ? base.scales.x.ticks : {};
    const xAxisWithProvisional = {
      ...base.scales?.x,
      ticks: {
        ...baseXTicks,
        callback: (_val: string | number, index: number) => {
          const lbl = trend.labels[index] ?? "";
          if (provisionalIdx !== null && index >= provisionalIdx) {
            return currentWeekEmpty
              ? [lbl, "No approved", "recaps yet"]
              : [lbl, "In progress"];
          }
          return weekMarks[index]?.length ? [lbl, "◆"] : lbl;
        },
      },
    };
    const silentTooltip = {
      ...base.plugins?.tooltip,
      enabled: false,
      external: () => {},
    };
    const onHover: ChartOptions<"bar">["onHover"] = (event, elements, chart) => {
      if (chart?.canvas) {
        chart.canvas.style.cursor = elements.length > 0 ? "pointer" : "default";
      }
      if (event.type === "mouseout" || elements.length === 0) {
        setHoveredIndexSafe(null);
        return;
      }
      const first = elements[0];
      const idx = first?.index;
      if (typeof idx !== "number") {
        setHoveredIndexSafe(null);
        return;
      }
      const elX = (first as { element?: { x?: number } }).element?.x;
      const chartWidth = chart?.width ?? 0;
      const xPct =
        typeof elX === "number" && Number.isFinite(elX) && chartWidth > 0
          ? (elX / chartWidth) * 100
          : ((idx + 0.5) / Math.max(1, trend.labels.length)) * 100;
      setHoveredIndexSafe(idx, xPct);
    };
    const onClick: ChartOptions<"bar">["onClick"] = (_event, elements) => {
      const idx = elements[0]?.index;
      if (typeof idx === "number" && idx >= 0 && idx < trend.labels.length) {
        setSelectedWeekIndex(idx);
      }
    };
    if (!focusTypical || !spikeMeta) {
      return {
        ...base,
        onHover,
        onClick,
        // The legend row already leaves headroom above the bars.
        ...(alignedPrior ? { layout: { padding: { top: 0, right: 8 } } } : {}),
        plugins: {
          ...base.plugins,
          tooltip: silentTooltip,
        },
        scales: {
          ...base.scales,
          x: xAxisWithProvisional,
        },
      } as ChartOptions<"bar">;
    }
    const tooltip = base.plugins?.tooltip;
    const baseYTicks =
      base.scales?.y && "ticks" in base.scales.y ? base.scales.y.ticks : {};
    return {
      ...base,
      onHover,
      onClick,
      layout: {
        ...base.layout,
        padding: {
          ...(typeof base.layout?.padding === "object" ? base.layout.padding : {}),
          top: 28,
        },
      },
      plugins: {
        ...base.plugins,
        tooltip: {
          ...silentTooltip,
          callbacks: {
            ...tooltip?.callbacks,
            label: (item: TooltipItem<"bar">) => {
              const raw = trend.values[item.dataIndex] ?? item.parsed.y ?? 0;
              return raw > spikeMeta.axisMax
                ? `${count(raw)} (peak week — above ${count(spikeMeta.axisMax)} scale)`
                : count(raw);
            },
          },
        },
      },
      scales: {
        ...base.scales,
        x: xAxisWithProvisional,
        y: {
          ...base.scales?.y,
          min: 0,
          max: spikeMeta.axisMax,
          ticks: {
            ...baseYTicks,
            stepSize: spikeMeta.stepSize,
          },
        },
      },
    } as ChartOptions<"bar">;
  }, [
    focusTypical,
    spikeMeta,
    trend.values,
    trend.labels,
    provisionalIdx,
    currentWeekEmpty,
    weekMarks,
    alignedPrior,
    appearance,
    setHoveredIndexSafe,
  ]);

  const hoverCardData = useMemo(() => {
    if (
      hoveredIndex === null ||
      hoveredIndex < 0 ||
      hoveredIndex >= trend.values.length
    ) {
      return null;
    }
    const label = trend.labels[hoveredIndex] ?? `Week ${hoveredIndex + 1}`;
    const current = trend.values[hoveredIndex] ?? 0;
    const isProvisional =
      provisionalIdx !== null && hoveredIndex >= provisionalIdx;
    const priorVal = alignedPrior
      ? (alignedPrior[hoveredIndex] ?? null)
      : hoveredIndex > 0 && !isPartWeek(hoveredIndex - 1)
        ? (trend.values[hoveredIndex - 1] ?? null)
        : null;
    return buildHoverComparisonCardData({
      label,
      current,
      prior: priorVal,
      priorLabel: alignedPrior ? "Prior" : "Prev wk",
      isProvisional,
      nonAdditive: metric === "avg",
    });
  }, [
    hoveredIndex,
    trend.labels,
    trend.values,
    provisionalIdx,
    isPartWeek,
    alignedPrior,
    metric,
  ]);

  const hoverOverlayData = useMemo<ChartHoverCardOverlay | null>(() => {
    void appearance;
    if (
      !alignedOverlay ||
      hoveredIndex === null ||
      hoveredIndex < 0 ||
      hoveredIndex >= alignedOverlay.values.length
    ) {
      return null;
    }
    const ovCurrent = alignedOverlay.values[hoveredIndex] ?? null;
    const ovPrior =
      hoveredIndex > 0 ? (alignedOverlay.values[hoveredIndex - 1] ?? null) : null;
    return {
      label: alignedOverlay.label,
      value: formatOverlayMetricValue(
        ovCurrent,
        overlayMetric,
        alignedOverlay.isPercent,
      ),
      deltaText: formatOverlayWowDelta(
        ovCurrent,
        ovPrior,
        alignedOverlay.isPercent,
      ),
      color: seriesColor(0),
    };
  }, [alignedOverlay, hoveredIndex, overlayMetric, appearance]);

  const selectedWeekDetails = useMemo(() => {
    void appearance;
    const rows = breakdown?.byWeek ?? [];
    if (
      selectedWeekIndex === null ||
      selectedWeekIndex < 0 ||
      selectedWeekIndex >= rows.length
    ) {
      return null;
    }
    const row = rows[selectedWeekIndex];
    const weekStart = row.weekStart;
    const weekEnd = addDaysToYmd(weekStart, 6);
    const label = trend.labels[selectedWeekIndex] ?? `Week ${selectedWeekIndex + 1}`;
    const currentVal = trend.values[selectedWeekIndex] ?? 0;
    const priorVal = alignedPrior
      ? (alignedPrior[selectedWeekIndex] ?? null)
      : selectedWeekIndex > 0
        ? (trend.values[selectedWeekIndex - 1] ?? null)
        : null;
    const comparison = buildHoverComparisonCardData({
      label,
      current: currentVal,
      prior: priorVal,
      priorLabel: alignedPrior ? formatPriorLegendLabel(priorShortLabel) : "Previous week",
      isProvisional: provisionalIdx !== null && selectedWeekIndex >= provisionalIdx,
      nonAdditive: metric === "avg",
    });
    const overlayCurrent = alignedOverlay?.values[selectedWeekIndex] ?? null;
    const overlayPrior =
      alignedOverlay && selectedWeekIndex > 0
        ? (alignedOverlay.values[selectedWeekIndex - 1] ?? null)
        : null;
    const overlaySummary = alignedOverlay
      ? {
          label: alignedOverlay.label,
          value: formatOverlayMetricValue(
            overlayCurrent,
            overlayMetric,
            alignedOverlay.isPercent,
          ),
          deltaText: formatOverlayWowDelta(
            overlayCurrent,
            overlayPrior,
            alignedOverlay.isPercent,
          ),
          color: seriesColor(0),
        }
      : null;

    return {
      weekStart,
      weekEnd,
      friendlyRange: formatFriendlyWeekSpan(weekStart, weekEnd),
      consumers: row.consumers,
      recaps: row.recaps,
      avgPerRecap: row.recaps > 0 ? Math.round(row.consumers / row.recaps) : 0,
      comparison,
      overlaySummary,
      recapsHref: `/recaps/list?from=${encodeURIComponent(weekStart)}&to=${encodeURIComponent(weekEnd)}&status=approved`,
    };
  }, [
    selectedWeekIndex,
    breakdown?.byWeek,
    trend.labels,
    trend.values,
    alignedPrior,
    priorShortLabel,
    provisionalIdx,
    metric,
    alignedOverlay,
    overlayMetric,
    appearance,
  ]);

  const restingContextLabel = useMemo(() => {
    if (metric === "avg") return "Period avg";
    if (trend.values.length === 1) return trend.labels[0] || "1 week";
    return `${trend.values.length}-week total`;
  }, [metric, trend.values.length, trend.labels]);

  const readout = useMemo(
    () =>
      computeWeeklyScrubReadout({
        labels: trend.labels,
        values: trend.values,
        rows: breakdown?.byWeek ?? null,
        metric,
        hoveredIndex,
        alignedPrior,
        priorRows: priorBreakdown?.byWeek ?? null,
        priorShortLabel,
        restingContextLabel,
      }),
    [
      trend.labels,
      trend.values,
      breakdown?.byWeek,
      metric,
      hoveredIndex,
      alignedPrior,
      priorBreakdown?.byWeek,
      priorShortLabel,
      restingContextLabel,
    ],
  );

  const handleModeChange = useCallback(
    (mode: "chart" | "table") => {
      if (mode === "table") resetHover();
    },
    [resetHover],
  );

  if (!breakdown) {
    return <Nothing title={axisCopy.title}>This chart could not load.</Nothing>;
  }
  if (!trend.hasData) {
    return <Nothing title={axisCopy.title}>No approved recaps in these weeks yet.</Nothing>;
  }
  const completedPeakValues = trend.values.filter((_, idx) => !isPartWeek(idx));
  const peakVal = Math.max(
    0,
    ...(completedPeakValues.length > 0 ? completedPeakValues : trend.values),
  );
  const tableRows = trend.labels.map((lbl, idx) => {
    const ovVal = alignedOverlay?.values[idx];
    const formattedOverlay =
      ovVal == null
        ? "—"
        : alignedOverlay?.isPercent
          ? `${ovVal.toFixed(1)}%`
          : ovVal;
    return {
      label: lbl,
      value: trend.values[idx] ?? 0,
      secondary: alignedPrior
        ? (alignedPrior[idx] ?? "—")
        : alignedOverlay
          ? formattedOverlay
          : undefined,
    };
  });

  return (
    <div className="flex flex-col gap-2">
      <ChartBlock
        title={axisCopy.title}
        height={height}
        categoryHeader="Week"
        valueHeader={axisCopy.measure}
        secondaryHeader={
          alignedPrior
            ? formatPriorLegendLabel(priorShortLabel)
            : alignedOverlay?.label
        }
        tableRows={tableRows}
        headline={
          hideRestingHeadline ? undefined : <ChartHeadlineMetric readout={readout} />
        }
        onModeChange={handleModeChange}
        onPlotMouseLeave={resetHover}
        phoneTools={phoneTools}
        toolsSlot={toolsSlot}
        headerAction={
          spikeMeta ? (
            <div className="pill-group" role="group" aria-label="Y-axis scale">
              <button
                type="button"
                onClick={() => setFocusTypical(false)}
                className={`pill-btn ${!focusTypical ? "on" : ""}`}
              >
                Full scale
              </button>
              <button
                type="button"
                onClick={() => setFocusTypical(true)}
                className={`pill-btn ${focusTypical ? "on" : ""}`}
                title="Zoom Y-axis to typical weekly volume while marking off-scale peak weeks"
              >
                Typical weeks
              </button>
            </div>
          ) : null
        }
      >
        <div className="relative h-full w-full max-sm:flex max-sm:flex-col">
          {hoverCardData ? (
            <ChartHoverCard
              data={hoverCardData}
              overlay={hoverOverlayData}
              coverage={
                hoveredIndex !== null && coverage[hoveredIndex]?.partial
                  ? coverageLabel(coverage[hoveredIndex])
                  : null
              }
              holiday={hoveredIndex === null ? null : (weekMarks[hoveredIndex] ?? []).join("; ")}
              emptyNote={
                currentWeekEmpty && hoveredIndex === provisionalIdx ? NO_RECAPS_YET : null
              }
              xPct={hoveredXPct}
            />
          ) : null}
          <div className="relative h-full w-full max-sm:flex-1 max-sm:min-h-0">
            <Suspense fallback={null}>
              <LazyBarCanvas
                ref={attachChartRef}
                key={`${appearance}-${metric}-${Boolean(alignedPrior)}-${overlayMetric}-${focusTypical ? "typical" : "full"}-${isSparseSeries ? "sparse" : "dense"}-${showBenchmark ? "bench" : "nobench"}`}
                aria-label={`${axisCopy.title}: ${trend.labels.length} weeks, peak ${count(peakVal)}`}
                data={{
                  labels: trend.labels,
                  datasets: datasets as unknown as ChartDataset<
                    "bar",
                    Array<number | null>
                  >[],
                }}
                options={barOptions}
                plugins={[
                  isSparseSeries ? nonZeroValues : currentWeekEmpty ? lastNonZeroValue : lastValue,
                  hoverCrosshairPlugin as unknown as Plugin<"bar">,
                  ...(benchmarkAndPeakPlugin ? [benchmarkAndPeakPlugin] : []),
                  ...(cappedPeakPlugin ? [cappedPeakPlugin] : []),
                ]}
              />
            </Suspense>
          </div>
        </div>
      </ChartBlock>
      {selectedWeekDetails !== null && (
        <Suspense fallback={null}>
          <SparkSheet
            open={selectedWeekDetails !== null}
            onOpenChange={(open) => {
              if (!open) setSelectedWeekIndex(null);
            }}
            eyebrow="Week drill-down"
            title={
              selectedWeekDetails
                ? `${selectedWeekDetails.comparison.title} · ${selectedWeekDetails.friendlyRange}`
                : "Week drill-down"
            }
            side="right"
            size="md"
          >
        {selectedWeekDetails ? (
          <div
            data-testid="weekly-plot-drilldown-sheet"
            className="space-y-4 tab-num"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className="inline-flex items-center rounded-md px-2 py-0.5 font-medium"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {selectedWeekDetails.weekStart} → {selectedWeekDetails.weekEnd}
              </span>
              {selectedWeekDetails.comparison.isProvisional ? (
                <span
                  className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  In progress
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div
                className="rounded-xl p-3.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="text-xs font-medium" style={META}>
                  {axisCopy.measure}
                </div>
                <div
                  className="display text-2xl font-bold mt-1"
                  style={{ color: "var(--spark-text)" }}
                >
                  {selectedWeekDetails.comparison.currentFormatted}
                </div>
                {selectedWeekDetails.comparison.varianceFormatted !== "—" ? (
                  <div
                    className="text-xs font-semibold mt-0.5"
                    style={{
                      color:
                        selectedWeekDetails.comparison.direction === "up"
                          ? "var(--spark-ok-ink)"
                          : selectedWeekDetails.comparison.direction === "down"
                            ? "var(--spark-orange)"
                            : "var(--spark-text-secondary)",
                    }}
                  >
                    {selectedWeekDetails.comparison.varianceFormatted} vs{" "}
                    {selectedWeekDetails.comparison.priorColumnLabel.toLowerCase()}
                  </div>
                ) : null}
              </div>

              <div
                className="rounded-xl p-3.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="text-xs font-medium" style={META}>
                  {selectedWeekDetails.comparison.priorColumnLabel}
                </div>
                <div
                  className="display text-2xl font-bold mt-1"
                  style={{ color: "var(--spark-text)" }}
                >
                  {selectedWeekDetails.comparison.priorFormatted}
                </div>
                {selectedWeekDetails.comparison.varianceDeltaAbs ? (
                  <div className="text-xs mt-0.5" style={META}>
                    Delta {selectedWeekDetails.comparison.varianceDeltaAbs}
                  </div>
                ) : null}
              </div>

              <div
                className="rounded-xl p-3.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="text-xs font-medium" style={META}>
                  Approved recaps
                </div>
                <div
                  className="display text-xl font-bold mt-1"
                  style={{ color: "var(--spark-text)" }}
                >
                  {count(selectedWeekDetails.recaps)}
                </div>
                <div className="text-xs mt-0.5" style={META}>
                  Avg {count(selectedWeekDetails.avgPerRecap)} sampled / recap
                </div>
              </div>

              {selectedWeekDetails.overlaySummary ? (
                <div
                  className="rounded-xl p-3.5"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium" style={META}>
                    <span
                      aria-hidden="true"
                      className="inline-block w-2 h-2 rounded-full shrink-0"
                      style={{ background: selectedWeekDetails.overlaySummary.color }}
                    />
                    <span className="truncate">{selectedWeekDetails.overlaySummary.label}</span>
                  </div>
                  <div
                    className="display text-xl font-bold mt-1"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {selectedWeekDetails.overlaySummary.value}
                  </div>
                  {selectedWeekDetails.overlaySummary.deltaText ? (
                    <div className="text-xs mt-0.5" style={META}>
                      {selectedWeekDetails.overlaySummary.deltaText}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  className="rounded-xl p-3.5"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="text-xs font-medium" style={META}>
                    Consumers sampled
                  </div>
                  <div
                    className="display text-xl font-bold mt-1"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {count(selectedWeekDetails.consumers)}
                  </div>
                  <div className="text-xs mt-0.5" style={META}>
                    Dated by event week
                  </div>
                </div>
              )}
            </div>

            <div className="pt-1">
              <Link
                to={selectedWeekDetails.recapsHref}
                onClick={() => setSelectedWeekIndex(null)}
                data-testid="weekly-plot-drilldown-recaps-link"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold no-underline transition hover:opacity-90"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                View approved recaps for this week →
              </Link>
            </div>
          </div>
        ) : null}
          </SparkSheet>
        </Suspense>
      )}
      {alignedOverlay ? (
        <figure className="m-0 pt-2" data-testid="weekly-companion-chart">
          <figcaption className="text-xs font-semibold mb-1" style={SECONDARY}>
            {alignedOverlay.label} per week
          </figcaption>
          <div className="relative w-full" style={{ height: 132 }}>
            <Suspense fallback={null}>
              <LazyBarCanvas
                key={`${appearance}-companion-${overlayMetric}`}
                aria-label={`${alignedOverlay.label} per week: ${trend.labels.length} weeks`}
                data={{ labels: trend.labels, datasets: companionDatasets }}
                options={companionOptions}
                plugins={[lastValue]}
              />
            </Suspense>
          </div>
        </figure>
      ) : null}
      {decline ? (
        <p
          className="text-xs m-0"
          style={SECONDARY}
          data-testid="weekly-recent-decline"
        >
          <span className="font-semibold" style={{ color: "var(--spark-orange)" }}>
            Down {decline.pct}% lately.
          </span>{" "}
          {count(decline.recent)} sampled in the last two full weeks shown, against{" "}
          {count(decline.before)} in the two before.
          {decline.fewerRecaps
            ? ` Fewer demos too: ${count(decline.recentRecaps)} against ${count(decline.beforeRecaps)}.`
            : ""}
        </p>
      ) : null}
      {focusTypical && spikeMeta ? (
        <p className="text-xs" style={META}>
          Y-axis zoomed to {count(spikeMeta.axisMax)} for typical weeks; peak week (
          {spikeMeta.peakLabel}: {count(spikeMeta.max)}) is badged at the top.
        </p>
      ) : null}
      {(provisionalIdx !== null || hasPartWeekBefore) && !note ? (
        <p className="text-xs flex items-center gap-2 m-0" style={META}>
          <span
            aria-hidden="true"
            className="inline-block w-2.5 h-2.5 rounded-[2px] shrink-0"
            style={{
              background: "rgba(var(--spark-ink-rgb), 0.26)",
              border: "1px solid rgba(var(--spark-ink-rgb), 0.55)",
            }}
          />
          <span>
            {hasPartWeekBefore
              ? "Lighter bars cover only part of a week and are left out of the average and peak."
              : "This week is in progress and excluded from the period average and peak."}
            {currentWeekEmpty ? ` This week: ${NO_RECAPS_YET.toLowerCase()}.` : ""}
          </span>
        </p>
      ) : null}
      {holidayNames.length > 0 ? (
        <p className="text-xs m-0" style={META}>
          <span aria-hidden="true">◆ </span>
          Holiday weeks: {holidayNames.join("; ")}
        </p>
      ) : null}
      <ChartNoteList tenantId={tenantId} defaultDate={endDate} {...chartNotes} />
      {note ? (
        <p className="text-xs" style={META}>
          {note}
        </p>
      ) : null}
      {hideAskAboutChart ? null : (
        <AskAboutChart
          tenantId={tenantId}
          chart="consumers_by_week"
          startDate={startDate}
          endDate={endDate}
          title={axisCopy.title}
        />
      )}
    </div>
  );
};

const WeeklySingle: React.FC<Window & { note?: string }> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
  note,
  hideRestingHeadline = false,
  height,
  overlayMetric,
  weeklyUnitsSeries,
  showBenchmark = true,
  hideAskAboutChart = false,
  phoneTools,
  toolsSlot,
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  return (
    <WeeklyPlot
      tenantId={tenantId}
      startDate={startDate}
      endDate={endDate}
      breakdown={breakdown}
      metric={metric}
      note={note}
      hideRestingHeadline={hideRestingHeadline}
      height={height}
      overlayMetric={overlayMetric}
      weeklyUnitsSeries={weeklyUnitsSeries}
      showBenchmark={showBenchmark}
      hideAskAboutChart={hideAskAboutChart}
      phoneTools={phoneTools}
      toolsSlot={toolsSlot}
    />
  );
};

const WeeklyCompared: React.FC<
  Window & { priorStartDate: string; priorEndDate: string; priorShortLabel: string; note?: string }
> = ({
  tenantId,
  startDate,
  endDate,
  priorStartDate,
  priorEndDate,
  priorShortLabel,
  metric = "sampled",
  note,
  hideRestingHeadline = false,
  height,
  overlayMetric,
  weeklyUnitsSeries,
  showBenchmark = true,
  hideAskAboutChart = false,
  phoneTools,
  toolsSlot,
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const priorBreakdown = useConsumerBreakdown(tenantId, priorStartDate, priorEndDate);
  return (
    <WeeklyPlot
      tenantId={tenantId}
      startDate={startDate}
      endDate={endDate}
      breakdown={breakdown}
      priorBreakdown={priorBreakdown}
      priorShortLabel={priorShortLabel}
      metric={metric}
      note={note}
      hideRestingHeadline={hideRestingHeadline}
      height={height}
      overlayMetric={overlayMetric}
      weeklyUnitsSeries={weeklyUnitsSeries}
      showBenchmark={showBenchmark}
      hideAskAboutChart={hideAskAboutChart}
      phoneTools={phoneTools}
      toolsSlot={toolsSlot}
    />
  );
};

/** The weekly trend for a window the caller picks (the report's dates). */
export const ConsumersPerWeek: React.FC<Window & { note?: string }> = (props) => {
  const axisCopy = metricAxisTitle("week", props.metric ?? "sampled");
  const priorWin = props.comparePrior
    ? computePriorDateWindow(props.startDate, props.endDate)
    : null;
  return (
    <Guard
      title={axisCopy.title}
      height={props.height ?? WEEKLY_HEIGHT}
      tenantId={props.tenantId}
      startDate={props.startDate}
      endDate={props.endDate}
    >
      {priorWin ? (
        <WeeklyCompared
          {...props}
          priorStartDate={priorWin.startDate}
          priorEndDate={priorWin.endDate}
          priorShortLabel={priorWin.shortLabel}
        />
      ) : (
        <WeeklySingle {...props} />
      )}
    </Guard>
  );
};

const TREND_WEEKS = 12;

export const ConsumersPerWeekTrend: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const window = useMemo(() => weeksWindowWithCurrent(TREND_WEEKS), []);
  return (
    <ConsumersPerWeek
      tenantId={tenantId}
      {...window}
      note={`Last ${TREND_WEEKS} completed weeks plus this week in progress (lighter bar, excluded from average and peak), from approved recaps.`}
    />
  );
};

/* ───────────────────────── ranked splits ───────────────────────── */

const ROW_HEIGHT = 40;
const splitHeight = (rows: number) => Math.max(96, rows * ROW_HEIGHT + 24);

const RankedSplitChart: React.FC<{
  title: string;
  measure: string;
  split: RankedSplit;
  empty: string;
  noun: string;
  where: string;
  ask: { tenantId: string; startDate: string; endDate: string; chart: ChartKind };
  showFoldedTailNote?: boolean;
  hrefByLabel?: Record<string, string>;
  onBarSelect?: (bar: RankedSplit["bars"][number]) => void;
  renderBarAction?: (bar: RankedSplit["bars"][number]) => React.ReactNode;
}> = ({
  title,
  measure,
  split,
  empty,
  noun,
  where,
  ask,
  showFoldedTailNote = true,
  hrefByLabel,
  onBarSelect,
  renderBarAction,
}) => {
  const { bars, aside } = split;
  const [displayMode, setDisplayMode] = useState<RankedDisplayMode>("absolute");
  const nonAdditive = /avg|average|rate|%|per /i.test(measure);

  const listRows = useMemo(
    () =>
      bars.map((b, idx) => ({
        key: `${idx}-${b.label}`,
        label: b.label,
        value: b.value,
        quiet: b.context,
        venue: b.venue,
        href: !b.context && !b.venue ? (hrefByLabel?.[b.label] ?? null) : null,
      })),
    [bars, hrefByLabel],
  );

  const rankedCardRows = useMemo<RankedBarCardRow[]>(
    () =>
      bars.map((b) => ({
        label: barTitle(b),
        value: b.value,
        valueFormatted: count(b.value),
        sharePct:
          !nonAdditive && split.total > 0
            ? (b.value / split.total) * 100
            : null,
        quiet: b.context,
      })),
    [bars, nonAdditive, split.total],
  );

  if (bars.length === 0) return <Nothing title={title}>{empty}</Nothing>;
  if (bars.length === 1 && !aside) {
    const only = bars[0];
    return (
      <Nothing title={title}>
        <span style={{ color: "var(--spark-text)" }}>
          {only.context
            ? `${only.label} for any of the ${count(only.value)}.`
            : `All ${count(only.value)} ${where} ${only.label}.`}
        </span>
      </Nothing>
    );
  }
  const categoryTitle =
    noun === "store" ? "Store" : noun === "state" ? "State" : "Product";
  return (
    <div className="flex flex-col gap-2">
      <ChartBlock
        title={title}
        height={splitHeight(bars.length)}
        autoHeight
        categoryHeader={categoryTitle}
        valueHeader={measure}
        rankedRows={rankedCardRows}
        headerAction={
          !nonAdditive ? (
            <RankedBarModeToggle
              mode={displayMode}
              onChange={setDisplayMode}
              ariaLabel={`${title} display mode`}
            />
          ) : undefined
        }
        tableRows={bars.map((b) => ({
          label: barTitle(b),
          value: b.value,
        }))}
      >
        <RankedBarList
          rows={listRows}
          total={split.total}
          mode={displayMode}
          nonAdditive={nonAdditive}
          ariaLabel={`${title}: top ${bars[0]?.label ?? ""} (${count(bars[0]?.value ?? 0)})`}
          onRowSelect={
            onBarSelect
              ? (_row, idx) => {
                  const hit = bars[idx];
                  if (hit && !hit.context) onBarSelect(hit);
                }
              : undefined
          }
          renderRowAction={
            renderBarAction
              ? (_row, idx) => {
                  const hit = bars[idx];
                  if (!hit || hit.context) return null;
                  return renderBarAction(hit);
                }
              : undefined
          }
        />
      </ChartBlock>
      {aside && showFoldedTailNote ? (
        <p className="text-xs" style={META}>
          {aside.count
            ? `The other ${count(aside.count)} ${noun}${aside.count === 1 ? "" : "s"} add ${count(aside.value)}.`
            : `Other ${noun}s add ${count(aside.value)}.`}
        </p>
      ) : null}
      {split.bars.some((b) => b.context && b.label === "No store on the event") ? (
        <p className="text-xs" style={META}>
          No store on the event is approved recaps whose event has no store.
        </p>
      ) : null}
      {split.hasVenue ? (
        <p className="text-xs" style={META}>
          Festivals and event activations are shown by venue, marked (venue).
        </p>
      ) : null}
      <AskAboutChart {...ask} title={title} />
    </div>
  );
};

const PRODUCT_TITLE = "Samples handed out by product";

const StoreHrefLoader: React.FC<{
  tenantId: string;
  labels: ReadonlyArray<string>;
  onResolved: (map: Record<string, string>) => void;
}> = ({ tenantId, labels, onResolved }) => {
  const data = useLazyLoadQuery<StoreLinksQueryType>(
    StoreLinksQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    const links = linksForLabels(labels, data.tenantStoreLinks ?? []);
    const next: Record<string, string> = {};
    for (const l of links) {
      next[l.name] = l.href;
    }
    onResolved(next);
  }, [labels, data.tenantStoreLinks, onResolved]);
  return null;
};

const StoreInner: React.FC<Window> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const axisCopy = metricAxisTitle("store", metric);
  const [linkedByLabel, setHrefByLabel] = useState<Record<string, string>>({});
  // A placed store carries its own page key; names are only a fallback.
  const hrefByLabel = useMemo(() => {
    const out = { ...linkedByLabel };
    for (const row of breakdown?.byStore ?? []) {
      if (row.storeKey) out[row.label] = `/store/${row.storeKey}`;
    }
    return out;
  }, [linkedByLabel, breakdown]);
  const { split, liftedUnlinked } = useMemo(() => {
    const rawRows = transformSplitRowsByMetric(breakdown?.byStore ?? [], metric);
    const hasNamed = rawRows.some(
      (r) => (r.kind === "named" || r.kind === "venue") && r.consumers > 0,
    );
    const missingTotal = rawRows
      .filter((r) => r.kind === "missing")
      .reduce((s, r) => s + r.consumers, 0);
    const rowsForBars =
      hasNamed && missingTotal > 0
        ? rawRows.filter((r) => r.kind !== "missing")
        : rawRows;
    return {
      split: rankedSplit(rowsForBars, {
        missingLabel: "No store on the event",
        namedCount: breakdown?.storeCount,
      }),
      liftedUnlinked:
        metric === "sampled" && hasNamed && missingTotal > 0 ? missingTotal : 0,
    };
  }, [breakdown, metric]);

  const storeLabels = useMemo(
    () => split.bars.filter((b) => !b.context && !b.venue).map((b) => b.label),
    [split.bars],
  );

  const handleLinksResolved = useCallback((next: Record<string, string>) => {
    setHrefByLabel((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  if (!breakdown) return <Nothing title={axisCopy.title}>This chart could not load.</Nothing>;
  return (
    <div className="flex flex-col gap-2">
      {tenantId && storeLabels.length > 0 ? (
        <ErrorBoundary key={tenantId} fallback={null}>
          <Suspense fallback={null}>
            <StoreHrefLoader
              tenantId={tenantId}
              labels={storeLabels}
              onResolved={handleLinksResolved}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <RankedSplitChart
        title={axisCopy.title}
        measure={axisCopy.measure}
        split={split}
        empty="No approved recaps in these dates."
        noun="store"
        ask={{ tenantId, startDate, endDate, chart: "consumers_by_store" }}
        where="at"
        showFoldedTailNote={metric !== "avg"}
        hrefByLabel={hrefByLabel}
        onBarSelect={(bar) => {
          if (bar.venue) return;
          const href = hrefByLabel[bar.label];
          const storeKey =
            href && href.startsWith("/store/")
              ? href.slice("/store/".length)
              : undefined;
          useStoreSheetStore.getState().openStoreSheet({
            ...(storeKey ? { storeKey } : {}),
            storeName: bar.label,
            fallbackTitle: bar.label,
          });
        }}
      />
      {liftedUnlinked > 0 ? (
        <p className="text-xs flex items-center gap-2 flex-wrap" style={META}>
          <span>
            +{count(liftedUnlinked)} samples from events with no linked retail store (omitted from bars so store rankings stay to scale).
          </span>
          <Link to="/recaps/list" className="underline" style={SECONDARY}>
            Review recaps →
          </Link>
        </p>
      ) : null}
    </div>
  );
};

const StateInner: React.FC<
  Window & { onCrossFilterState?: (stateLabel: string) => void }
> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
  onCrossFilterState,
}) => {
  const navigate = useNavigate();
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const axisCopy = metricAxisTitle("state", metric);
  const split = useMemo(
    () =>
      rankedSplit(transformSplitRowsByMetric(breakdown?.byState ?? [], metric), {
        missingLabel: "No state recorded",
        namedCount: breakdown?.stateCount,
      }),
    [breakdown, metric],
  );
  if (!breakdown) return <Nothing title={axisCopy.title}>This chart could not load.</Nothing>;
  return (
    <RankedSplitChart
      title={axisCopy.title}
      measure={axisCopy.measure}
      split={split}
      empty="No approved recaps in these dates."
      noun="state"
      ask={{ tenantId, startDate, endDate, chart: "consumers_by_state" }}
      where="in"
      showFoldedTailNote={metric !== "avg"}
      onBarSelect={(bar) => {
        if (bar.context || bar.venue) return;
        if (onCrossFilterState) {
          onCrossFilterState(bar.label);
        } else {
          navigate(`/account-map?state=${encodeURIComponent(bar.label)}`);
        }
      }}
      renderBarAction={(bar) => {
        if (bar.context || bar.venue) return null;
        return (
          <button
            type="button"
            onClick={() =>
              navigate(`/account-map?state=${encodeURIComponent(bar.label)}`)
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Open ${bar.label} on Account Map`}
          >
            Map ↗
          </button>
        );
      }}
    />
  );
};

const ProductInner: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantSkuPulseQueryType>(
    TenantSkuPulseQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const pulse = data.tenantSkuPulse;
  const split = useMemo(
    () => productSplit(pulse?.items ?? [], pulse?.totalSamples ?? 0),
    [pulse],
  );
  return (
    <RankedSplitChart
      title={PRODUCT_TITLE}
      measure="Samples handed out"
      split={split}
      empty="No recap in these dates logged samples by product."
      noun="product"
      ask={{ tenantId, startDate, endDate, chart: "samples_by_product" }}
      where="were"
      onBarSelect={(bar) => {
        if (bar.context) return;
        const skuName = extractCleanSkuFocusName(bar.label);
        if (!skuName) return;
        navigate(`/reports/sku-scorecard?sku=${encodeURIComponent(skuName)}`);
      }}
      renderBarAction={(bar) => {
        if (bar.context) return null;
        const skuName = extractCleanSkuFocusName(bar.label);
        if (!skuName) return null;
        return (
          <CanEdit>
          <button
            type="button"
            onClick={() =>
              useBuyerPackStore.getState().openBuyerPack({
                tenantId,
                startDate,
                endDate,
                skuFocus: [skuName],
              })
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Build a SKU-focused Buyer Pack for ${skuName}`}
          >
            Build SKU Buyer Pack
          </button>
          </CanEdit>
        );
      }}
    />
  );
};

export const ConsumersByStore: React.FC<Window> = (props) => (
  <Guard
    title={metricAxisTitle("store", props.metric ?? "sampled").title}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <StoreInner {...props} />
  </Guard>
);

const RetailerInner: React.FC<
  Window & { onCrossFilterChain?: (chain: string) => void }
> = ({ tenantId, startDate, endDate, metric = "sampled", onCrossFilterChain }) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const title =
    metric === "activations"
      ? "Approved activations by retailer"
      : metric === "avg"
        ? "Avg sampled per activation by retailer"
        : "Consumers sampled by retailer";
  const measure = metricAxisTitle("store", metric).measure;

  const split = useMemo(() => {
    const grouped = new Map<
      string,
      { label: string; consumers: number; recaps: number }
    >();
    // Chain totals come from the server: the store list is a top-N, so adding
    // it up by chain would miss every store past the cut-off.
    for (const row of breakdown?.byRetailer ?? breakdown?.byStore ?? []) {
      if (row.kind === "missing" || row.kind === "other") continue;
      const banner =
        extractRetailerBannerName(row.label)?.trim() || row.label.trim();
      if (!banner) continue;
      const key = banner.toLowerCase();
      const prev = grouped.get(key);
      if (prev) {
        prev.consumers += row.consumers;
        prev.recaps += row.recaps ?? 0;
      } else {
        grouped.set(key, {
          label: banner,
          consumers: row.consumers,
          recaps: row.recaps ?? 0,
        });
      }
    }
    const rawRows = Array.from(grouped.values()).map((g) => ({
      label: g.label,
      kind: "named" as const,
      consumers: g.consumers,
      recaps: g.recaps,
    }));
    const transformed = transformSplitRowsByMetric(rawRows, metric);
    return rankedSplit(transformed, {
      missingLabel: "Unassigned retailer",
      namedCount: grouped.size,
    });
  }, [breakdown, metric]);

  if (!breakdown) {
    return <Nothing title={title}>This chart could not load.</Nothing>;
  }
  return (
    <RankedSplitChart
      title={title}
      measure={measure}
      split={split}
      empty="No approved recaps in these dates."
      noun="store"
      ask={{ tenantId, startDate, endDate, chart: "consumers_by_store" }}
      where="at"
      showFoldedTailNote={metric !== "avg"}
      onBarSelect={
        onCrossFilterChain
          ? (bar) => {
              if (!bar.context && !bar.venue) {
                onCrossFilterChain(bar.label);
              }
            }
          : undefined
      }
      renderBarAction={(bar) => {
        if (bar.venue || bar.context) return null;
        return (
          <CanEdit>
          <button
            type="button"
            onClick={() =>
              useBuyerPackStore.getState().openBuyerPack({
                retailer: bar.label,
                tenantId,
                startDate,
                endDate,
                autoGenerate: true,
              })
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Build a 1-click Buyer Pitch Pack for ${bar.label}`}
          >
            Build Buyer Pack
          </button>
          </CanEdit>
        );
      }}
    />
  );
};

export const ConsumersByRetailer: React.FC<
  Window & { onCrossFilterChain?: (chain: string) => void }
> = (props) => (
  <Guard
    title="Consumers sampled by retailer"
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <RetailerInner {...props} />
  </Guard>
);

export const ConsumersByState: React.FC<
  Window & { onCrossFilterState?: (stateLabel: string) => void }
> = (props) => (
  <Guard
    title={metricAxisTitle("state", props.metric ?? "sampled").title}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <StateInner {...props} />
  </Guard>
);

export const SamplesByProduct: React.FC<Window> = (props) => (
  <Guard
    title={PRODUCT_TITLE}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <ProductInner {...props} />
  </Guard>
);

const AddsUpInner: React.FC<Window> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  if (!breakdown || breakdown.total <= 0) return null;
  if (metric !== "sampled") {
    return (
      <p className="text-xs" style={META}>
        Calculated across {count(breakdown.recaps)} approved{" "}
        {breakdown.recaps === 1 ? "recap" : "recaps"}, dated by the event.
      </p>
    );
  }
  return (
    <p className="text-xs" style={META}>
      The week, store and state charts each add up to the {count(breakdown.total)} consumers
      sampled at the top. All of them count approved recaps, dated by the event.
    </p>
  );
};

export const ConsumersAddUpNote: React.FC<Window> = (props) => (
  <ErrorBoundary key={`${props.tenantId}|${props.startDate}|${props.endDate}`} fallback={null}>
    <Suspense fallback={null}>
      <AddsUpInner {...props} />
    </Suspense>
  </ErrorBoundary>
);

const PER_EVENT_TITLE = "Consumers sampled per event";

const PerEventInner: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const data = useLazyLoadQuery<ConsumersPerEventQueryType>(
    ConsumersPerEventQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );
  const breakdown = data.tenantConsumerBreakdown;
  const each = breakdown ? perEvent(breakdown.total, breakdown.events) : null;
  if (!breakdown || each === null) return null;
  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-[13px] font-medium" style={SECONDARY}>
        {PER_EVENT_TITLE}
      </figcaption>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="m-0">
          <span className="tab-num text-2xl font-semibold" style={{ color: "var(--spark-text)" }}>
            {count(each)}
          </span>
          <span className="sr-only"> per event. </span>
        </p>
        <p className="m-0 text-sm" style={META}>
          {perEventSentence(breakdown.total, breakdown.events)}
        </p>
      </div>
    </figure>
  );
};

export const ConsumersPerEvent: React.FC<Window> = (props) => (
  <ErrorBoundary key={`${props.tenantId}|${props.startDate}|${props.endDate}`} fallback={null}>
    <Suspense fallback={null}>
      <PerEventInner {...props} />
    </Suspense>
  </ErrorBoundary>
);

export const ConsumerSplits: React.FC<Window> = (props) => (
  <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
    <ConsumersByStore {...props} />
    <ConsumersByState {...props} />
    <SamplesByProduct {...props} />
  </div>
);
