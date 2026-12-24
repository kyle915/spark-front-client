import { useMemo, useState } from "react";
import "@/lib/sparkChartRegister";
import type { Chart as ChartJS, ChartOptions, Plugin, Scale } from "chart.js";
import { Bar } from "react-chartjs-2";
import { labelsEveryRow, wrapWords } from "@/lib/chartRows";
import {
  barSeries,
  chartInk,
  chartOptions,
  chartQuiet,
  colorWithAlpha,
  valueLabels,
} from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import { axisLabels, partWeekFill } from "./weeklyPlotBars";

const everyValue = valueLabels("all");

/** The names get at most half the chart. Where that is narrow, a long one takes a second line. */
function rowName(this: Scale, value: string | number) {
  const name = this.getLabelForValue(Number(value));
  const room = (this.chart.width - 44) / 2 - 12;
  if (room <= 0) return name;
  this.ctx.save();
  this.ctx.font = "12px Geist, system-ui, sans-serif";
  const lines = wrapWords(name, (line) => this.ctx.measureText(line).width <= room);
  this.ctx.restore();
  return lines;
}

const rankedOptions = (): ChartOptions<"bar"> => {
  const base = chartOptions<"bar">({ horizontal: true });
  const y = base.scales?.y;
  return {
    ...base,
    scales: { ...base.scales, y: { ...y, ticks: { ...y?.ticks, callback: rowName } } },
  } as ChartOptions<"bar">;
};

export function LazyRankedBars({
  label,
  rows,
}: {
  label: string;
  rows: ReadonlyArray<{ label: string; value: number }>;
}) {
  useAppearance();
  return (
    <Bar
      data={{
        labels: rows.map((r) => r.label),
        datasets: [
          barSeries({
            label,
            data: rows.map((r) => r.value),
            horizontal: true,
          }),
        ],
      }}
      options={rankedOptions()}
      plugins={labelsEveryRow(rows.length) ? [everyValue] : []}
    />
  );
}

/** Requests by week, drawn like the main weekly chart: a week only partly counted is striped. */
export function LazyEventsPerWeekBar({
  labels,
  values,
  partWeeks,
  current,
  hoveredIndex,
  selectedIndex = null,
  onHoverIndex,
  onSelectWeek,
  attachBarRef,
}: {
  labels: string[];
  values: number[];
  /** The weeks with days outside the dates, or still to come. */
  partWeeks: ReadonlyArray<boolean>;
  /** The week in progress, or -1. */
  current: number;
  hoveredIndex: number | null;
  selectedIndex?: number | null;
  onHoverIndex: (idx: number | null) => void;
  onSelectWeek?: (idx: number, label: string, value: number) => void;
  attachBarRef: (
    instance: ChartJS<"bar", number[], string> | null | undefined,
  ) => void;
}) {
  const appearance = useAppearance();
  const activeIndex = hoveredIndex ?? selectedIndex;
  const [plotWidth, setPlotWidth] = useState(720);
  const plugins = useMemo<Plugin<"bar">[]>(
    () => [
      { id: "sparkPlotWidth", afterLayout: (chart) => setPlotWidth(chart.chartArea.width) },
    ],
    [],
  );
  const data = useMemo(() => {
    void appearance;
    const ink = chartInk();
    const quiet = chartQuiet();
    const striped = partWeekFill(ink);
    const baseSeries = barSeries({ label: "Requests created", data: values });
    return {
      labels: axisLabels({
        labels,
        current,
        holidays: null,
        slot: plotWidth / Math.max(1, labels.length),
        chartUnit: "week",
      }) as string[],
      datasets: [
        {
          ...baseSeries,
          // As wide as a bar of the main chart.
          maxBarThickness: 36,
          data: values,
          backgroundColor: values.map((_, idx) =>
            activeIndex !== null && idx !== activeIndex ? quiet : partWeeks[idx] ? striped : ink,
          ),
          borderColor: values.map((_, idx) => (partWeeks[idx] ? colorWithAlpha(ink, 0.7) : ink)),
          borderWidth: values.map((_, idx) => (partWeeks[idx] ? 1 : 0)),
        },
      ],
    };
  }, [labels, values, partWeeks, current, plotWidth, activeIndex, appearance]);

  const options = useMemo<ChartOptions<"bar">>(() => {
    void appearance;
    // RequestsPerWeekCard pairs this chart with <ChartHeadlineMetric> scrub readout;
    // suppress the floating tooltip so it never overlaps the active scrubbed bar.
    const base = chartOptions<"bar">({ externalTooltip: false });
    return {
      ...base,
      plugins: {
        ...base.plugins,
        tooltip: {
          ...base.plugins?.tooltip,
          enabled: false,
          external: () => {},
        },
      },
      // The labels already leave room for each other.
      scales: {
        ...base.scales,
        x: {
          ...base.scales?.x,
          ticks: { ...(base.scales?.x?.ticks ?? {}), autoSkip: false },
        },
      } as ChartOptions<"bar">["scales"],
      onHover: (event, elements, chart) => {
        if (chart?.canvas) {
          chart.canvas.style.cursor = elements.length > 0 ? "pointer" : "default";
        }
        if (event.type === "mouseout" || elements.length === 0) {
          onHoverIndex(null);
          return;
        }
        const idx = elements[0]?.index;
        onHoverIndex(typeof idx === "number" ? idx : null);
      },
      onClick: (_event, elements) => {
        const idx = elements[0]?.index;
        if (typeof idx === "number" && idx >= 0 && idx < labels.length) {
          onSelectWeek?.(idx, labels[idx] ?? "", values[idx] ?? 0);
        }
      },
    };
  }, [appearance, onHoverIndex, onSelectWeek, labels, values]);

  return <Bar ref={attachBarRef} data={data} options={options} plugins={plugins} />;
}
