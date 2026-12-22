import { formatFriendlyDateRange } from "@/components/charts/programPerformanceHelpers";

export type PilotRangeKey = "all" | "30d" | "90d" | "ytd" | "custom";

export const PILOT_RANGE_OPTIONS: ReadonlyArray<{
  key: PilotRangeKey;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

function formatIsoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function resolvePilotPeriod(
  range: PilotRangeKey,
  customStart: string,
  customEnd: string,
  now: Date = new Date(),
): { periodStart: string | null; periodEnd: string | null } {
  if (range === "all") {
    return { periodStart: null, periodEnd: null };
  }
  if (range === "custom") {
    const start = customStart.trim() || null;
    const end = customEnd.trim() || null;
    if (start && end && start > end) {
      return { periodStart: end, periodEnd: start };
    }
    return { periodStart: start, periodEnd: end };
  }
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const periodEnd = formatIsoDay(end);
  if (range === "ytd") {
    return {
      periodStart: `${end.getFullYear()}-01-01`,
      periodEnd,
    };
  }
  const days = range === "30d" ? 29 : 89;
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  return {
    periodStart: formatIsoDay(start),
    periodEnd,
  };
}

/** Earlier than any visit in Spark. */
export const ALL_TIME_START = "2000-01-01";

/**
 * The buyer report endpoints read missing dates as "the last 28 days", so All
 * has to send real ones.
 */
export function resolveBuyerReportPeriod(
  range: PilotRangeKey,
  customStart: string,
  customEnd: string,
  now: Date = new Date(),
): { periodStart: string | null; periodEnd: string | null } {
  if (range === "all") {
    return { periodStart: ALL_TIME_START, periodEnd: formatIsoDay(now) };
  }
  return resolvePilotPeriod(range, customStart, customEnd, now);
}

export function buyerReportPeriodLabel(start: string, end: string): string {
  return start <= ALL_TIME_START ? "All time" : formatFriendlyDateRange(start, end);
}

/** A deck prints its dates, so All gives it the last 28 days instead. */
export function buyerDeckPeriod(
  start: string,
  end: string,
): { periodStart: string; periodEnd: string } {
  if (start > ALL_TIME_START) return { periodStart: start, periodEnd: end };
  const [y, m, d] = end.split("-").map(Number);
  return { periodStart: formatIsoDay(new Date(y, m - 1, d - 27)), periodEnd: end };
}
