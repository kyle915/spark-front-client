import type { Chart, ChartDataset, ChartOptions, Plugin } from "chart.js";
import { inkRgba } from "@/theme/chartInk";
import { readAppearance } from "@/theme/appearance";

/**
 * The one chart style for Spark.
 *
 * Most Spark charts tell one story (consumers sampled over time, top stores),
 * so the default is a single ink colour with the accent saved for the one
 * mark that matters. Colour is added only when several series must be told
 * apart, and then from a short fixed list that has been checked for
 * colour-blind separation and contrast in both appearances.
 *
 * Rules every chart built here follows:
 * - one y-scale per chart (two measures on different scales are two charts)
 * - thin bars (24px at most) with a rounded data end, 2px lines
 * - solid hairline gridlines, no axis line, labels in text colours
 * - no legend for a single series: the title says what it is
 * - orange is never a series colour; it means "needs someone"
 */

const light = (): boolean => readAppearance() === "light";

/** The single-series colour: ink in light mode, off-white in dark. */
export const chartInk = (): string => (light() ? "#14160f" : "#f2f3ee");

/** Context marks: the bars that are not the point, last period's line. */
export const chartQuiet = (): string => inkRgba(light() ? 0.22 : 0.28);

/** Text on a chart. Never the series colour. */
export const chartText = (): string => inkRgba(0.78);
export const chartTextMuted = (): string => inkRgba(0.6);
export const chartGrid = (): string => inkRgba(light() ? 0.08 : 0.1);

/** The card a chart sits on, for the 2px gap between touching marks. */
export const chartSurface = (): string => (light() ? "#ffffff" : "#141416");

/**
 * Series colours, in a fixed order, for when 2 to 4 series must be told
 * apart. Blue, yellow, violet, aqua: validated with the dataviz skill's
 * `validate_palette.js` (adjacent pairs, light on #ffffff and dark on
 * #141416): colour-blind separation >= 17 in both, normal-vision >= 24.
 * Yellow and aqua sit under 3:1 on white, so a multi-series chart always
 * carries a legend and a tooltip. Colour follows the series, never its rank.
 */
const SERIES_LIGHT = ["#2a78d6", "#eda100", "#6250d6", "#1baf7a"] as const;
const SERIES_DARK = ["#3987e5", "#c98500", "#9085e9", "#199e70"] as const;
export const MAX_SERIES = SERIES_LIGHT.length;

export const seriesColor = (index: number): string => {
  const list = light() ? SERIES_LIGHT : SERIES_DARK;
  // A fifth series is never a generated colour: the caller folds the tail
  // into "Other" (see foldToOther). Anything past the list is drawn quiet.
  return index >= 0 && index < list.length ? list[index] : chartQuiet();
};

/** "1,284" under ten thousand, "12.9K" / "4.2M" above. */
export const compactNumber = (value: number): string => {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs < 10_000) return Math.round(value).toLocaleString("en-US");
  const units: Array<[number, string]> = [
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const scaled = value / size;
      const text = Math.abs(scaled) >= 100 ? scaled.toFixed(0) : scaled.toFixed(1);
      return `${text.replace(/\.0$/, "")}${suffix}`;
    }
  }
  return String(value);
};

/** A percent as people read it: "12.5%", "40%". For rates, never counts. */
export const percentLabel = (value: number): string =>
  Number.isFinite(value) ? `${Number(value.toFixed(1))}%` : "";

/** Keep the largest `keep` rows and fold the rest into one "Other" row. */
export function foldToOther<T extends { label: string; value: number }>(
  rows: readonly T[],
  keep: number,
): Array<{ label: string; value: number }> {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  if (sorted.length <= keep) return sorted.map(({ label, value }) => ({ label, value }));
  const head = sorted.slice(0, keep).map(({ label, value }) => ({ label, value }));
  const rest = sorted.slice(keep).reduce((sum, row) => sum + row.value, 0);
  return rest > 0 ? [...head, { label: "Other", value: rest }] : head;
}

/** Which bar to draw in full ink when none is named: the largest. */
export const peakIndex = (values: readonly number[]): number => {
  let best = -1;
  values.forEach((v, i) => {
    if (Number.isFinite(v) && (best < 0 || v > values[best])) best = i;
  });
  return best;
};

type BarOpts = {
  label: string;
  data: number[];
  /** Index drawn in full ink; the rest are quiet. Omit to ink every bar. */
  emphasis?: number;
  /**
   * Indexes drawn quiet while the rest stay ink: rows that are context, not
   * a ranked item ("Other", "No store recorded"). Ignored with `emphasis`.
   */
  quiet?: readonly number[];
  /** Fixed colour for one of several series (see seriesColor). */
  color?: string;
  horizontal?: boolean;
};

/** One series of thin bars with a rounded data end. */
export function barSeries({
  label,
  data,
  emphasis,
  quiet,
  color,
  horizontal = false,
}: BarOpts): ChartDataset<"bar", number[]> {
  const ink = color ?? chartInk();
  const inked = (i: number): boolean =>
    emphasis === undefined ? !quiet?.includes(i) : i === emphasis;
  return {
    label,
    data,
    backgroundColor:
      emphasis === undefined && !quiet?.length
        ? ink
        : data.map((_, i) => (inked(i) ? ink : chartQuiet())),
    borderWidth: 0,
    maxBarThickness: 24,
    // Rounded at the value, square where it meets the baseline.
    borderRadius: 4,
    borderSkipped: horizontal ? "left" : "bottom",
    categoryPercentage: 0.72,
    barPercentage: 0.9,
  };
}

