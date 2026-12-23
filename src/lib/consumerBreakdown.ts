/**
 * Shaping for the "consumers sampled" charts: the weekly trend and the
 * ranked splits by store, state and product. Pure functions over plain
 * rows, so they are unit-tested without a component or a generated Relay
 * file. Nothing here changes a number: it only decides what is drawn as a
 * bar, what is folded, and how a row with nothing recorded is named.
 */
export type SplitRow = {
  label: string;
  /**
   * "named" a real store / state, "venue" a festival or event activation
   * named by its event title, "other" a folded tail, "missing" nothing
   * recorded.
   */
  kind: string;
  consumers: number;
};

export type RankedBar = {
  label: string;
  value: number;
  /** Drawn quiet: context, not a ranked item. */
  context: boolean;
  /** A festival or event venue, not a store: ranked like one, marked as a venue. */
  venue?: boolean;
};

export type RankedSplit = {
  bars: RankedBar[];
  /** What the bars add up to, plus `aside`: always the split's whole total. */
  total: number;
  /** How many named rows exist in all (the bars show the largest few). */
  namedCount: number;
  /** Whether any bar drawn is an event venue. */
  hasVenue: boolean;
  /**
   * The folded tail when it is too large to draw beside the rows it would
   * dwarf. Said in words under the chart instead of as a bar.
   */
  aside: { count: number | null; value: number } | null;
};

/** Named rows shown before the tail is folded: 6 keeps the list short enough to print every value. */
export const TOP_ROWS = 6;

/** A folded tail this many times the top row is said in words, not drawn. */
const OTHER_BAR_LIMIT = 1.5;

/** Rows that name a place: a store / state, or an event venue. */
const isLabeled = (r: SplitRow) => r.kind === "named" || r.kind === "venue";

/**
 * A ranked list: the largest `keep` named rows (event venues rank with
 * them), then "Other", then the rows with nothing recorded under
 * `missingLabel`, which is always last and never the top bar however large
 * it is.
 */
export function rankedSplit(
  rows: readonly SplitRow[],
  opts: { missingLabel: string; keep?: number; namedCount?: number },
): RankedSplit {
  const keep = opts.keep ?? TOP_ROWS;
  const sum = (list: readonly SplitRow[]) => list.reduce((s, r) => s + r.consumers, 0);
  const named = rows.filter((r) => isLabeled(r) && r.consumers > 0);
  const missing = sum(rows.filter((r) => r.kind === "missing"));
  const alreadyFolded = sum(rows.filter((r) => r.kind === "other"));
  const namedCount = Math.max(opts.namedCount ?? 0, named.length);

  // Largest first (a stable sort keeps the server's order for ties).
  const sorted = [...named].sort((a, b) => b.consumers - a.consumers);
  const head = sorted.slice(0, keep).map((r) => ({
    label: r.label,
    value: r.consumers,
    venue: r.kind === "venue",
  }));
  const tail = sum(sorted.slice(keep)) + alreadyFolded;
  // A tail the server already folded hides how many rows are in it unless
  // the caller knows the full count.
  const tailCount =
    alreadyFolded > 0 && opts.namedCount === undefined
      ? null
      : Math.max(0, namedCount - head.length);

  const bars: RankedBar[] = head.map(({ label, value, venue }) => ({
    label,
    value,
    context: false,
    ...(venue ? { venue: true } : {}),
  }));
  const top = head[0]?.value ?? 0;
  const drawTail = tail > 0 && tail <= top * OTHER_BAR_LIMIT;
  if (drawTail) bars.push({ label: "Other", value: tail, context: true });
  if (missing > 0) bars.push({ label: opts.missingLabel, value: missing, context: true });

  return {
    bars,
    total: sum(rows),
    namedCount,
    hasVenue: head.some((r) => r.venue),
    aside: tail > 0 && !drawTail ? { count: tailCount, value: tail } : null,
  };
}

/**
 * A row name short enough for a chart's label column (about 18 characters
 * at 12px before the axis clips it). The cut is marked with an ellipsis.
 */
