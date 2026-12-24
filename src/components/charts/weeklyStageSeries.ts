import { isCurrentWeekStart, perEvent } from "@/lib/consumerBreakdown";
import { NO_RECAPS_LINE } from "@/shared/emptyLine";

/**
 * The maths behind the main results chart: what each week's bar is worth, how
 * it was made, and what to say when nothing was recorded. A week with nothing
 * recorded is a gap (null), never a zero.
 *
 * Long ranges draw months instead. Months come from the server, counted by
 * event date, because a week can cross two of them. They use the same rows:
 * `weekStart` is then the first day of the month.
 */
export type StageUnit = "week" | "month";
export type StageMetric = "sampled" | "sold" | "conversion" | "events";
export type StageMode = "total" | "perDemo";
export type StageNoun = "demo" | "event";

export interface SampledWeek {
  readonly weekStart: string;
  readonly consumers: number;
  /** Recaps and events with a sampled number: what "per demo" divides by. */
  readonly recaps: number;
  readonly events: number;
  /** Every approved recap and the events they belong to: what we call events. */
  readonly approvedRecaps: number;
  readonly approvedEvents: number;
}

export interface SalesWeek {
  readonly weekStart: string;
  readonly sold: number;
  /** People or samples counted for conversion. */
  readonly base: number;
  readonly recaps: number;
  readonly events: number;
  readonly pct?: number | null;
}

export interface StageWeek {
  readonly weekStart: string;
  /** What the bar draws. Null draws nothing. */
  readonly value: number | null;
  readonly total: number | null;
  /** The demos `total` came from. */
  readonly events: number;
  readonly perDemo: number | null;
  readonly base: number | null;
  /** Why there is no bar. */
  readonly gap: string | null;
  /** How the value was made, in words. */
  readonly detail: string | null;
}

const count = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`;

/** One decimal under ten, whole numbers above. A recorded zero stays zero. */
function average(total: number, events: number): number | null {
  if (!(events > 0)) return null;
  return total > 0 ? perEvent(total, events) : 0;
}

export const supportsPerDemo = (metric: StageMetric): boolean =>
  metric === "sampled" || metric === "sold";

export function formatStageValue(
  value: number,
  metric: StageMetric,
  mode: StageMode = "total",
): string {
  if (metric === "conversion") return `${value.toFixed(1)}%`;
  if (mode === "perDemo" && value > 0 && value < 10) return value.toFixed(1);
  return count(Math.round(value));
}

function sampledWeek(week: SampledWeek, mode: StageMode, noun: StageNoun): StageWeek {
  const recorded = week.recaps > 0;
  const total = recorded ? week.consumers : null;
  const perDemo = recorded ? average(week.consumers, week.events) : null;
  const value = mode === "perDemo" ? perDemo : total;
  const demos = plural(week.events, noun);
  return {
    weekStart: week.weekStart,
    value,
    total,
    events: week.events,
    perDemo,
    base: null,
    gap:
      value !== null
        ? null
        : week.approvedRecaps > 0
          ? "No sample count recorded"
          : "No approved recaps",
    detail:
      value === null || perDemo === null
        ? null
        : mode === "perDemo"
          ? `${count(week.consumers)} sampled / ${demos}`
          : `${demos}, ${formatStageValue(perDemo, "sampled", "perDemo")} per ${noun}`,
  };
}

function soldWeek(week: SalesWeek, mode: StageMode, noun: StageNoun): StageWeek {
  // Blank and zero units are stored the same way, so a zero is never "0 sold".
  const total = week.sold > 0 ? week.sold : null;
  const perDemo = total === null ? null : average(total, week.events);
  const value = mode === "perDemo" ? perDemo : total;
  const demos = plural(week.events, noun);
  return {
    weekStart: week.weekStart,
    value,
    total,
    events: week.events,
    perDemo,
    base: week.base,
    gap: value === null ? "No units recorded" : null,
    detail:
      total === null || perDemo === null
        ? null
        : mode === "perDemo"
          ? `${count(total)} sold / ${demos}`
          : `${demos}, ${formatStageValue(perDemo, "sold", "perDemo")} per ${noun}`,
  };
}

function conversionWeek(week: SalesWeek): StageWeek {
  const value = week.sold > 0 && week.base > 0 ? (week.pct ?? null) : null;
  return {
    weekStart: week.weekStart,
    value,
    total: week.sold > 0 ? week.sold : null,
    events: week.events,
    perDemo: null,
    base: week.base,
    gap:
      value !== null
        ? null
        : week.sold > 0
          ? "Nothing counted for conversion"
          : "No units recorded",
    detail:
      value === null ? null : `${count(week.sold)} sold of ${count(week.base)} counted for conversion`,
  };
}

function eventsWeek(week: SampledWeek): StageWeek {
  return {
    weekStart: week.weekStart,
    value: week.approvedEvents,
    total: week.approvedEvents,
    events: week.approvedEvents,
    perDemo: null,
    base: null,
    gap: null,
    detail:
      week.approvedRecaps > week.approvedEvents
        ? plural(week.approvedRecaps, "approved recap")
        : null,
  };
}

export interface StageSeriesInput {
  metric: StageMetric;
  mode?: StageMode;
  noun?: StageNoun;
  sampledWeeks: ReadonlyArray<SampledWeek>;
  salesWeeks?: ReadonlyArray<SalesWeek>;
}

export function stageWeeks({
  metric,
  mode = "total",
  noun = "demo",
  sampledWeeks,
  salesWeeks = [],
}: StageSeriesInput): StageWeek[] {
  if (metric === "sold") return salesWeeks.map((w) => soldWeek(w, mode, noun));
  if (metric === "conversion") return salesWeeks.map(conversionWeek);
  if (metric === "events") return sampledWeeks.map(eventsWeek);
  return sampledWeeks.map((w) => sampledWeek(w, mode, noun));
}

/**
 * One figure for a run of weeks. Rates are a ratio of the sums, never an
 * average of weekly averages, and count weeks whose demos recorded no units.
 * Totals are the average week that has a figure.
 */
export function averageWeek(
  weeks: ReadonlyArray<StageWeek>,
  metric: StageMetric,
  mode: StageMode,
): number | null {
  const recorded = weeks.filter((w) => w.value !== null).length;
  if (recorded === 0) return null;
  const sum = (pick: (w: StageWeek) => number | null) =>
    weeks.reduce((total, w) => total + (pick(w) ?? 0), 0);
  if (metric === "conversion") {
    const base = sum((w) => w.base);
    return base > 0 ? (sum((w) => w.total) / base) * 100 : null;
  }
  if (mode === "perDemo") return average(sum((w) => w.total), sum((w) => w.events));
  return sum((w) => w.total) / recorded;
}

/** Ranges longer than this many days draw months. */
const MAX_WEEKLY_DAYS = 26 * 7;

export function chartUnit(startDate: string, endDate: string): StageUnit {
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
  return days > MAX_WEEKLY_DAYS ? "month" : "week";
}

/** The server's months in the shape the chart draws. */
export function monthRows<T extends { readonly monthStart: string }>(
  months: ReadonlyArray<T> | null | undefined,
): Array<Omit<T, "monthStart"> & { weekStart: string }> {
  return (months ?? []).map(({ monthStart, ...row }) => ({ ...row, weekStart: monthStart }));
}

/** "Highest month: Aug (12,345). Average full month: 8,120." */
export function monthFacts(
  months: ReadonlyArray<StageWeek>,
  isPart: (index: number) => boolean,
  metric: StageMetric,
  mode: StageMode,
): string | null {
  const recorded = months.filter((m) => (m.value ?? 0) > 0);
  if (recorded.length < 2) return null;
  const show = (value: number) => formatStageValue(value, metric, mode);
  const name = (m: StageWeek) =>
    new Date(`${m.weekStart}T00:00:00`).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  const best = recorded.reduce((a, b) => ((b.value ?? 0) > (a.value ?? 0) ? b : a));
  const full = months.filter((_, i) => !isPart(i));
  const average =
    full.filter((m) => m.value !== null).length >= 2 ? averageWeek(full, metric, mode) : null;
  // A rate is not volume, so it has no light months.
  const light =
    mode === "total" && metric !== "conversion"
      ? full.filter((m) => (m.value ?? 0) > 0 && (m.value ?? 0) < (best.value ?? 0) * 0.15).length
      : 0;
  return [
    `Highest month: ${name(best)} (${show(best.value ?? 0)}).`,
    average === null ? null : `Average full month: ${show(average)}.`,
    light > 0
      ? `${plural(light, "month")} under 15% of the highest.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The prior period's bars by position: week 1 against week 1. */