/** Converts a hex or rgb/rgba color string to rgba(r, g, b, alpha). */
export function colorWithAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
  const raw = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
  if (hex) {
    const body = hex[1];
    const full =
      body.length === 3
        ? `${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`
        : body;
    const r = Number.parseInt(full.slice(0, 2), 16);
    const g = Number.parseInt(full.slice(2, 4), 16);
    const b = Number.parseInt(full.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(raw);
  if (rgb) {
    return `rgba(${Number(rgb[1])}, ${Number(rgb[2])}, ${Number(rgb[3])}, ${clamped})`;
  }
  return inkRgba(clamped);
}

export interface LineAreaGradientContext {
  chart?: {
    ctx?: Pick<CanvasRenderingContext2D, "createLinearGradient">;
    chartArea?: { top: number; bottom: number };
  };
}

/**
 * Scriptable vertical linear gradient for line/area charts:
 * fades from `topOpacity` (default 12%) at the top of the plot area to 0% at the baseline.
 */
export function verticalAreaGradient(
  strokeColor?: string,
  topOpacity = 0.12,
): (ctx: LineAreaGradientContext) => string | CanvasGradient {
  return (ctx: LineAreaGradientContext) => {
    const stroke = strokeColor ?? chartInk();
    const fallback = colorWithAlpha(stroke, topOpacity);
    const chart = ctx?.chart;
    const canvasCtx = chart?.ctx;
    const area = chart?.chartArea;
    if (
      !canvasCtx ||
      typeof canvasCtx.createLinearGradient !== "function" ||
      !area ||
      !Number.isFinite(area.top) ||
      !Number.isFinite(area.bottom) ||
      area.bottom <= area.top
    ) {
      return fallback;
    }
    const gradient = canvasCtx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, colorWithAlpha(stroke, topOpacity));
    gradient.addColorStop(1, colorWithAlpha(stroke, 0));
    return gradient;
  };
}

export interface HoverComparisonCardData {
  title: string;
  isProvisional: boolean;
  currentFormatted: string;
  priorColumnLabel: string;
  priorFormatted: string;
  varianceFormatted: string;
  varianceDeltaAbs: string | null;
  direction: "up" | "down" | "flat" | "none";
}

/**
 * Builds structured Current | Prior | Variance column data for HTML hover cards.
 * Never emits NaN or Infinity.
 */
export function buildHoverComparisonCardData(opts: {
  label: string;
  current: number;
  prior?: number | null;
  priorLabel?: string;
  format?: (value: number) => string;
  isProvisional?: boolean;
  nonAdditive?: boolean;
}): HoverComparisonCardData {
  const {
    label,
    current,
    prior = null,
    priorLabel = "Prior",
    format = compactNumber,
    isProvisional = false,
  } = opts;
  const safeCurrent = Number.isFinite(current) ? current : 0;
  const currentFormatted = format(safeCurrent) || "0";

  if (prior == null || !Number.isFinite(prior)) {
    return {
      title: label,
      isProvisional,
      currentFormatted,
      priorColumnLabel: priorLabel,
      priorFormatted: "—",
      varianceFormatted: "—",
      varianceDeltaAbs: null,
      direction: "none",
    };
  }

  const priorFormatted = format(prior) || "0";
  const diff = safeCurrent - prior;
  const absSign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  const formattedAbsDiff = format(Math.abs(diff)) || "0";
  const varianceDeltaAbs = diff === 0 ? "0" : `${absSign}${formattedAbsDiff}`;

  if (prior <= 0) {
    if (safeCurrent > 0) {
      return {
        title: label,
        isProvisional,
        currentFormatted,
        priorColumnLabel: priorLabel,
        priorFormatted,
        varianceFormatted: "New",
        varianceDeltaAbs,
        direction: "flat",
      };
    }
    return {
      title: label,
      isProvisional,
      currentFormatted,
      priorColumnLabel: priorLabel,
      priorFormatted,
      varianceFormatted: "0%",
      varianceDeltaAbs: "0",
      direction: "flat",
    };
  }

  const pct = (diff / prior) * 100;
  const rounded = Math.round(pct * 10) / 10;
  if (Math.abs(rounded) < 0.5) {
    return {
      title: label,
      isProvisional,
      currentFormatted,
      priorColumnLabel: priorLabel,
      priorFormatted,
      varianceFormatted: "0%",
      varianceDeltaAbs,
      direction: "flat",
    };
  }
  const pctText =
    Math.abs(rounded) >= 10 ? String(Math.round(rounded)) : rounded.toFixed(1);
  return {
    title: label,
    isProvisional,
    currentFormatted,
    priorColumnLabel: priorLabel,
    priorFormatted,
    varianceFormatted: `${rounded > 0 ? "+" : ""}${pctText}%`,
    varianceDeltaAbs,
    direction: rounded > 0 ? "up" : "down",
  };
}

