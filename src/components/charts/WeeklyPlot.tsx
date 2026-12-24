import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Chart as ChartJS, ChartDataset, ChartOptions, Plugin } from "chart.js";
import { Minimize2, StickyNote } from "lucide-react";
import ChartBlock from "@/components/charts/ChartBlock";
import AskAboutChart from "@/components/explain/AskAboutChart";
import {
  alignWeeklyOverlayValues,
  type WeeklyOverlayMetric,
  type WeeklySalesSeriesPoint,
} from "@/components/pages/reports/programReportHelpers";
import { useSparkRole } from "@/hooks/useSparkRole";
import {
  chartInk,
  chartOptions,
  colorWithAlpha,
  compactNumber,
  hoverCrosshairPlugin,
  seriesColor,
  valueLabels,
} from "@/lib/sparkChart";
import { computeTypicalWeeksScale } from "@/lib/typicalWeeksScale";
import { useAppearance } from "@/theme/appearance";
import { ChartHoverCard, type ChartHoverCardOverlay } from "./ChartHoverCard";
import { ChartNoteLine } from "./ChartNoteLine";
import { ChartNoteList } from "./ChartNoteList";
import { noteLabel, notesInWeek, useChartNotes } from "./chartNotes";
import type { ChartTool } from "./ChartToolsMenu";
import { EmptyChart } from "./EmptyChart";
import { formatPriorLegendLabel } from "./programPerformanceHelpers";
import { recentChange, recentChangeSentence } from "./recentChange";
import { holidayLabel, holidaysInWeek } from "./usHolidays";
import { coverageLabel, periodEnd, weekCoverage } from "./weekCoverage";
import { WeekFocusLayer, type PlotArea } from "./WeekFocusLayer";
import {
  axisLabels,
  barValueLabels,
  partWeekFill,
  priorBarFill,
  priorBars,
  priorLine,
  unnamedMarks,
  weeklyBarLook,
} from "./weeklyPlotBars";
import {
  REFERENCE_GREY,
  weeklyPlotPlugins,
  whenBarsAreApart,
  type WeeklyPlotPluginOptions,
} from "./weeklyPlotPlugins";
import {
  alignPriorWeeks,
  averageWeek,
  formatStageValue,
  monthFacts,
  monthLabel,
  stageChartCopy,
  stageWeeks,
  weekLabel,
  type SalesWeek,
  type SampledWeek,
  type StageMetric,
  type StageMode,
  type StageNoun,
  type StageUnit,
  type StageWeek,
} from "./weeklyStageSeries";
import { WeekSheet, type WeekFact, type WeekSheetData } from "./WeekSheet";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`;
const NO_WEEKS: ReadonlyArray<SampledWeek> = [];
const NO_SALES: ReadonlyArray<SalesWeek> = [];
const NO_TOOLS: readonly ChartTool[] = [];
const ICON = { size: 13.5, strokeWidth: 1.75 } as const;

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "Nov 2 – 8, 2026" */
function spanText(start: string, end: string): string {
  const from = parseYmd(start);
  const to = parseYmd(end);
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const last = from.getMonth() === to.getMonth() ? String(to.getDate()) : day(to);
  return `${day(from)} – ${last}, ${to.getFullYear()}`;
}

function formatOverlay(
  value: number | null | undefined,
  metric: WeeklyOverlayMetric,
): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (metric === "conversion") return `${value.toFixed(1)}%`;
  return Number.isInteger(value) ? count(value) : value.toFixed(1);
}

export interface WeeklyPlotProps {
  tenantId: string;
  startDate: string;
  endDate: string;
  breakdown: { byWeek?: ReadonlyArray<SampledWeek> | null } | null;
  priorBreakdown?: { byWeek?: ReadonlyArray<SampledWeek> | null } | null;
  /** The same weeks' units and conversion, for those two measures. */
  salesWeeks?: ReadonlyArray<SalesWeek>;
  priorSalesWeeks?: ReadonlyArray<SalesWeek>;
  priorShortLabel?: string;
  /** The dates the prior bars cover. A week or month only partly inside them is left out. */
  priorDates?: { startDate: string; endDate: string } | null;
  metric: StageMetric;
  mode?: StageMode;
  /** What one bar is. Months use the same rows, starting on the first. */
  unit?: StageUnit;
  /** What one row of work is called here: demos, or events for field work. */
  noun?: StageNoun;
  /** Takes the one line under the chart. */
  note?: string | null;
  height?: number;
  plotClassName?: string;
  /** Optional second measure, drawn as its own chart under this one (never a second axis). */
  overlayMetric?: WeeklyOverlayMetric;
  weeklyUnitsSeries?: ReadonlyArray<WeeklySalesSeriesPoint>;
  /** Draw the average of full weeks and call out the best one. */
  showBenchmark?: boolean;
  /** Leave out the "Ask about this chart" link. */
  hideAskAboutChart?: boolean;
  /** The caller's chart options, listed first in the More menu. */
  menuTools?: readonly ChartTool[];
  /** See ChartBlock: the caller's title row, where the chart controls go. */
  toolsSlot?: HTMLElement | null;
  initialHoveredIndex?: number | null;
  initialSelectedWeekIndex?: number | null;
}

/** Names the bars and the lines over them. Bars alone are named by the title. */
const PlotLegend: React.FC<{
  priorName: string | null;
  /** The earlier weeks are bars of their own, not a line. */
  priorAsBars: boolean;
  average: string | null;
  unit: StageUnit;
}> = ({ priorName, priorAsBars, average, unit }) => (
  <div
    className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs leading-none shrink-0"
    style={{ color: "var(--spark-text-secondary)" }}
  >
    {priorName ? (
      <>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ background: "var(--spark-text)" }}
          />
          This period
        </span>
        <span className="inline-flex items-center gap-1.5">
          {priorAsBars ? (
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ background: priorBarFill() }}
            />
          ) : (
            <span
              aria-hidden="true"
              className="w-4 border-t-2 border-dashed"
              style={{ borderColor: REFERENCE_GREY }}
            />
          )}
          {priorName}
        </span>
      </>
    ) : null}
    {average ? (
      <span className="inline-flex items-center gap-1.5 tab-num">
        <span
          aria-hidden="true"
          className="w-4 border-t-2"
          style={{ borderColor: REFERENCE_GREY }}
        />
        Average full {unit} {average}
      </span>
    ) : null}
  </div>
);

/** One measure by week or month. Each bar shows its own, never a share or a trend. */
export const WeeklyPlot: React.FC<WeeklyPlotProps> = ({
  tenantId,
  startDate,
  endDate,
  breakdown,
  priorBreakdown = null,
  salesWeeks = NO_SALES,
  priorSalesWeeks = NO_SALES,
  priorShortLabel = "prior window",
  priorDates = null,
  metric,
  mode = "total",
  unit = "week",
  noun = "demo",
  note = null,
  height = 300,
  plotClassName = "h-[240px] sm:h-[320px]",
  overlayMetric = "none",
  weeklyUnitsSeries,
  showBenchmark = true,
  hideAskAboutChart = false,
  menuTools = NO_TOOLS,
  toolsSlot,
  initialHoveredIndex = null,
  initialSelectedWeekIndex = null,
}) => {
  const appearance = useAppearance();
  const { isAdmin } = useSparkRole();
  const [focusTypical, setFocusTypical] = useState(false);
  const [notesPanel, setNotesPanel] = useState<"list" | "add" | null>(null);
  const [plotArea, setPlotArea] = useState<PlotArea | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(initialHoveredIndex);
  const [hoveredXPct, setHoveredXPct] = useState(50);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | null>(
    initialSelectedWeekIndex,
  );
  const lastHoveredIndexRef = useRef<number | null>(initialHoveredIndex);
  const canvasCleanupRef = useRef<(() => void) | null>(null);
  const copy = stageChartCopy(metric, mode, noun, unit);

  const setHoveredIndexSafe = useCallback((next: number | null, xPct?: number) => {
    if (lastHoveredIndexRef.current === next) return;
    lastHoveredIndexRef.current = next;
    if (typeof xPct === "number" && Number.isFinite(xPct)) setHoveredXPct(xPct);
    setHoveredIndex(next);
  }, []);
  const resetHover = useCallback(() => setHoveredIndexSafe(null), [setHoveredIndexSafe]);

  const attachChartRef = useCallback(
    (instance: ChartJS<"bar", Array<number | null>, string> | null | undefined) => {
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
      const canvas = instance?.canvas;
      if (!canvas) return;
      canvas.addEventListener("mouseleave", resetHover);
      canvasCleanupRef.current = () => canvas.removeEventListener("mouseleave", resetHover);
    },
    [resetHover],
  );
  useEffect(() => () => canvasCleanupRef.current?.(), []);

  /* ── the weeks ── */

  const sampledWeeks = breakdown?.byWeek ?? NO_WEEKS;
  const weeks = useMemo(
    () => stageWeeks({ metric, mode, noun, sampledWeeks, salesWeeks }),
    [metric, mode, noun, sampledWeeks, salesWeeks],
  );
  const prior = useMemo(() => {
    if (!priorBreakdown) return null;
    const rows = stageWeeks({
      metric,
      mode,
      noun,
      sampledWeeks: priorBreakdown.byWeek ?? NO_WEEKS,
      salesWeeks: priorSalesWeeks,
    });
    const comparable = rows.map((row) =>
      priorDates &&
      weekCoverage(row.weekStart, priorDates.startDate, priorDates.endDate, new Date(), unit).partial
        ? {
            ...row,
            value: null,
            detail: null,
            gap: `Only part of ${unit === "week" ? "this week" : "it"} is in the prior dates`,
          }
        : row,
    );
    const aligned = alignPriorWeeks(weeks.length, comparable);
    return aligned.some((w) => (w?.value ?? 0) > 0) ? aligned : null;
  }, [priorBreakdown, priorSalesWeeks, priorDates, metric, mode, noun, unit, weeks.length]);
  const priorName = formatPriorLegendLabel(priorShortLabel);

  const thisPeriod = `This ${unit}`;
  const labels = useMemo(() => {
    if (unit === "week") return weeks.map((w) => weekLabel(w.weekStart));
    const years = new Set(weeks.map((w) => w.weekStart.slice(0, 4)));
    return weeks.map((w) => monthLabel(w.weekStart, years.size > 1));
  }, [weeks, unit]);
  const currentIdx = labels.indexOf(thisPeriod);
  const coverage = useMemo(
    () => weeks.map((w) => weekCoverage(w.weekStart, startDate, endDate, new Date(), unit)),
    [weeks, startDate, endDate, unit],
  );
  const isPartWeek = useCallback(
    (i: number): boolean => (currentIdx >= 0 && i >= currentIdx) || Boolean(coverage[i]?.partial),
    [coverage, currentIdx],
  );
  const look = useMemo(() => weeklyBarLook(weeks.length), [weeks.length]);
  /** With few weeks, a holiday is named under its week instead of by a dot. */
  const holidayNames = useMemo(
    () =>
      look.named && unit === "week"
        ? weeks.map((w) => holidaysInWeek(w.weekStart).map((holiday) => holiday.name))
        : null,
    [look, unit, weeks],
  );
  const chartNotes = useChartNotes(tenantId, weeks, unit);
  /** What each bar is marked with: a week's holidays, then the notes people wrote. */
  const weekMarks = useMemo(
    () =>
      weeks.map((w) => [
        ...(unit === "week" ? holidaysInWeek(w.weekStart).map(holidayLabel) : []),
        ...notesInWeek(chartNotes.notes, w.weekStart, unit).map(noteLabel),
      ]),
    [weeks, chartNotes.notes, unit],
  );
  /** The axis says the week is not over. Everything else still calls it "This week". */
  const axis = useMemo(
    () =>
      axisLabels({
        labels,
        current: currentIdx,
        holidays: holidayNames,
        slot: (plotArea?.width ?? 720) / Math.max(1, labels.length),
        chartUnit: unit,
      }),
    [labels, currentIdx, holidayNames, plotArea?.width, unit],
  );
  const dotted = useMemo(
    () => unnamedMarks(weekMarks, holidayNames, axis),
    [weekMarks, holidayNames, axis],
  );

  const values = useMemo(() => weeks.map((w) => w.value), [weeks]);
  const fullWeeks = useMemo(() => weeks.filter((_, i) => !isPartWeek(i)), [weeks, isPartWeek]);
  const nonZeroWeeks = values.filter((v) => v !== null && v > 0).length;
  const isSparseSeries = nonZeroWeeks > 0 && nonZeroWeeks <= 3;
  const show = useCallback((v: number) => formatStageValue(v, metric, mode), [metric, mode]);

  const spike = useMemo(
    () =>
      mode === "total" && metric !== "conversion"
        ? computeTypicalWeeksScale(
            values.map((v) => v ?? 0),
            labels,
          )
        : null,
    [mode, metric, values, labels],
  );
  const zoom = focusTypical ? spike : null;

  const overlay = useMemo(() => {
    const aligned = alignWeeklyOverlayValues(sampledWeeks, overlayMetric, weeklyUnitsSeries);
    if (!aligned || overlayMetric !== "sold") return aligned;
    // Blank and zero units are stored the same way: leave a gap, not a zero.
    return { ...aligned, values: aligned.values.map((v) => (v ? v : null)) };
  }, [sampledWeeks, overlayMetric, weeklyUnitsSeries]);

  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    resetHover();
    setSelectedWeekIndex(null);
  }, [weeks, prior, focusTypical, resetHover]);

  /* ── the drawing ── */

  const datasets = useMemo<ChartDataset<"bar" | "line", Array<number | null>>[]>(() => {
    void appearance;
    const ink = chartInk();
    const striped = partWeekFill(ink);
    const capped = (i: number) => zoom !== null && (values[i] ?? 0) > zoom.axisMax;
    const out: ChartDataset<"bar" | "line", Array<number | null>>[] = [
      {
        type: "bar",
        label: prior ? "This period" : copy.measure,
        data: zoom ? values.map((v) => (v === null ? null : Math.min(v, zoom.axisMax))) : values,
        backgroundColor: values.map((_, i) =>
          isPartWeek(i) ? striped : capped(i) ? colorWithAlpha(ink, 0.55) : ink,
        ),
        borderColor: values.map((_, i) => (isPartWeek(i) ? colorWithAlpha(ink, 0.7) : ink)),
        borderWidth: values.map((_, i) => (isPartWeek(i) ? 1 : 0)),
        maxBarThickness: look.maxBarThickness,
        borderRadius: 4,
        borderSkipped: "bottom",
        categoryPercentage: 0.72,
        barPercentage: prior && look.priorAsBars ? 0.92 : 0.88,
        order: 1,
      },
    ];
    if (prior) {
      const before = prior.map((w) => w?.value ?? null);
      out.push(
        look.priorAsBars
          ? priorBars({
              name: priorName,
              values: before,
              capAt: zoom?.axisMax ?? null,
              maxBarThickness: look.maxBarThickness,
            })
          : priorLine({ name: priorName, values: before }),
      );
    }
    return out;
  }, [values, prior, priorName, zoom, copy.measure, isPartWeek, look, appearance]);

  /** The average full week, when asked for and there are enough to average. */
  const average = useMemo(
    () =>
      showBenchmark && fullWeeks.filter((w) => w.value !== null).length >= 3
        ? averageWeek(fullWeeks, metric, mode) || null
        : null,
    [showBenchmark, fullWeeks, metric, mode],
  );

  const extras = useMemo<WeeklyPlotPluginOptions>(() => {
    const out: WeeklyPlotPluginOptions = {
      sparkWeekMarks: { marked: dotted.map((marks) => marks.length > 0) },
    };
    let peak = -1;
    if (average !== null) {
      const best = fullWeeks.reduce((a, b) => ((b.value ?? 0) > (a.value ?? 0) ? b : a));
      const bestIdx = weeks.indexOf(best);
      const callOut =
        !zoom &&
        !isSparseSeries &&
        bestIdx !== weeks.length - 1 &&
        (best.value ?? 0) > average * 1.15;
      if (callOut) peak = bestIdx;
      out.sparkBenchmark = {
        value: average,
        peakIndex: peak,
        peakLabel: `Peak ${show(best.value ?? 0)}`,
      };
    }
    if (zoom) {
      out.sparkCappedBars = {
        labels: values.map((v) => ((v ?? 0) > zoom.axisMax ? `↑ ${show(v ?? 0)}` : "")),
      };
    }
    if (look.named) {
      out.sparkBarValues = {
        labels: barValueLabels({ values, show, skip: peak, capAt: zoom?.axisMax ?? null }),
      };
    }
    if (currentIdx >= 0 && values[currentIdx] === null) {
      out.sparkEmptySlot = { index: currentIdx };
    }
    return out;
  }, [dotted, fullWeeks, weeks, values, average, zoom, isSparseSeries, show, look, currentIdx]);

  const barOptions = useMemo(() => {
    void appearance;
    const axisValue = (v: number) =>
      metric === "conversion"
        ? `${v}%`
        : v > 0 && v < 10 && !Number.isInteger(v)
          ? v.toFixed(1)
          : compactNumber(v);
    // The hover card is ours, so Chart.js only tracks the pointer.
    const base = chartOptions<"bar">({
      externalTooltip: false,
      format: axisValue,
    });
    const weekAt = (x: number | null, chart: ChartJS): number | null => {
      const { chartArea, scales } = chart;
      if (x === null || !chartArea || x < chartArea.left || x > chartArea.right) return null;
      const i = scales.x?.getValueForPixel(x);
      return typeof i === "number" && i >= 0 && i < labels.length ? i : null;
    };
    const y = base.scales?.y;
    const x = base.scales?.x;
    return {
      ...base,
      // A week without a bar still answers to the pointer.
      interaction: { ...base.interaction, includeInvisible: true },
      onHover: (event, _elements, chart) => {
        const i = event.type === "mouseout" ? null : weekAt(event.x, chart as ChartJS);
        chart.canvas.style.cursor = i === null ? "default" : "pointer";
        setHoveredIndexSafe(
          i,
          i === null ? undefined : (chart.scales.x.getPixelForValue(i) / chart.width) * 100,
        );
      },
      onClick: (event, _elements, chart) => {
        const i = weekAt(event.x, chart as ChartJS);
        if (i !== null) setSelectedWeekIndex(i);
      },
      layout: {
        padding: {
          top: zoom ? 30 : 24,
          right: 8,
          bottom: extras.sparkWeekMarks?.marked.some(Boolean) ? 10 : 0,
        },
      },
      plugins: {
        ...base.plugins,
        ...extras,
        tooltip: { ...base.plugins?.tooltip, enabled: false, external: () => {} },
      },
      scales: {
        ...base.scales,
        // The labels already leave room for each other.
        x: {
          ...x,
          ticks: { ...(x && "ticks" in x ? x.ticks : {}), autoSkip: false },
        },
        y: {
          ...y,
          ...(zoom ? { min: 0, max: zoom.axisMax } : {}),
          ticks: {
            ...(y && "ticks" in y ? y.ticks : {}),
            ...(zoom ? { stepSize: zoom.stepSize } : {}),
            ...(mode === "total" && metric !== "conversion" ? { precision: 0 } : {}),
          },
        },
      },
    } as ChartOptions<"bar">;
  }, [appearance, metric, mode, labels.length, zoom, extras, setHoveredIndexSafe]);

  const plugins = useMemo(
    () => [
      // Few bars print every figure (see sparkBarValues).
      ...(look.named
        ? []
        : isSparseSeries
          ? [valueLabels("nonzero", show) as Plugin<"bar">]
          : [whenBarsAreApart(valueLabels("last", show) as Plugin<"bar">)]),
      hoverCrosshairPlugin as unknown as Plugin<"bar">,
      ...weeklyPlotPlugins,
      {
        id: "sparkPlotArea",
        afterLayout(chart: ChartJS) {
          const { left, top, width, height: tall } = chart.chartArea;
          setPlotArea((was) =>
            was && was.left === left && was.top === top && was.width === width && was.height === tall
              ? was
              : { left, top, width, height: tall },
          );
        },
      } as Plugin<"bar">,
    ],
    [isSparseSeries, show, look],
  );

  const companion = useMemo(() => {
    void appearance;
    if (!overlay) return null;
    const fill = seriesColor(0);
    const base = chartOptions<"bar">({
      format: (v) => (overlay.isPercent ? `${v}%` : compactNumber(v)),
    });
    const y = base.scales?.y;
    return {
      data: {
        labels,
        datasets: [
          {
            type: "bar" as const,
            label: overlay.label,
            data: overlay.values,
            backgroundColor: overlay.values.map((_, i) => (isPartWeek(i) ? partWeekFill(fill) : fill)),
            maxBarThickness: 36,
            borderRadius: 4,
            borderSkipped: "bottom" as const,
            categoryPercentage: 0.72,
            barPercentage: 0.88,
          },
        ],
      },
      options: {
        ...base,
        scales: {
          ...base.scales,
          y: { ...y, ticks: { ...(y && "ticks" in y ? y.ticks : {}), maxTicksLimit: 4 } },
        },
      } as ChartOptions<"bar">,
      plugins: [
        valueLabels("last", (v) => (overlay.isPercent ? `${v.toFixed(1)}%` : compactNumber(v))),
      ] as Plugin<"bar">[],
    };
  }, [overlay, labels, isPartWeek, appearance]);

  /* ── the words ── */

  /** "Week of Nov 2", "November 2026", or the one still in progress. */
  const nameOf = (weekStart: string): string => {
    const label = unit === "week" ? weekLabel(weekStart) : monthLabel(weekStart, true);
    if (label === thisPeriod) return label;
    return unit === "week" ? `Week of ${label}` : label;
  };
  /** The one it is compared with: the same place in the prior period, or the one before. */
  const comparedWith = (i: number): { name: string; week: StageWeek } | null => {
    if (prior) {
      const before = prior[i];
      return before
        ? {
            name: `Prior period, ${nameOf(before.weekStart).replace(/^Week/, "week")}`,
            week: before,
          }
        : null;
    }
    return i > 0 && !isPartWeek(i - 1) ? { name: `Previous ${unit}`, week: weeks[i - 1] } : null;
  };
  const say = (week: StageWeek) => (week.value === null ? (week.gap ?? "") : show(week.value));
  const overlayAt = (i: number): ChartHoverCardOverlay | null => {
    if (!overlay) return null;
    const before = formatOverlay(overlay.values[i - 1], overlayMetric);
    return {
      label: overlay.label,
      value:
        formatOverlay(overlay.values[i], overlayMetric) ??
        (overlayMetric === "sold" || overlayMetric === "conversion" ? "No units recorded" : "—"),
      priorText: before ? `was ${before}` : null,
      color: seriesColor(0),
    };
  };

  const announce = (i: number): string => {
    const week = weeks[i];
    const against = comparedWith(i);
    const amount =
      week.value === null
        ? week.gap
        : metric === "sampled" && mode === "total"
          ? `${show(week.value)} sampled`
          : `${copy.measure} ${show(week.value)}`;
    return [
      i === currentIdx ? `${thisPeriod}, in progress` : nameOf(week.weekStart),
      amount,
      week.detail,
      against ? `${against.name}: ${say(against.week)}` : null,
      coverage[i]?.partial ? `Covers ${coverageLabel(coverage[i])} only` : null,
      ...weekMarks[i],
    ]
      .filter(Boolean)
      .join(". ");
  };

  const sheet = (i: number): WeekSheetData => {
    const week = weeks[i];
    const end = periodEnd(week.weekStart, unit);
    const against = comparedWith(i);
    const sampled = sampledWeeks.find((w) => w.weekStart === week.weekStart);
    const extra = overlayAt(i);
    const facts: Array<WeekFact | null> = [
      { label: copy.measure, value: say(week), detail: week.detail },
      against ? { label: against.name, value: say(against.week), detail: against.week.detail } : null,
      metric !== "events" && sampled
        ? {
            label: noun === "event" ? "Field events" : "Events run",
            value: count(sampled.approvedEvents),
            detail: plural(sampled.approvedRecaps, "approved recap"),
          }
        : null,
      metric !== "sampled" && sampled
        ? {
            label: "Consumers sampled",
            value: sampled.recaps > 0 ? count(sampled.consumers) : "No sample count recorded",
          }
        : null,
      extra ? { label: extra.label, value: extra.value, detail: extra.priorText } : null,
    ];
    return {
      title:
        unit === "month"
          ? nameOf(week.weekStart)
          : `${i === currentIdx ? thisPeriod : "Week"}, ${spanText(week.weekStart, end)}`,
      unit,
      inProgress: i === currentIdx,
      facts: facts.filter((f): f is WeekFact => f !== null),
      context: [
        ...(coverage[i]?.partial ? [`Covers ${coverageLabel(coverage[i])} only.`] : []),
        ...weekMarks[i],
      ],
      recapsHref: `/recaps/list?from=${encodeURIComponent(week.weekStart)}&to=${encodeURIComponent(end)}&status=approved`,
    };
  };

  const change = useMemo(
    () =>
      metric === "sampled" && unit === "week"
        ? recentChange(sampledWeeks.filter((_, i) => !isPartWeek(i)))
        : null,
    [metric, unit, sampledWeeks, isPartWeek],
  );
  const partWeekText = values.some((v, i) => v !== null && isPartWeek(i))
    ? `Striped bars cover part of a ${unit}.`
    : null;
  const months = unit === "month" ? monthFacts(weeks, isPartWeek, metric, mode) : null;
  const line =
    note ||
    (zoom
      ? `Axis stops at ${count(zoom.axisMax)}. ${zoom.peakLabel === thisPeriod || unit === "month" ? zoom.peakLabel : `The week of ${zoom.peakLabel}`} reached ${count(zoom.max)}.`
      : null) ||
    (change ? recentChangeSentence(change, noun) : null) ||
    [months, partWeekText].filter(Boolean).join(" ") ||
    null;

  const handleModeChange = useCallback(
    (next: "chart" | "table") => {
      if (next === "table") resetHover();
    },
    [resetHover],
  );

  if (!breakdown) {
    return (
      <EmptyChart title={copy.title} hideTitle={toolsSlot !== undefined}>
        This chart could not load.
      </EmptyChart>
    );
  }
  if (nonZeroWeeks === 0) {
    return (
      <EmptyChart title={copy.title} hideTitle={toolsSlot !== undefined}>
        {copy.empty}
      </EmptyChart>
    );
  }

  const tools: ChartTool[] = [
    ...menuTools,
    ...(spike
      ? [
          {
            key: "typical",
            label: `Focus on typical ${unit}s`,
            icon: <Minimize2 {...ICON} />,
            onSelect: () => setFocusTypical((v) => !v),
            checked: focusTypical,
          },
        ]
      : []),
    ...(isAdmin && tenantId
      ? [
          {
            key: "note",
            label: "Add a note",
            icon: <StickyNote {...ICON} />,
            onSelect: () => setNotesPanel("add"),
          },
        ]
      : []),
  ];

  const unitsColumns = mode === "perDemo" ? ["Total", noun === "event" ? "Events" : "Demos"] : [noun === "event" ? "Events" : "Demos", `Per ${noun}`];
  const extraColumns =
    metric === "conversion"
      ? ["Units sold", "Counted for conversion"]
      : metric === "events"
        ? []
        : unitsColumns;
  const extraCells = (w: StageWeek) =>
    metric === "conversion"
      ? [w.total, w.base]
      : metric === "events"
        ? []
        : mode === "perDemo"
          ? [w.total, w.events]
          : [w.events, w.perDemo];
  const tableRows = weeks.map((w, i) => ({
    label: labels[i],
    value: w.value === null ? "" : metric === "conversion" ? show(w.value) : w.value,
    emptyNote: w.gap,
    secondary: prior
      ? prior[i]?.value == null
        ? null
        : metric === "conversion"
          ? show(prior[i].value)
          : prior[i].value
      : formatOverlay(overlay?.values[i], overlayMetric),
    extra: extraCells(w),
  }));
  const against = hoveredIndex === null ? null : comparedWith(hoveredIndex);
  const hovered = hoveredIndex === null ? null : (weeks[hoveredIndex] ?? null);
  const best = Math.max(0, ...values.map((v) => v ?? 0));

  return (
    <div className="flex flex-col gap-2">
      <ChartBlock
        title={copy.title}
        height={height}
        plotClassName={plotClassName}
        categoryHeader={unit === "month" ? "Month" : "Week"}
        valueHeader={copy.measure}
        secondaryHeader={prior ? priorName : overlay?.label}
        tableRows={tableRows}
        extraColumns={extraColumns}
        tableStats={false}
        onModeChange={handleModeChange}
        onPlotMouseLeave={resetHover}
        menuTools={tools}
        toolsSlot={toolsSlot}
      >
        <div className="relative h-full w-full flex flex-col">
          {prior || average !== null ? (
            <PlotLegend
              priorName={prior ? priorName : null}
              priorAsBars={look.priorAsBars}
              average={average === null ? null : show(average)}
              unit={unit}
            />
          ) : null}
          {hovered && hoveredIndex !== null ? (
            <ChartHoverCard
              data={{
                title: nameOf(hovered.weekStart),
                isProvisional: hoveredIndex === currentIdx,
                currentFormatted: say(hovered),
                priorColumnLabel: against ? (prior ? "Prior" : against.name) : null,
                priorFormatted: against ? say(against.week) : null,
              }}
              emptyNote={hovered.gap}
              detail={hovered.detail}
              overlay={overlayAt(hoveredIndex)}
              coverage={coverage[hoveredIndex]?.partial ? coverageLabel(coverage[hoveredIndex]) : null}
              holiday={weekMarks[hoveredIndex].join("; ")}
              xPct={hoveredXPct}
            />
          ) : null}
          <div className="relative w-full flex-1 min-h-0">
            <Suspense fallback={null}>
              <LazyBarCanvas
                ref={attachChartRef}
                key={`${appearance}-${metric}-${mode}-${isSparseSeries}-${look.priorAsBars}-${look.named}`}
                aria-label={`${copy.title}: ${weeks.length} ${unit}s, highest ${show(best)}`}
                data={{
                  labels: axis,
                  datasets: datasets as unknown as ChartDataset<"bar", Array<number | null>>[],
                }}
                options={barOptions}
                plugins={plugins}
              />
            </Suspense>
            <WeekFocusLayer
              title={copy.title}
              labels={weeks.map((_, i) => announce(i))}
              unit={unit}
              area={plotArea}
              onFocusWeek={(i) =>
                setHoveredIndexSafe(i, i === null ? undefined : ((i + 0.5) / weeks.length) * 100)
              }
              onOpenWeek={setSelectedWeekIndex}
            />
          </div>
        </div>
      </ChartBlock>
      {selectedWeekIndex !== null && weeks[selectedWeekIndex] ? (
        <WeekSheet week={sheet(selectedWeekIndex)} onClose={() => setSelectedWeekIndex(null)} />
      ) : null}
      {companion && overlay ? (
        <figure className="m-0 pt-2" data-testid="weekly-companion-chart">
          <figcaption
            className="text-xs font-semibold mb-1"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {overlay.label} per week
          </figcaption>
          <div className="relative w-full" style={{ height: 132 }}>
            <Suspense fallback={null}>
              <LazyBarCanvas
                key={`${appearance}-companion-${overlayMetric}`}
                aria-label={`${overlay.label} per week: ${weeks.length} weeks`}
                {...companion}
              />
            </Suspense>
          </div>
        </figure>
      ) : null}
      <ChartNoteLine
        text={line}
        partWeekKey={partWeekText !== null && Boolean(line?.endsWith(partWeekText))}
        noteCount={chartNotes.notes.length}
        notesOpen={notesPanel !== null}
        onToggleNotes={() => setNotesPanel((v) => (v ? null : "list"))}
      >
        {hideAskAboutChart || metric !== "sampled" || mode === "perDemo" ? null : (
          <AskAboutChart
            tenantId={tenantId}
            chart="consumers_by_week"
            startDate={startDate}
            endDate={endDate}
            title={copy.title}
          />
        )}
      </ChartNoteLine>
      {notesPanel ? (
        <ChartNoteList
          key={notesPanel}
          tenantId={tenantId}
          defaultDate={endDate}
          startAdding={notesPanel === "add"}
          onCancel={() => setNotesPanel(chartNotes.notes.length > 0 ? "list" : null)}
          {...chartNotes}
        />
      ) : null}
      {dotted.some((marks) => marks.length > 0) ? (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Dots mark: {dotted.flat().join("; ")}
        </p>
      ) : null}
    </div>
  );
};
