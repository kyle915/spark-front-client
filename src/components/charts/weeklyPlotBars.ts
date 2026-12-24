import type { ChartDataset } from "chart.js";
import { chartInk, chartQuiet, colorWithAlpha, lineSeries } from "@/lib/sparkChart";
import { REFERENCE_GREY } from "./weeklyPlotPlugins";

type Values = ReadonlyArray<number | null>;

/** Up to a quarter of weeks, each one stands beside the week it is compared with. */
export const PRIOR_BARS_MAX = 13;
/** Up to this many, every bar has room for its figure and its holiday's name. */
export const NAMED_BARS_MAX = 8;

export interface WeeklyBarLook {
  priorAsBars: boolean;
  named: boolean;
  maxBarThickness: number;
}

export function weeklyBarLook(count: number): WeeklyBarLook {
  const named = count <= NAMED_BARS_MAX;
  return {
    priorAsBars: count <= PRIOR_BARS_MAX,
    named,
    maxBarThickness: named ? 64 : 36,
  };
}

/** The earlier weeks' colour. Plain grey is theirs alone. */
export const priorBarFill = (): string => colorWithAlpha(chartInk(), 0.2);

const STRIPE = 6;

/**
 * A bar that covers only part of its week: the period's own colour, in stripes,
 * so it is never taken for the plain grey of the period before.
 */
export function partWeekFill(color: string): string | CanvasPattern {
  const plain = colorWithAlpha(color, 0.35);
  if (typeof document === "undefined" || typeof DOMMatrix === "undefined") return plain;
  const scale = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
  const tile = document.createElement("canvas");
  tile.width = tile.height = STRIPE * scale;
  const ctx = tile.getContext("2d");
  if (!ctx) return plain;
  ctx.scale(scale, scale);
  ctx.fillStyle = colorWithAlpha(color, 0.08);
  ctx.fillRect(0, 0, STRIPE, STRIPE);
  ctx.strokeStyle = colorWithAlpha(color, 0.5);
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  // The corners belong to the stripes of the tiles beside this one.
  for (const from of [-STRIPE, 0, STRIPE]) {
    ctx.moveTo(from - 1, STRIPE + 1);
    ctx.lineTo(from + STRIPE + 1, -1);
  }
  ctx.stroke();
  const pattern = ctx.createPattern(tile, "repeat");
  if (!pattern) return plain;
  pattern.setTransform(new DOMMatrix().scale(1 / scale));
  return pattern;
}

/** The same stripes for the key under the chart. */
export const PART_WEEK_KEY = {
  border: "1px solid rgba(var(--spark-ink-rgb), 0.7)",
  background:
    "repeating-linear-gradient(135deg, rgba(var(--spark-ink-rgb), 0.55) 0 1px, rgba(var(--spark-ink-rgb), 0.08) 1px 3px)",
} as const;

export function priorBars({
  name,
  values,
  capAt,
  maxBarThickness,
}: {
  name: string;
  values: Values;
  /** The top of a zoomed-in axis. */
  capAt: number | null;
  maxBarThickness: number;
}) {
  return {
    type: "bar",
    label: name,
    data: values.map((v) => (v === null || capAt === null ? v : Math.min(v, capAt))),
    // Left of the current week. That one is still dataset 0, which the plugins read.
    order: 0,
    backgroundColor: priorBarFill(),
    // valueLabels prints no figures on a dataset in this colour.
    borderColor: chartQuiet(),
    borderWidth: 0,
    maxBarThickness,
    borderRadius: 4,
    borderSkipped: "bottom",
    categoryPercentage: 0.72,
    barPercentage: 0.92,
  } satisfies ChartDataset<"bar", Array<number | null>>;
}

export function priorLine({ name, values }: { name: string; values: Values }) {
  return {
    type: "line",
    ...lineSeries({ label: name, data: [...values], quiet: true }),
    // Over the bars, in a grey that shows on them and on the card. Set per
    // segment: the series colour stays quiet, so it gets no value labels.
    order: -1,
    segment: { borderColor: REFERENCE_GREY },
    borderDash: [4, 4],
    // A week with a gap on both sides has no line to be seen by.
    pointRadius: values.map((v, i) =>
      v !== null && values[i - 1] == null && values[i + 1] == null ? 3 : 0,
    ),
    pointBackgroundColor: REFERENCE_GREY,
    // Straight between weeks: a curve suggests values nobody recorded.
    cubicInterpolationMode: "default",
    tension: 0,
    spanGaps: false,
  } satisfies ChartDataset<"line", Array<number | null>>;
}

/** What is printed over each bar: the value recorded, never the capped one. */
export function barValueLabels({
  values,
  show,
  skip,
  capAt,
}: {
  values: Values;
  show: (value: number) => string;
  /** A bar that carries a label of its own. */
  skip: number;
  capAt: number | null;
}): string[] {
  return values.map((v, i) =>
    v === null || i === skip || (capAt !== null && v > capAt) ? "" : show(v),
  );
}

/**
 * What still needs a dot and a line of its own under the chart. A holiday does
 * not when its name is printed under its week, and only then: where the bars are
 * close, a week can lose its words, and its holiday's name with them.
 */
export function unnamedMarks(
  marks: ReadonlyArray<ReadonlyArray<string>>,
  holidays: ReadonlyArray<ReadonlyArray<string>> | null,
  axis: ReadonlyArray<string | string[]>,
): string[][] {
  return marks.map((all, i) => all.slice(holidays && axis[i] !== "" ? holidays[i].length : 0));
}

/** About how wide 12px text is. Close enough to decide where a line breaks. */
const textWidth = (text: string) => text.length * 6.4;

function fold(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth(`${last} ${word}`) <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

/**
 * The words under the bars, for the axis only. The week in progress says so,
 * and is always named; the others give way when the bars are close together.
 */
export function axisLabels({
  labels,
  current,
  holidays,
  slot,
  chartUnit,
}: {
  labels: ReadonlyArray<string>;
  /** The one in progress, or -1. */
  current: number;
  /** Names to print under each week, or null to print none. */
  holidays: ReadonlyArray<ReadonlyArray<string>> | null;
  /** How wide one bar's place is, in pixels. */
  slot: number;
  chartUnit: "week" | "month";
}): Array<string | string[]> {
  const room = Math.max(slot, 1);
  const gap = 8;
  const widest = Math.max(0, ...labels.map((label, i) => (i === current ? 0 : textWidth(label))));
  const step = Math.max(1, Math.ceil((widest + gap) / room));
  const last = current >= 0 ? current : labels.length - 1;
  const wide = (lines: string[]) => Math.max(...lines.map(textWidth));
  // On as few lines as leave the bar beside it its own name.
  const whole = [`This ${chartUnit}, so far`];
  const halves = [`This ${chartUnit},`, "so far"];
  const onPhone = room * labels.length < 480;
  const fits = (lines: string[]) =>
    onPhone ? wide(lines) + gap <= room : (wide(lines) + widest) / 2 + gap <= room * step;
  const now = wide(whole) + gap <= room ? whole : fits(halves) ? halves : ["So far"];
  const beside = wide(now);
  return labels.map((label, i) => {
    if ((last - i) % step !== 0) return "";
    // The one in progress has the longer name, and keeps it.
    if (current >= 0 && i !== current && Math.abs(current - i) * room < (textWidth(label) + beside) / 2 + gap) {
      return "";
    }
    const lines = [
      ...(i === current ? now : [label]),
      ...(holidays?.[i] ?? []).flatMap((name) => fold(name, Math.max(room * step - gap, 60))),
    ];
    return lines.length === 1 ? lines[0] : lines;
  });
}