function getOrCreateTooltipEl(chart: Chart): HTMLDivElement | null {
  const parent = chart.canvas?.parentNode as HTMLElement | null;
  if (!parent || typeof document === "undefined") return null;
  let el = parent.querySelector<HTMLDivElement>(":scope > [data-spark-html-tooltip='true']");
  if (!el) {
    el = document.createElement("div");
    el.dataset.sparkHtmlTooltip = "true";
    el.setAttribute("role", "status");
    el.style.position = "absolute";
    el.style.pointerEvents = "none";
    el.style.zIndex = "30";
    el.style.opacity = "0";
    el.style.transition = "opacity 110ms ease, transform 110ms ease";
    el.style.borderRadius = "10px";
    el.style.padding = "8px 11px";
    el.style.minWidth = "144px";
    el.style.maxWidth = "280px";
    el.style.background = "var(--spark-surface, #ffffff)";
    el.style.border = "1px solid var(--spark-border, rgba(20,22,15,0.14))";
    el.style.boxShadow = "var(--spark-elev-2, 0 8px 24px rgba(0,0,0,0.14))";
    el.style.color = "var(--spark-text, #14160f)";
    el.style.fontSize = "12px";
    el.style.lineHeight = "1.35";
    el.style.fontVariantNumeric = "tabular-nums";
    parent.appendChild(el);
  }
  return el;
}

export interface SparkExternalTooltipContext {
  chart: Chart;
  tooltip: {
    opacity: number;
    caretX: number;
    caretY: number;
    title?: string[];
    body?: Array<{ lines?: string[] }>;
    labelColors?: Array<{ borderColor?: unknown; backgroundColor?: unknown }>;
    dataPoints?: Array<{
      parsed?: { x?: number; y?: number };
      dataset?: { label?: string };
    }>;
  };
}

/**
 * External HTML hover card for Chart.js charts (replaces Chart.js's built-in
 * #14160f canvas tooltip). Renders aligned Current | Prior | Variance columns
 * when 2 comparable numeric series are hovered, or clean labeled rows otherwise.
 */
export function sparkExternalHtmlTooltip(
  context: SparkExternalTooltipContext,
): void {
  const { chart, tooltip } = context;
  const el = getOrCreateTooltipEl(chart);
  if (!el) return;

  if (!tooltip || tooltip.opacity === 0) {
    el.style.opacity = "0";
    return;
  }

  const titleLines = tooltip.title ?? [];
  const dataPoints = tooltip.dataPoints ?? [];
  const bodyLines = (tooltip.body ?? []).flatMap((b) => b.lines ?? []);
  el.textContent = "";

  const header = document.createElement("div");
  header.style.display = "flex";
  header.style.alignItems = "center";
  header.style.justifyContent = "space-between";
  header.style.gap = "8px";
  header.style.marginBottom = "6px";
  header.style.paddingBottom = "5px";
  header.style.borderBottom = "1px solid var(--spark-hairline, var(--spark-border))";

  const titleSpan = document.createElement("span");
  titleSpan.textContent = titleLines.join(" · ") || "";
  titleSpan.style.fontWeight = "600";
  titleSpan.style.fontSize = "11.5px";
  titleSpan.style.color = "var(--spark-text)";
  header.appendChild(titleSpan);

  const isProvisional = titleLines.some((line) => line.trim() === "This week");
  if (isProvisional) {
    const pill = document.createElement("span");
    pill.textContent = "In progress";
    pill.style.fontSize = "10px";
    pill.style.fontWeight = "600";
    pill.style.padding = "1px 6px";
    pill.style.borderRadius = "999px";
    pill.style.background = "var(--spark-surface-2)";
    pill.style.color = "var(--spark-text-secondary)";
    pill.style.border = "1px solid var(--spark-border)";
    header.appendChild(pill);
  }
  el.appendChild(header);

  const horizontal = chart.options.indexAxis === "y";
  const hasCurrentAndPrior =
    !horizontal &&
    dataPoints.length === 2 &&
    typeof dataPoints[0]?.parsed?.y === "number" &&
    typeof dataPoints[1]?.parsed?.y === "number" &&
    /prior|prev|last/i.test(dataPoints[1]?.dataset?.label ?? "");

  if (hasCurrentAndPrior) {
    const curVal = dataPoints[0]?.parsed?.y as number;
    const prevVal = dataPoints[1]?.parsed?.y as number;
    const card = buildHoverComparisonCardData({
      label: titleLines.join(" · "),
      current: curVal,
      prior: prevVal,
      priorLabel: "Prior",
      isProvisional,
    });
    const grid = document.createElement("div");
    grid.style.display = "grid";
    grid.style.gridTemplateColumns = "repeat(3, minmax(0, auto))";
    grid.style.gap = "4px 12px";

    const cols: Array<[string, string, string]> = [
      ["Current", card.currentFormatted, "var(--spark-text)"],
      [card.priorColumnLabel, card.priorFormatted, "var(--spark-text-secondary)"],
      [
        "Variance",
        card.varianceFormatted,
        card.direction === "up"
          ? "var(--spark-ok-ink)"
          : card.direction === "down"
            ? "var(--spark-orange)"
            : "var(--spark-text-secondary)",
      ],
    ];
    for (const [colTitle, val, valColor] of cols) {
      const col = document.createElement("div");
      const k = document.createElement("div");
      k.textContent = colTitle;
      k.style.fontSize = "10px";
      k.style.color = "var(--spark-text-meta)";
      const v = document.createElement("div");
      v.textContent = val;
      v.style.fontWeight = "700";
      v.style.fontSize = "12.5px";
      v.style.color = valColor;
      col.appendChild(k);
      col.appendChild(v);
      grid.appendChild(col);
    }
    el.appendChild(grid);
  } else {
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "4px";
    bodyLines.forEach((line, idx) => {
      const row = document.createElement("div");
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.justifyContent = "space-between";
      row.style.gap = "10px";
      const colors = tooltip.labelColors?.[idx];
      const dotColor =
        typeof colors?.borderColor === "string"
          ? colors.borderColor
          : typeof colors?.backgroundColor === "string"
            ? colors.backgroundColor
            : null;
      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.alignItems = "center";
      left.style.gap = "6px";
      if (dotColor && bodyLines.length > 1) {
        const dot = document.createElement("span");
        dot.style.display = "inline-block";
        dot.style.width = "7px";
        dot.style.height = "7px";
        dot.style.borderRadius = "999px";
        dot.style.background = dotColor;
        dot.style.flexShrink = "0";
        left.appendChild(dot);
      }
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0 && colonIdx < line.length - 1) {
        const nameEl = document.createElement("span");
        nameEl.textContent = line.slice(0, colonIdx).trim();
        nameEl.style.color = "var(--spark-text-secondary)";
        left.appendChild(nameEl);
        const valEl = document.createElement("span");
        valEl.textContent = line.slice(colonIdx + 1).trim();
        valEl.style.fontWeight = "700";
        valEl.style.color = "var(--spark-text)";
        row.appendChild(left);
        row.appendChild(valEl);
      } else {
        const valEl = document.createElement("span");
        valEl.textContent = line;
        valEl.style.fontWeight = "700";
        valEl.style.color = "var(--spark-text)";
        left.appendChild(valEl);
        row.appendChild(left);
      }
      list.appendChild(row);
    });
    el.appendChild(list);
  }

  const { offsetLeft, offsetTop } = chart.canvas;
  const chartW = chart.width || 300;
  const tooltipHeight = el.offsetHeight || 72;
  const flipBelow = tooltip.caretY < tooltipHeight + 16;
  const leftPx = offsetLeft + tooltip.caretX;
  const topPx = flipBelow
    ? offsetTop + tooltip.caretY + 12
    : Math.max(4, offsetTop + tooltip.caretY - 12);
  const alignRight = tooltip.caretX > chartW * 0.68;
  const alignLeft = tooltip.caretX < chartW * 0.28;
  const xShift = alignRight ? "-100%" : alignLeft ? "0%" : "-50%";
  const yShift = flipBelow ? "0%" : "-100%";
  el.style.left = `${leftPx}px`;
  el.style.top = `${topPx}px`;
  el.style.transform = `translate(${xShift}, ${yShift})`;
  el.dataset.placement = flipBelow ? "below" : "above";
  el.style.opacity = "1";
}

