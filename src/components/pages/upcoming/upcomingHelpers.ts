import { dayToDate } from "@/utils/venueDay";

/** Statuses that are the normal state of a scheduled event: no pill. */
const QUIET_STATUSES = new Set([
  "",
  "approved",
  "scheduled",
  "confirmed",
  "booked",
]);

const NON_RESCHEDULABLE_STATUSES = new Set([
  "cancelled",
  "canceled",
  "declined",
  "done",
  "completed",
]);

const EXCLUDED_REQUEST_STATUSES = new Set(["done", "completed", "declined"]);

export function formatUpcomingDayHeading(iso: string): string {
  return dayToDate(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/** Hour/minute of a venue wall-clock string ("2026-05-29T07:00:00" or "07:00"). */
export function parseVenueClock(
  raw: string | null | undefined,
): { h: number; m: string } | null {
  if (!raw) return null;
  const match = String(raw).match(/(?:T|\s|^)(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return { h: parseInt(match[1], 10), m: match[2] };
}

export function formatVenueClock(
  c: { h: number; m: string },
  withMeridiem: boolean,
): string {
  const h12 = ((c.h + 11) % 12) + 1;
  const base = c.m === "00" ? `${h12}` : `${h12}:${c.m}`;
  return withMeridiem ? `${base} ${c.h >= 12 ? "PM" : "AM"}` : base;
}

/**
 * "6:30 – 9 AM", "10:30 AM – 2 PM"; the start alone when there is no end.
 * `startFull` always carries AM/PM, for the phone layout where start and end
 * stack on two lines and a bare "7" would not read as a time.
 */
export function formatUpcomingTimeRange(
  startRaw: string | null | undefined,
  endRaw: string | null | undefined,
): { start: string; startFull: string; end: string } {
  const s = parseVenueClock(startRaw);
  const e = parseVenueClock(endRaw);
  if (!s) return { start: "Time TBD", startFull: "Time TBD", end: "" };
  const full = formatVenueClock(s, true);
  if (!e) return { start: full, startFull: full, end: "" };
  const sameHalf = s.h >= 12 === e.h >= 12;
  return {
    start: formatVenueClock(s, !sameHalf),
    startFull: full,
    end: formatVenueClock(e, true),
  };
}

export function isQuietUpcomingStatus(statusSlug: string): boolean {
  return QUIET_STATUSES.has(statusSlug);
}

export function isUpcomingRowReschedulable(row: {
  source: "event" | "request";
  statusSlug: string;
}): boolean {
  return (
    row.source === "event" && !NON_RESCHEDULABLE_STATUSES.has(row.statusSlug)
  );
}

export function groupUpcomingRowsByDay<T extends { date: string }>(
  rows: readonly T[],
): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const key = r.date.slice(0, 10);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
}

export function formatUpcomingLocation(
  name: string,
  retailer: string | null | undefined,
  address: string | null | undefined,
): string {
  const same = (a: string, b: string) =>
    a.trim().toLowerCase() === b.trim().toLowerCase();
  const parts: string[] = [];
  const r = (retailer ?? "").trim();
  const a = (address ?? "").trim();
  if (r && !same(r, name)) parts.push(r);
  if (a && !same(a, name) && !(r && same(a, r))) parts.push(a);
  return parts.join(" · ");
}

export function isDayInUpcomingWindow(
  day: string | null | undefined,
  today: string,
  end: string,
): boolean {
  if (!day) return false;
  return day >= today && day <= end;
}

export function shouldIncludeUpcomingRequest(
  req: { statusSlug: string; eventUuid?: string | null },
  seenEventUuids: ReadonlySet<string>,
): boolean {
  if (req.eventUuid && seenEventUuids.has(String(req.eventUuid))) return false;
  if (EXCLUDED_REQUEST_STATUSES.has(req.statusSlug)) return false;
  return true;
}

export function sortUpcomingRows<T extends { date: string; sortAt: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) => a.date.localeCompare(b.date) || a.sortAt.localeCompare(b.sortAt),
  );
}
