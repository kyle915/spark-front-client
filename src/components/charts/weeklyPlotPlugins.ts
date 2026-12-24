import type { Chart, Plugin } from "chart.js";
import { chartInk, chartSurface, chartText } from "@/lib/sparkChart";

/** Reference lines over the bars: a grey that shows on ink, off-white and both cards. */
export const REFERENCE_GREY = "#7b8488";

/**
 * Canvas extras for the weekly chart. Each reads its own block of
 * `options.plugins`, so new data reaches it with a normal chart update.
 */
export interface WeeklyPlotPluginOptions {
  /** Weeks with a holiday or a note: a dot under the week's label. */
  sparkWeekMarks?: { marked: boolean[] };
  /** The average of full weeks, and the best week when it stands out. */
  sparkBenchmark?: { value: number; peakIndex: number; peakLabel: string };
  /** Bars taller than a zoomed-in axis, with the figure they really reached. */
  sparkCappedBars?: { labels: string[] };
  /** The figure over each bar, when there are few enough to print them all. */
  sparkBarValues?: { labels: string[] };
  /** The week in progress with nothing recorded yet: a place for a bar, not a zero. */
  sparkEmptySlot?: { index: number };
}

const option = <K extends keyof WeeklyPlotPluginOptions>(
  chart: Chart,
  key: K,
): WeeklyPlotPluginOptions[K] =>
  (chart.config.options?.plugins as WeeklyPlotPluginOptions | undefined)?.[key];

/** Plain words over a bar, with the page's own colour around them so a line never crosses a letter. */
function words(chart: Chart, text: string, x: number, bottom: number): void {
  const { ctx, chartArea } = chart;
  ctx.font = "600 12px 'Geist', system-ui, sans-serif";
  const half = ctx.measureText(text).width / 2;
  const at = Math.min(Math.max(x, chartArea.left + half + 2), chartArea.right - half - 2);
  ctx.fillStyle = chartText();
  ctx.strokeStyle = chartSurface();
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.strokeText(text, at, bottom);
  ctx.fillText(text, at, bottom);
}

const weekMarks: Plugin<"bar"> = {
  id: "sparkWeekMarks",
  afterDatasetsDraw(chart) {
    const marks = option(chart, "sparkWeekMarks");
    if (!marks) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = chartInk();
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      if (!marks.marked[i]) return;
      ctx.beginPath();
      ctx.arc(bar.x, chart.height - 4, 3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  },
};

const benchmark: Plugin<"bar"> = {
  id: "sparkBenchmark",
  afterDatasetsDraw(chart) {
    const mark = option(chart, "sparkBenchmark");
    const { ctx, chartArea } = chart;
    const y = mark ? chart.scales.y?.getPixelForValue(mark.value) : undefined;
    if (!mark || y === undefined) return;
    ctx.save();
    if (y >= chartArea.top + 8 && y <= chartArea.bottom - 8) {
      // Solid, so it is not taken for the dashed prior period. Its figure is in
      // the legend: a label here would cover the bars.
      ctx.strokeStyle = REFERENCE_GREY;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
    }
    const peak = chart.getDatasetMeta(0).data[mark.peakIndex];
    if (peak) words(chart, mark.peakLabel, peak.x, Math.max(16, peak.y - 6));
    ctx.restore();
  },
};

const cappedBars: Plugin<"bar"> = {
  id: "sparkCappedBars",
  afterDatasetsDraw(chart) {
    const capped = option(chart, "sparkCappedBars");
    if (!capped) return;
    chart.ctx.save();
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      if (capped.labels[i]) {
        words(chart, capped.labels[i], bar.x, Math.max(16, chart.chartArea.top - 6));
      }
    });
    chart.ctx.restore();
  },
};

const barValues: Plugin<"bar"> = {
  id: "sparkBarValues",
  afterDatasetsDraw(chart) {
    const printed = option(chart, "sparkBarValues");
    if (!printed) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = "600 12px 'Geist', system-ui, sans-serif";
    ctx.fillStyle = chartText();
    ctx.strokeStyle = chartSurface();
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    // The latest first: on a phone, a long figure with no room beside it is left
    // out whole. The week still says it when touched, and so does the table.
    let taken: { left: number; y: number } | null = null;
    for (let i = printed.labels.length - 1; i >= 0; i -= 1) {
      const text = printed.labels[i];
      const bar = chart.getDatasetMeta(0).data[i];
      if (!text || !bar) continue;
      const half = ctx.measureText(text).width / 2;
      const x = Math.min(Math.max(bar.x, half + 2), chart.width - half - 2);
      if (taken && x + half + 3 > taken.left && Math.abs(bar.y - taken.y) < 14) continue;
      taken = { left: x - half, y: bar.y };
      // Clear of a taller bar right beside it.
      ctx.strokeText(text, x, bar.y - 6);
      ctx.fillText(text, x, bar.y - 6);
    }
    ctx.restore();
  },
};

const SLOT_HEIGHT = 28;

const emptySlot: Plugin<"bar"> = {
  id: "sparkEmptySlot",
  afterDatasetsDraw(chart) {
    const slot = option(chart, "sparkEmptySlot");
    const bar = slot ? chart.getDatasetMeta(0).data[slot.index] : undefined;
    if (!bar) return;
    const { ctx, chartArea } = chart;
    const width = (bar as unknown as { width?: number }).width || 36;
    ctx.save();
    ctx.strokeStyle = REFERENCE_GREY;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.roundRect(bar.x - width / 2 + 0.5, chartArea.bottom - SLOT_HEIGHT, width - 1, SLOT_HEIGHT, [4, 4, 0, 0]);
    ctx.stroke();
    ctx.restore();
  },
};

export const weeklyPlotPlugins: Plugin<"bar">[] = [
  emptySlot,
  barValues,
  benchmark,
  cappedBars,
  weekMarks,
];

/** A label over one bar sits on its neighbours when the bars are close. */
export const whenBarsAreApart = (labels: Plugin<"bar">): Plugin<"bar"> => ({
  id: labels.id,
  afterDatasetsDraw(chart, args, options, cancelable) {
    if (chart.chartArea.width / (chart.data.labels?.length || 1) >= 28) {
      labels.afterDatasetsDraw?.(chart, args, options, cancelable);
    }
  },
});