type LineOpts = {
  label: string;
  data: Array<number | null>;
  color?: string;
  /** A vertical gradient wash (12% → 0%) under a single series. Never for several. */
  area?: boolean;
  /** The comparison line: last period, a target. Drawn quiet. */
  quiet?: boolean;
  /** Index from which the line represents an in-progress provisional period (drawn dashed). */
  provisionalFromIndex?: number | null;
};

/** A 2px line with a marker only on its last point (hollow ring when provisional). */
export function lineSeries({
  label,
  data,
  color,
  area = false,
  quiet = false,
  provisionalFromIndex = null,
}: LineOpts): ChartDataset<"line", Array<number | null>> {
  const stroke = quiet ? chartQuiet() : (color ?? chartInk());
  const last = data.reduce<number>((idx, v, i) => (v == null ? idx : i), -1);
  const hasProvisional =
    !quiet &&
    typeof provisionalFromIndex === "number" &&
    provisionalFromIndex >= 0 &&
    provisionalFromIndex < data.length;
  const pointBackgroundColor = hasProvisional
    ? data.map((_, i) => (i >= provisionalFromIndex ? chartSurface() : stroke))
    : stroke;
  const pointBorderColor = hasProvisional
    ? data.map((_, i) => (i >= provisionalFromIndex ? stroke : chartSurface()))
    : chartSurface();

  return {
    label,
    data,
    borderColor: stroke,
    borderWidth: 2,
    borderJoinStyle: "round",
    borderCapStyle: "round",
    // Monotone: the curve never bulges past a value that was not reached.
    cubicInterpolationMode: "monotone",
    tension: 0.25,
    fill: area && !quiet ? "origin" : false,
    backgroundColor: area && !quiet ? verticalAreaGradient(stroke, 0.12) : stroke,
    pointRadius: data.map((_, i) => (i === last && !quiet ? 4 : 0)),
    pointHoverRadius: 5,
    pointBackgroundColor,
    // A ring in the card colour keeps completed end dots clear; provisional dots are hollow.
    pointBorderColor,
    pointBorderWidth: 2,
    spanGaps: true,
    ...(hasProvisional
      ? {
          segment: {
            borderDash: (ctx: { p1DataIndex: number }) =>
              ctx.p1DataIndex >= provisionalFromIndex ? [5, 4] : undefined,
          },
        }
      : {}),
  };
}