export function shortLabel(label: string, max = 18): string {
  const clean = label.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/[\s—–\-·,]+$/, "")}…`;
}

/** A whole name for a chart's axis, over as many lines as it needs. */
export function wrapLabel(label: string, max = 20): string[] {
  const lines: string[] = [];
  for (const word of label.trim().split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length < max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Marks an event venue on the chart's axis, after the name. */
export const VENUE_MARK = " (venue)";

/**
 * A bar's axis label: the short name, with "(venue)" after an event venue
 * so it is not read as a store. The whole label still fits the column.
 */
export function barLabel(bar: Pick<RankedBar, "label" | "venue">, max = 18): string {
  if (!bar.venue) return shortLabel(bar.label, max);
  return `${shortLabel(bar.label, Math.max(4, max - VENUE_MARK.length))}${VENUE_MARK}`;
}

/** A bar's tooltip title: the full name, and "event venue" for a venue. */
export const barTitle = (bar: Pick<RankedBar, "label" | "venue">): string =>
  bar.venue ? `${bar.label.trim()} · event venue` : bar.label.trim();

/** Indexes of the context bars, for `barSeries({ quiet })`. */
export const contextIndexes = (bars: readonly RankedBar[]): number[] =>
  bars.flatMap((b, i) => (b.context ? [i] : []));

const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** The Monday of `d`'s week, as a local date. */
export const mondayOf = (d: Date): Date => {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

/**
 * The last `weeks` finished Monday-to-Sunday weeks, ending on the Sunday
 * before `today`'s week. The week in progress is left out: its recaps are
 * still being approved, so its figure is low and would read as a drop.
 */
export function lastWeeksWindow(
  weeks: number,
  today: Date = new Date(),
): { startDate: string; endDate: string } {
  const start = mondayOf(today);
  start.setDate(start.getDate() - weeks * 7);
  const end = mondayOf(today);
  end.setDate(end.getDate() - 1);
  return { startDate: ymd(start), endDate: ymd(end) };
}

/**
 * The last `weeks` finished Monday-to-Sunday weeks PLUS the current in-progress
 * week through `today`, so trend charts can draw the current week as a dashed
 * provisional segment without waiting for Sunday night.
 */
export function weeksWindowWithCurrent(
  weeks: number,
  today: Date = new Date(),
): { startDate: string; endDate: string } {
  const start = mondayOf(today);
  start.setDate(start.getDate() - weeks * 7);
  return { startDate: ymd(start), endDate: ymd(today) };
}

/** Returns the index of the in-progress current week ("This week"), or null. */
export function findProvisionalWeekIndex(labels: readonly string[]): number | null {
  const idx = labels.findIndex((label) => label === "This week");
  return idx >= 0 ? idx : null;
}

/** Returns true when `weekStart` (YYYY-MM-DD) is the Monday of `today`'s in-progress week. */
export function isCurrentWeekStart(
  weekStart: string | null | undefined,
  today: Date = new Date(),
): boolean {
  if (!weekStart) return false;
  return weekStart === ymd(mondayOf(today));
}

/** Excludes rows belonging to `today`'s in-progress week so stats reflect completed weeks only. */
export function completedWeekRows<
  T extends { readonly weekStart?: string | null },
>(rows: ReadonlyArray<T>, today: Date = new Date()): T[] {
  const current = ymd(mondayOf(today));
  return rows.filter((row) => !row.weekStart || row.weekStart !== current);
}

/**
 * Labels and values for the weekly trend. A week is named by the day it
 * starts ("Oct 5"); the week still in progress is named "This week" so its
 * lower figure does not read as a drop.
 */
export function weeklyTrend(
  weeks: ReadonlyArray<{ weekStart: string; consumers: number }>,
  today: Date = new Date(),
): { labels: string[]; values: number[]; hasData: boolean } {
  const current = ymd(mondayOf(today));
  const labels = weeks.map((w) => {
    if (w.weekStart === current) return "This week";
    const [y, m, d] = w.weekStart.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  });
  const values = weeks.map((w) => w.consumers);
  return { labels, values, hasData: values.some((v) => v > 0) };
}

/** The rate from its own count, or null when no count belongs to it. */
function countedRate(
  rate: number,
  base: number | null | undefined,
  count: number | null | undefined,
): number | null {
  if (typeof base !== "number" || !(base > 0) || typeof count !== "number" || !(count >= 0)) {
    return null;
  }
  const exact = Math.min(100, (count / base) * 100);
  return Math.abs(exact - rate) <= 0.0501 ? exact : null;
}

/**
 * A survey rate as exactly as it is known, 0 to 100. The API rounds the rate it
 * sends, so the count behind it is used when it is sent too.
 */
export function surveyRate(
  rate: number | null | undefined,
  base: number | null | undefined,
  count?: number | null,
): number | null {
  if (typeof rate !== "number" || !Number.isFinite(rate)) return null;
  return countedRate(rate, base, count) ?? rate;
}

/**
 * A rate already rounded to one decimal, as a whole percent. One sent as 52.5
 * may have been 52.45 or 52.54, so which way it rounds is not known: it is
 * printed as it was sent.
 */
const wholePercent = (sent: number): string =>
  Math.abs((sent % 1) - 0.5) < 1e-6 ? `${sent.toFixed(1)}%` : `${Math.round(sent)}%`;

/**
 * A survey rate and what it was measured on: "62%" and "of 1,240 people
 * sampled where an answer was recorded". How many people were asked is not
 * recorded, so it is never claimed. `basis` is null when the base is unknown,
 * so the caller prints the rate alone.
 */
export function ofSampled(
  rate: number | null | undefined,
  base: number | null | undefined,
  count?: number | null,
): { rate: string; basis: string | null } | null {
  if (typeof rate !== "number" || !Number.isFinite(rate)) return null;
  const counted = countedRate(rate, base, count);
  const shown = counted === null ? wholePercent(rate) : `${Math.round(counted)}%`;
  if (typeof base !== "number" || !Number.isFinite(base) || base <= 0) {
    return { rate: shown, basis: null };
  }
  return {
    rate: shown,
    basis: `of ${Math.round(base).toLocaleString("en-US")} people sampled where an answer was recorded`,
  };
}

/**
 * The top products by samples handed out, with whatever the listed
 * products leave of the total folded into "Other".
 */
export function productSplit(
  items: ReadonlyArray<{ product: string; samples: number }>,
  totalSamples: number,
  keep: number = TOP_ROWS,
): RankedSplit {
  const listed = items.reduce((s, i) => s + i.samples, 0);
  // Products arrive as "Type — Name". The name alone is the label when it
  // still tells every product apart, so the type does not crowd it out.
  const bare = items.map((i) => i.product.split(" — ").slice(1).join(" — ").trim());
  const useBare = bare.every(Boolean) && new Set(bare).size === bare.length;
  const rows: SplitRow[] = items.map((i, n) => ({
    label: useBare ? bare[n] : i.product,
    kind: "named",
    consumers: i.samples,
  }));
  const beyond = Math.max(0, totalSamples - listed);
  if (beyond > 0) rows.push({ label: "", kind: "other", consumers: beyond });
  // How many products sit behind "Other" is not known from a top-N list.
  return rankedSplit(rows, { missingLabel: "", keep });
}

/** Whether a paged list came back short of everything that matches. */
export const isCutOff = (shown: number, total: number | null | undefined): boolean =>
  typeof total === "number" && total > shown;

/** Consumers sampled per event, not rounded: what a change is worked out from. */
export function averagePerEvent(total: number, events: number): number | null {
  return events > 0 && total > 0 ? total / events : null;
}

/**
 * Consumers sampled per event to print, or null when there is nothing to
 * divide. One decimal under ten, whole numbers above.
 */
export function perEvent(total: number, events: number): number | null {
  const each = averagePerEvent(total, events);
  if (each === null) return null;
  return each < 10 ? Math.round(each * 10) / 10 : Math.round(each);
}

/** "498 consumers across 6 events with an approved recap." */
export function perEventSentence(total: number, events: number): string {
  const n = (value: number) => value.toLocaleString("en-US");
  return `${n(total)} ${total === 1 ? "consumer" : "consumers"} across ${n(events)} ${
    events === 1 ? "event" : "events"
  } with an approved recap.`;
}
