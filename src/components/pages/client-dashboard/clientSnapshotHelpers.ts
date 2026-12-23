import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import { surveyRate } from "@/lib/consumerBreakdown";

export type ClientSnapshotHorizon = "30d" | "90d" | "ytd";

export type ClientAheadHorizon = 30 | 90;

export const SNAPSHOT_HORIZON_OPTIONS: ReadonlyArray<{
  key: ClientSnapshotHorizon;
  label: string;
}> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
];

/**
 * Maps the shared Client Home horizon (30d / 90d / YTD) to the forward
 * schedule lookahead window used by WeekAheadPanel & Top retailers.
 */
export function lookaheadDaysForHorizon(
  horizon: ClientSnapshotHorizon,
): ClientAheadHorizon {
  return horizon === "30d" ? 30 : 90;
}

/**
 * Computes proportional horizontal bar fill percentage (8%–100%) for ranked
 * retailer rows so low counts still show a legible bar while the leader fills 100%.
 */
export function retailerBarFillPct(count: number, maxCount: number): number {
  if (
    !Number.isFinite(count) ||
    !Number.isFinite(maxCount) ||
    count <= 0 ||
    maxCount <= 0
  ) {
    return 0;
  }
  return Math.min(100, Math.max(8, Math.round((count / maxCount) * 100)));
}

export interface SnapshotHorizonWindow {
  startDate: string;
  endDate: string;
  priorStart: string;
  priorEnd: string;
  spanDays: number;
  heading: string;
  priorLabel: string;
  priorRangeDisplay: string;
  upcomingEndDate: string;
}

const fmtYmd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const fmtShortCalendarSpan = (startYmd: string, endYmd: string): string => {
  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ey, em, ed] = endYmd.split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return "";
  const s = new Date(sy, sm - 1, sd);
  const e = new Date(ey, em - 1, ed);
  const sameYear = sy === ey;
  const sStr = s.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const eStr = e.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${sStr} – ${eStr}`;
};

export function computeSnapshotHorizon(
  horizon: ClientSnapshotHorizon,
  now: Date = new Date(),
): SnapshotHorizonWindow {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start: Date;
  let heading: string;

  if (horizon === "ytd") {
    start = new Date(end.getFullYear(), 0, 1);
    heading = "This year";
  } else {
    const days = horizon === "90d" ? 90 : 30;
    start = new Date(end);
    start.setDate(end.getDate() - (days - 1));
    heading = `Last ${days} days`;
  }

  return snapshotWindow({ startDate: fmtYmd(start), endDate: fmtYmd(end), heading });
}

/** Any dates, with the ones they are compared with. */
export function snapshotWindow({
  startDate,
  endDate,
  heading,
}: Pick<SnapshotHorizonWindow, "startDate" | "endDate" | "heading">): SnapshotHorizonWindow {
  const prior = computePriorDateWindow(startDate, endDate);

  const [year, month, day] = endDate.split("-").map(Number);
  const end = new Date(year, month - 1, day);
  const upcomingEnd = new Date(end);
  upcomingEnd.setDate(end.getDate() + 90);

  if (!prior) {
    return {
      startDate,
      endDate,
      priorStart: startDate,
      priorEnd: startDate,
      spanDays: 30,
      heading,
      priorLabel: "prior window",
      priorRangeDisplay: "",
      upcomingEndDate: fmtYmd(upcomingEnd),
    };
  }

  return {
    startDate,
    endDate,
    priorStart: prior.startDate,
    priorEnd: prior.endDate,
    spanDays: prior.spanDays,
    heading,
    priorLabel: prior.shortLabel,
    priorRangeDisplay: fmtShortCalendarSpan(prior.startDate, prior.endDate),
    upcomingEndDate: fmtYmd(upcomingEnd),
  };
}

export function formatPriorCount(value: number | null | undefined): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return `prior ${Math.round(value).toLocaleString("en-US")}`;
}

export function formatPriorRate(pct: number | null | undefined): string | null {
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0) {
    return null;
  }
  const rounded = Math.round(pct * 10) / 10;
  const formatted = Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
  return `prior ${formatted}`;
}

/**
 * Converts a purchase-intent yes-count + asked-base pair into a 0..100
 * percentage (rounded to 1 decimal place), returning null when no consumers
 * were asked.
 */
export function computePurchaseIntentRatePct(
  yesCount: number | null | undefined,
  baseCount: number | null | undefined,
): number | null {
  if (
    typeof yesCount !== "number" ||
    !Number.isFinite(yesCount) ||
    typeof baseCount !== "number" ||
    !Number.isFinite(baseCount) ||
    baseCount <= 0
  ) {
    return null;
  }
  const clamped = Math.max(0, Math.min(100, (yesCount / baseCount) * 100));
  return Math.round(clamped * 10) / 10;
}

/**
 * A 0..100 rate from `eventDashboard.metrics` (`purchaseIntent` /
 * `brandAwareness`) to compare with another, or null when nobody was asked.
 * Not rounded here: the caller rounds what it prints.
 */
export function normalizeDashboardRatePct(
  ratePct: number | null | undefined,
  baseCount: number | null | undefined,
  count?: number | null,
): number | null {
  if (typeof baseCount !== "number" || !Number.isFinite(baseCount) || baseCount <= 0) return null;
  const rate = surveyRate(ratePct, baseCount, count);
  return rate === null ? null : Math.max(0, Math.min(100, rate));
}