type OptionOpts = {
  horizontal?: boolean;
  /** How axis ticks and tooltips print a value. Default compactNumber. */
  format?: (value: number) => string;
  /** Show a legend. Only for two or more series. */
  legend?: boolean;
  /** Start the value axis at zero. Bars always do. */
  beginAtZero?: boolean;
  /** Stack series on the value axis. */
  stacked?: boolean;
  /** Optional suggested maximum for the value axis (keeps target reference lines visible). */
  suggestedMax?: number;
  /** Use the rich external HTML hover card instead of Chart.js canvas tooltip (default true). */
  externalTooltip?: boolean;
};

/** Axes, grid, tooltip and legend for a bar or line chart. */
export function chartOptions<T extends "bar" | "line">({
  horizontal = false,
  format = compactNumber,
  legend = false,
  beginAtZero = true,
  stacked = false,
  suggestedMax,
  externalTooltip = true,
}: OptionOpts = {}): ChartOptions<T> {
  const useExternalHtml = externalTooltip && typeof document !== "undefined";
  const valueTick = {
    color: chartTextMuted(),
    font: {
      family: "'JetBrains Mono', ui-monospace, monospace",
      size: 11.5,
    },
    padding: 8,
  };
  const categoryTick = {
    color: chartText(),
    font: {
      family: "'Geist', system-ui, sans-serif",
      size: 12,
    },
    padding: 8,
  };
  const valueAxis = {
    beginAtZero,
    stacked,
    ...(typeof suggestedMax === "number" && Number.isFinite(suggestedMax)
      ? { suggestedMax }
      : {}),
    border: { display: false },
    grid: { color: chartGrid(), lineWidth: 1, drawTicks: false },
    ticks: {
      ...valueTick,
      maxTicksLimit: 5,
      callback: (v: string | number) => format(Number(v)),
    },
  };
  const categoryAxis = {
    stacked,
    border: { display: false },
    grid: { display: false },
    // A ranked list names every row; a time axis may thin its labels.
    ticks: horizontal
      ? { ...categoryTick, autoSkip: false }
      : { ...categoryTick, maxRotation: 0, autoSkipPadding: 16 },
  };
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: horizontal ? "y" : "x",
    animation: { duration: 250 },
    interaction: { mode: horizontal ? "nearest" : "index", intersect: false, axis: horizontal ? "y" : "x" },
    layout: { padding: { top: 20, right: horizontal ? 44 : 8 } },
    scales: horizontal
      ? { x: valueAxis, y: categoryAxis }
      : { x: categoryAxis, y: valueAxis },
    plugins: {
      legend: {
        display: legend,
        position: "top",
        align: "start",
        labels: {
          color: chartText(),
          font: { family: "'Geist', system-ui, sans-serif", size: 12 },
          usePointStyle: true,
          pointStyle: "circle",
          boxWidth: 8,
          boxHeight: 8,
          padding: 16,
        },
      },
      tooltip: {
        enabled: !useExternalHtml,
        ...(useExternalHtml ? { external: sparkExternalHtmlTooltip } : {}),
        backgroundColor: "#14160f",
        titleColor: "rgba(242,243,238,0.72)",
        bodyColor: "#f2f3ee",
        titleFont: { size: 12, weight: "normal" },
        bodyFont: { size: 13, weight: "bold" },
        padding: 10,
        cornerRadius: 8,
        displayColors: legend,
        boxWidth: 8,
        boxHeight: 8,
        usePointStyle: true,
        callbacks: {
          label: (ctx: {
            dataset: { label?: string; data?: ReadonlyArray<unknown> };
            parsed: { x: number; y: number };
            chart?: { data?: { datasets?: ReadonlyArray<unknown> } };
          }) => {
            const value = horizontal ? ctx.parsed.x : ctx.parsed.y;
            const name = ctx.dataset.label ? `${ctx.dataset.label}: ` : "";
            const formatted = format(value);
            const baseLabel = `${legend ? name : ""}${formatted}`;
            if (
              horizontal &&
              !legend &&
              format !== percentLabel &&
              !formatted.includes("%") &&
              !isNonAdditiveHeader(ctx.dataset.label) &&
              (ctx.chart?.data?.datasets?.length ?? 1) === 1 &&
              typeof value === "number" &&
              Number.isFinite(value) &&
              value >= 0 &&
              Array.isArray(ctx.dataset.data)
            ) {
              const nums = ctx.dataset.data.filter(
                (d): d is number => typeof d === "number" && Number.isFinite(d),
              );
              if (nums.length > 0 && nums.every((d) => d >= 0)) {
                const total = nums.reduce((sum, d) => sum + d, 0);
                if (total > 0) {
                  return `${baseLabel} (${((value / total) * 100).toFixed(1)}%)`;
                }
              }
            }
            return baseLabel;
          },
        },
      },
    },
  } as unknown as ChartOptions<T>;
}

/** Which points get a printed value: never one on every point unless sparse or ranked. */
export function labelledPoints(
  values: ReadonlyArray<number | null>,
  mode: "last" | "peak" | "all" | "nonzero",
): number[] {
  const real = values
    .map((v, i) => ({ v, i }))
    .filter((p): p is { v: number; i: number } => typeof p.v === "number" && Number.isFinite(p.v));
  if (real.length === 0) return [];
  if (mode === "all") return real.map((p) => p.i);
  if (mode === "nonzero") return real.filter((p) => p.v > 0).map((p) => p.i);
  if (mode === "last") return [real[real.length - 1].i];
  return [real.reduce((best, p) => (p.v > best.v ? p : best)).i];
}