export function alignPriorWeeks(
  length: number,
  prior: ReadonlyArray<StageWeek>,
): Array<StageWeek | null> {
  return Array.from({ length }, (_, i) => prior[i] ?? null);
}

/** "Nov 16", or "This week" for the one still in progress. */
export function weekLabel(weekStart: string, today: Date = new Date()): string {
  if (isCurrentWeekStart(weekStart, today)) return "This week";
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Aug", or "This month" for the one still in progress. */
export function monthLabel(
  monthStart: string,
  withYear: boolean,
  today: Date = new Date(),
): string {
  const [y, m] = monthStart.split("-").map(Number);
  if (today.getFullYear() === y && today.getMonth() === m - 1) return "This month";
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** The chart's title and the name of what its bars measure. */
export function stageChartCopy(
  metric: StageMetric,
  mode: StageMode = "total",
  noun: StageNoun = "demo",
  unit: StageUnit = "week",
): { title: string; measure: string; empty: string } {
  const noUnits = `No units recorded in these ${unit}s yet.`;
  if (metric === "events") {
    return noun === "event"
      ? { title: `Field events per ${unit}`, measure: "Field events", empty: NO_RECAPS_LINE }
      : { title: `Events run per ${unit}`, measure: "Events run", empty: NO_RECAPS_LINE };
  }
  if (metric === "conversion") {
    return {
      title: `Conversion by ${unit}`,
      measure: "Conversion %",
      empty: noUnits,
    };
  }
  if (metric === "sold") {
    return mode === "perDemo"
      ? { title: `Units sold per ${noun}, by ${unit}`, measure: `Average units per ${noun}`, empty: noUnits }
      : { title: `Units sold per ${unit}`, measure: "Units sold", empty: noUnits };
  }
  return mode === "perDemo"
    ? {
        title: `Consumers sampled per ${noun}, by ${unit}`,
        measure: `Average sampled per ${noun}`,
        empty: NO_RECAPS_LINE,
      }
    : { title: `Consumers sampled per ${unit}`, measure: "Consumers sampled", empty: NO_RECAPS_LINE };
}
