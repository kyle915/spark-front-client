/**
 * Pure helpers for the Recurring Shift Series Generator on SparkRequestCreate.
 */

export type RecurringCadence = "once" | "weekly" | "biweekly";
export type ActiveRecurringCadence = Exclude<RecurringCadence, "once">;

export const MIN_RECURRING_OCCURRENCES = 2;
export const MAX_RECURRING_OCCURRENCES = 12;
export const DEFAULT_RECURRING_OCCURRENCES = 4;

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function clampRecurringOccurrences(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_RECURRING_OCCURRENCES;
  return Math.max(
    MIN_RECURRING_OCCURRENCES,
    Math.min(MAX_RECURRING_OCCURRENCES, Math.round(raw)),
  );
}

/**
 * Compute all scheduled visit dates (YYYY-MM-DD), including the anchor first
 * date, using local calendar arithmetic so DST transitions never shift a day.
 */
export function computeRecurringSeriesDates(
  startYmd: string,
  cadence: ActiveRecurringCadence,
  occurrences: number,
): string[] {
  const match = startYmd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const count = clampRecurringOccurrences(occurrences);
  const stepDays = cadence === "biweekly" ? 14 : 7;

  const dates: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(year, month, day + i * stepDays);
    if (Number.isNaN(dt.getTime())) break;
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    dates.push(iso);
  }
  return dates;
}

export function formatShortCalendarDate(ymd: string): string {
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = SHORT_MONTHS[monthIdx];
  if (!monthLabel || !Number.isFinite(day)) return ymd;
  return `${monthLabel} ${day}`;
}

/**
 * Format a compact live preview line for the recurring shift section, e.g.:
 * `"4 visits: Dec 12, Dec 19, Dec 26, Jan 2"`.
 */
export function formatRecurringDatePreview(
  dates: ReadonlyArray<string>,
): string {
  if (dates.length === 0) return "";
  const formatted = dates.map(formatShortCalendarDate);
  const noun = dates.length === 1 ? "visit" : "visits";
  return `${dates.length} ${noun}: ${formatted.join(", ")}`;
}

export function formatRecurringSuccessToast(
  cadence: ActiveRecurringCadence,
  totalVisits: number,
): string {
  const count = clampRecurringOccurrences(totalVisits);
  const cadenceLabel = cadence === "biweekly" ? "biweekly" : "weekly";
  return `Created ${count}-visit ${cadenceLabel} series`;
}