const NON_ADDITIVE_HEADER_RE = /%|(?:\b(?:avg|average|rate|ratio|pct|percent|share|index)\b)/i;

function isNonAdditiveHeader(label?: string | null): boolean {
  return Boolean(label && NON_ADDITIVE_HEADER_RE.test(label));
}

/**
 * Lightweight Chart.js plugin that draws a subtle 1px vertical dashed crosshair
 * guide at the currently hovered point on line charts using `chartGrid()`.
 */
export const hoverCrosshairPlugin: Plugin<"line"> = {
  id: "sparkHoverCrosshair",
  afterDatasetsDraw(chart) {
    if (typeof chart.tooltip?.opacity === "number" && chart.tooltip.opacity === 0) {
      return;
    }
    const active =
      chart.tooltip?.getActiveElements?.() ?? chart.getActiveElements?.() ?? [];
    if (!active.length) return;
    const first = active[0];
    const meta = chart.getDatasetMeta?.(first.datasetIndex);
    const point =
      (first as { element?: { x: number } }).element ?? meta?.data?.[first.index];
    if (!point || !Number.isFinite(point.x)) return;
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    const x = Math.round(point.x) + 0.5;
    if (x < chartArea.left || x > chartArea.right) return;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = chartGrid();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

export type ChartTableSortColumn = "label" | "value" | "secondary";
export type ChartTableSortDirection = "asc" | "desc";

export interface ChartTableSortState {
  column: ChartTableSortColumn;
  direction: ChartTableSortDirection;
}

export interface ChartTableRowLike {
  label: string;
  value: string | number;
  secondary?: string | number | null;
}

/** Cycles column sort state: default -> primary direction -> opposite -> default. */
export function nextChartTableSort(
  current: ChartTableSortState | null,
  column: ChartTableSortColumn,
): ChartTableSortState | null {
  const firstDir: ChartTableSortDirection = column === "label" ? "asc" : "desc";
  const secondDir: ChartTableSortDirection = firstDir === "asc" ? "desc" : "asc";
  if (!current || current.column !== column) {
    return { column, direction: firstDir };
  }
  if (current.direction === firstDir) {
    return { column, direction: secondDir };
  }
  return null;
}

const isMissingCell = (v: string | number | null | undefined): boolean =>
  v == null || v === "" || v === "—";

/** Stable sort over chart table rows with empty/dash cells pinned to the bottom. */
export function sortChartTableRows<T extends ChartTableRowLike>(
  rows: readonly T[],
  sort: ChartTableSortState | null,
): T[] {
  if (!sort) return [...rows];
  const { column, direction } = sort;
  const dir = direction === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const av =
        column === "label"
          ? a.row.label
          : column === "value"
            ? a.row.value
            : a.row.secondary;
      const bv =
        column === "label"
          ? b.row.label
          : column === "value"
            ? b.row.value
            : b.row.secondary;
      const aMissing = isMissingCell(av);
      const bMissing = isMissingCell(bv);
      if (aMissing && bMissing) return a.index - b.index;
      if (aMissing) return 1;
      if (bMissing) return -1;
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      if (cmp !== 0) return cmp * dir;
      return a.index - b.index;
    })
    .map(({ row }) => row);
}

/** Computes share eligibility and numeric totals for a ChartBlock table. */
export function analyzeChartTableTotals(
  rows: readonly ChartTableRowLike[],
  valueHeader?: string,
  secondaryHeader?: string,
): {
  showShare: boolean;
  valueTotal: number;
  secondaryTotal: number | null;
} {
  if (rows.length === 0) {
    return { showShare: false, valueTotal: 0, secondaryTotal: null };
  }
  const allNumericNonNegative = rows.every(
    (r) => typeof r.value === "number" && Number.isFinite(r.value) && r.value >= 0,
  );
  const valueTotal = allNumericNonNegative
    ? rows.reduce((sum, r) => sum + (r.value as number), 0)
    : 0;
  const showShare =
    allNumericNonNegative && valueTotal > 0 && !isNonAdditiveHeader(valueHeader);

  let secondaryTotal: number | null = null;
  if (secondaryHeader && !isNonAdditiveHeader(secondaryHeader)) {
    let seenNumber = false;
    let valid = true;
    let sum = 0;
    for (const r of rows) {
      if (isMissingCell(r.secondary)) continue;
      if (typeof r.secondary === "number" && Number.isFinite(r.secondary) && r.secondary >= 0) {
        seenNumber = true;
        sum += r.secondary;
      } else {
        valid = false;
        break;
      }
    }
    if (valid && seenNumber) secondaryTotal = sum;
  }

  return { showShare, valueTotal, secondaryTotal };
}

