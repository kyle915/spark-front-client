import type { Chart, Plugin } from "chart.js";
import { chartInk, chartSurface } from "@/lib/sparkChart";

/** Reference lines over the bars: a grey that shows on ink, off-white and both cards. */
export const REFERENCE_GREY = "#85877f";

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
}

const option = <K extends keyof WeeklyPlotPluginOptions>(
  chart: Chart,
  key: K,
): WeeklyPlotPluginOptions[K] =>
  (chart.config.options?.plugins as WeeklyPlotPluginOptions | undefined)?.[key];

function pill(chart: Chart, text: string, x: number, y: number): void {
  const { ctx, chartArea } = chart;
  ctx.font = "600 12px 'Space Grotesk', system-ui, sans-serif";
  const width = Math.ceil(ctx.measureText(text).width) + 12;
  const left = Math.min(
    Math.max(x - width / 2, chartArea.left + 2),
    chartArea.right - width - 2,
  );
  ctx.beginPath();
  ctx.roundRect(left, y, width, 20, 6);
  ctx.fillStyle = chartInk();
  ctx.fill();
  ctx.fillStyle = chartSurface();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + width / 2, y + 10.5);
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
    if (peak) pill(chart, mark.peakLabel, peak.x, Math.max(2, peak.y - 28));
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
        pill(chart, capped.labels[i], bar.x, Math.max(2, chart.chartArea.top - 24));
      }
    });
    chart.ctx.restore();
  },
};

export const weeklyPlotPlugins: Plugin<"bar">[] = [benchmark, cappedBars, weekMarks];

/** A label over one bar sits on its neighbours when the bars are close. */
export const whenBarsAreApart = (labels: Plugin<"bar">): Plugin<"bar"> => ({
  id: labels.id,
  afterDatasetsDraw(chart, args, options, cancelable) {
    if (chart.chartArea.width / (chart.data.labels?.length || 1) >= 28) {
      labels.afterDatasetsDraw?.(chart, args, options, cancelable);
    }
  },
});