/** Escapes one CSV field per RFC 4180. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Builds a clean RFC 4180 CSV string for a ChartBlock table. */
export function buildChartTableCsv(opts: {
  rows: readonly ChartTableRowLike[];
  categoryHeader: string;
  valueHeader: string;
  secondaryHeader?: string;
  hasSecondary?: boolean;
  showShare?: boolean;
  valueTotal?: number;
  secondaryTotal?: number | null;
}): string {
  const {
    rows,
    categoryHeader,
    valueHeader,
    secondaryHeader,
    hasSecondary = false,
    showShare = false,
    valueTotal = 0,
    secondaryTotal = null,
  } = opts;
  const header = [
    categoryHeader,
    valueHeader,
    ...(showShare ? ["Share"] : []),
    ...(hasSecondary && secondaryHeader ? [secondaryHeader] : []),
  ]
    .map(escapeCsvCell)
    .join(",");

  const body = rows.map((r) => {
    const shareStr =
      showShare && typeof r.value === "number" && valueTotal > 0
        ? `${((r.value / valueTotal) * 100).toFixed(1)}%`
        : "";
    return [
      r.label,
      r.value,
      ...(showShare ? [shareStr] : []),
      ...(hasSecondary && secondaryHeader ? [r.secondary ?? ""] : []),
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  if (showShare && valueTotal > 0) {
    body.push(
      [
        "Total",
        valueTotal,
        "100.0%",
        ...(hasSecondary && secondaryHeader
          ? [secondaryTotal != null ? secondaryTotal : ""]
          : []),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return [header, ...body].join("\n");
}

/** Turns a chart title into a safe lowercase CSV/PNG filename stem. */
export function slugifyChartFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "chart-data";
}

export interface ChartDistributionStats {
  count: number;
  mean: number | null;
  median: number;
  peakLabel: string;
  peakValue: number;
  top3SharePct: number | null;
}

const PERCENT_HEADER_RE =
  /%|(?:\b(?:pct|percent|rate|conversion|intent|awareness|osa)\b)/i;
const CURRENCY_HEADER_RE = /\$|(?:\b(?:usd|spend|cost|price|revenue|sales)\b)/i;

/**
 * Computes summary distribution statistics (Mean, Median, Peak, and optional
 * Top-3 concentration %) for ChartBlock Table and Fullscreen modes.
 * Suppresses unweighted arithmetic `mean` for percentage/rate metrics to avoid
 * Simpson's-paradox distortion across unequal sample denominators.
 */
export function computeChartDistributionStats(
  rows: readonly ChartTableRowLike[],
  valueHeader?: string,
): ChartDistributionStats | null {
  const numericRows = rows.filter(
    (r): r is ChartTableRowLike & { value: number } =>
      typeof r.value === "number" && Number.isFinite(r.value),
  );
  if (numericRows.length < 2) return null;

  const count = numericRows.length;
  let sum = 0;
  let peakRow = numericRows[0];
  for (const row of numericRows) {
    sum += row.value;
    if (row.value > peakRow.value) {
      peakRow = row;
    }
  }
  const isPercentMetric = Boolean(
    valueHeader && PERCENT_HEADER_RE.test(valueHeader),
  );
  const mean = isPercentMetric ? null : sum / count;

  const sortedAsc = numericRows.map((r) => r.value).sort((a, b) => a - b);
  const mid = Math.floor(count / 2);
  const median =
    count % 2 === 1
      ? sortedAsc[mid]
      : (sortedAsc[mid - 1] + sortedAsc[mid]) / 2;

  const { showShare, valueTotal } = analyzeChartTableTotals(rows, valueHeader);
  let top3SharePct: number | null = null;
  if (showShare && valueTotal > 0 && count >= 4) {
    const top3Sum =
      sortedAsc[count - 1] + sortedAsc[count - 2] + sortedAsc[count - 3];
    top3SharePct = Math.round((top3Sum / valueTotal) * 1000) / 10;
  }

  return {
    count,
    mean,
    median,
    peakLabel: peakRow.label,
    peakValue: peakRow.value,
    top3SharePct,
  };
}

/** Formats Mean, Median, or Peak values according to the column header unit. */
export function formatDistributionStatValue(
  value: number,
  valueHeader?: string,
): string {
  if (!Number.isFinite(value)) return "—";
  if (valueHeader && PERCENT_HEADER_RE.test(valueHeader)) {
    return `${Number(value.toFixed(1))}%`;
  }
  if (valueHeader && CURRENCY_HEADER_RE.test(valueHeader)) {
    const sign = value < 0 ? "-" : "";
    const abs = Math.abs(value);
    return abs >= 100
      ? `${sign}$${Math.round(abs).toLocaleString("en-US")}`
      : `${sign}$${abs.toFixed(2)}`;
  }
  if (Number.isInteger(value) || Math.abs(value) >= 100) {
    return Math.round(value).toLocaleString("en-US");
  }
  return Number(value.toFixed(1)).toLocaleString("en-US");
}

/**
 * Composites a rendered chart `<canvas>` onto an opaque surface-colored canvas
 * matching the active light/dark theme and returns a PNG data URL.
 */
export function exportChartCanvasPng(
  canvas: HTMLCanvasElement,
  title: string,
): string | null {
  if (!canvas) return null;
  const filename = `${slugifyChartFilename(title)}.png`;
  try {
    if (
      typeof document !== "undefined" &&
      canvas.width > 0 &&
      canvas.height > 0
    ) {
      const out = document.createElement("canvas");
      out.width = canvas.width;
      out.height = canvas.height;
      out.setAttribute?.("data-filename", filename);
      const ctx = out.getContext("2d");
      if (ctx) {
        ctx.fillStyle = chartSurface();
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(canvas, 0, 0);
        return out.toDataURL("image/png");
      }
    }
    return typeof canvas.toDataURL === "function"
      ? canvas.toDataURL("image/png")
      : null;
  } catch {
    return null;
  }
}

export interface HorizontalReferenceLineOptions {
  /** Scale value where the dashed reference line is drawn. */
  value: number;
  /** Short pill label rendered at the chart edge (e.g. "85% OSA target"). */
  label: string;
  /** Optional stroke & text accent color; defaults to theme-aware muted ink. */
  color?: string;
  /** Which linear scale axis to project onto: "y" for vertical charts, "x" for horizontal bars. */
  axis?: "y" | "x";
}

function tracePillRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Reusable Chart.js plugin that draws a crisp dashed benchmark/target reference
 * line with a small pill label at the chart edge. Supports both vertical charts
 * (`axis: "y"`) and horizontal bar charts (`axis: "x"`).
 */
export function horizontalReferenceLinePlugin({
  value,
  label,
  color,
  axis = "y",
}: HorizontalReferenceLineOptions): Plugin<"bar" | "line"> {
  return {
    id: `sparkReferenceLine-${axis}-${value}-${label}`,
    afterDatasetsDraw(chart: Chart) {
      if (!Number.isFinite(value)) return;
      const scale = chart.scales?.[axis];
      const { ctx, chartArea } = chart;
      if (!scale || !chartArea || typeof scale.getPixelForValue !== "function") {
        return;
      }
      const pixel = scale.getPixelForValue(value);
      if (!Number.isFinite(pixel)) return;

      const strokeColor = color ?? chartTextMuted();
      const labelColor = color ?? chartText();
      const trimmed = label.trim();

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);

      if (axis === "x") {
        if (pixel < chartArea.left - 2 || pixel > chartArea.right + 2) {
          ctx.restore();
          return;
        }
        const x = Math.round(pixel) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);

        if (trimmed) {
          ctx.font = "600 10.5px 'JetBrains Mono', ui-monospace, monospace";
          const tw = Math.ceil(ctx.measureText(trimmed).width);
          const pillW = tw + 12;
          const pillH = 18;
          const pillX = Math.min(
            Math.max(x - pillW / 2, chartArea.left + 2),
            chartArea.right - pillW - 2,
          );
          const pillY =
            chartArea.top >= pillH + 4 ? chartArea.top - pillH - 2 : chartArea.top + 4;

          tracePillRect(ctx, pillX, pillY, pillW, pillH, 999);
          ctx.fillStyle = chartSurface();
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = strokeColor;
          ctx.stroke();

          ctx.fillStyle = labelColor;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(trimmed, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
        }
      } else {
        if (pixel < chartArea.top - 2 || pixel > chartArea.bottom + 2) {
          ctx.restore();
          return;
        }
        const y = Math.round(pixel) + 0.5;
        ctx.beginPath();
        ctx.moveTo(chartArea.left, y);
        ctx.lineTo(chartArea.right, y);
        ctx.stroke();
        ctx.setLineDash([]);

        if (trimmed) {
          ctx.font = "600 10.5px 'JetBrains Mono', ui-monospace, monospace";
          const tw = Math.ceil(ctx.measureText(trimmed).width);
          const pillW = tw + 12;
          const pillH = 18;
          const pillX = Math.max(chartArea.left + 4, chartArea.right - pillW - 4);
          const pillY =
            y - pillH - 4 >= chartArea.top
              ? y - pillH - 4
              : Math.min(chartArea.bottom - pillH - 2, y + 4);

          tracePillRect(ctx, pillX, pillY, pillW, pillH, 999);
          ctx.fillStyle = chartSurface();
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = strokeColor;
          ctx.stroke();

          ctx.fillStyle = labelColor;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(trimmed, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
        }
      }

      ctx.restore();
    },
  };
}

/**
 * Prints a value on the mark itself: the last point of a line, the peak, or
 * (for a short ranked list / sparse series) the tip of every bar or non-zero point.
 * Text uses the text colour, never the series colour.
 *
 *   <Bar plugins={[valueLabels("all")]} … />
 */
export function valueLabels(
  mode: "last" | "peak" | "all" | "nonzero" = "last",
  format: (value: number) => string = compactNumber,
): Plugin<"bar" | "line"> {
  return {
    id: `sparkValueLabels-${mode}`,
    afterDatasetsDraw(chart: Chart) {
      const { ctx } = chart;
      const horizontal = chart.options.indexAxis === "y";
      chart.data.datasets.forEach((dataset, d) => {
        const meta = chart.getDatasetMeta(d);
        if (meta.hidden) return;
        // The quiet comparison series is context: it gets no numbers.
        if (dataset.borderColor === chartQuiet()) return;
        const values = (dataset.data as Array<number | null>).map((v) =>
          typeof v === "number" ? v : null,
        );
        ctx.save();
        ctx.font = "600 12px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillStyle = chartText();
        for (const i of labelledPoints(values, mode)) {
          const el = meta.data[i];
          if (!el) continue;
          const text = format(values[i] as number);
          if (horizontal) {
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(text, el.x + 8, el.y);
          } else {
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            // Keep a label on the first or last point inside the canvas.
            const half = ctx.measureText(text).width / 2;
            const x = Math.min(Math.max(el.x, half + 2), chart.width - half - 2);
            ctx.fillText(text, x, el.y - 8);
          }
        }
        ctx.restore();
      });
    },
  };
}
