export type TrackerRecapFilter = "all" | "due" | "submitted" | "none";

export const VALID_TRACKER_RECAP_FILTERS: readonly TrackerRecapFilter[] = [
  "all",
  "due",
  "submitted",
  "none",
] as const;

export interface TrackerSliceRowLike {
  uuid: string;
  id: string;
  date: string;
  dateLabel: string;
  timeLabel: string;
  statusSlug: string;
  market: string;
  venue: string;
  address: string;
  type: string;
  skus: string[];
  openShiftsOpen: number;
  recapStatus: "submitted" | "due" | "none";
  recapCount: number;
  schedulingStatus: string;
  assignedBa: number;
  confirmedBa: number;
  planName: string | null;
  rmmLabel: string;
}

export interface TrackerSliceSummary {
  loadedCount: number;
  bookedCount: number;
  pendingCount: number;
  completedCount: number;
  declinedCount: number;
  staffedBookedCount: number;
  confirmedBookedCount: number;
  unstaffed72hCount: number;
  unstaffedUpcomingCount: number;
  openShiftsCount: number;
  overdueRecapsCount: number;
  submittedRecapsCount: number;
}

const TERMINAL_OR_CLOSED_SLUGS = new Set([
  "done",
  "completed",
  "declined",
  "cancelled",
  "canceled",
]);

const BOOKED_SLUGS = new Set(["approved", "scheduled"]);
const PENDING_SLUGS = new Set(["pending", "queue"]);
const COMPLETED_SLUGS = new Set(["done", "completed"]);
const DECLINED_SLUGS = new Set(["declined", "cancelled", "canceled"]);

const STATUS_DISPLAY: Record<string, string> = {
  active: "Active",
  pending: "Pending",
  queue: "Queue",
  approved: "Approved",
  scheduled: "Scheduled",
  done: "Done",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  all: "All statuses",
};

const DATE_RANGE_DISPLAY: Record<string, string> = {
  all: "All dates",
  next7: "Next 7 days",
  next30: "Next 30 days",
  next90: "Next 90 days",
  month: "This month",
  past7: "Past 7 days",
  past30: "Past 30 days",
};

/** Local calendar YYYY-MM-DD derived from a timestamp with optional whole-day offset. */
export function localIsoDayFromMs(nowMs: number, offsetDays = 0): string {
  const d = new Date(nowMs);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Drop-only product seeding / case drop requests do not carry a BA shift. */
export function isDropOnlyRequestType(
  typeName: string | null | undefined,
): boolean {
  return /\b(seeding|case\s*drop|product\s*drop)\b/i.test(typeName ?? "");
}

/** True when an active, non-drop-only request has zero ambassadors assigned. */
export function isActiveShiftUnstaffed(
  row: Pick<TrackerSliceRowLike, "assignedBa" | "statusSlug" | "type">,
): boolean {
  const slug = (row.statusSlug || "").trim().toLowerCase();
  if (TERMINAL_OR_CLOSED_SLUGS.has(slug)) return false;
  if (isDropOnlyRequestType(row.type)) return false;
  return (row.assignedBa ?? 0) <= 0;
}

/** Compute instant in-memory rollup metrics for the active filtered tracker slice. */
export function computeTrackerSliceSummary(
  rows: readonly TrackerSliceRowLike[],
  nowMs: number = Date.now(),
): TrackerSliceSummary {
  const todayIso = localIsoDayFromMs(nowMs, 0);
  const plus3DaysIso = localIsoDayFromMs(nowMs, 3);

  let bookedCount = 0;
  let pendingCount = 0;
  let completedCount = 0;
  let declinedCount = 0;
  let staffedBookedCount = 0;
  let confirmedBookedCount = 0;
  let unstaffed72hCount = 0;
  let unstaffedUpcomingCount = 0;
  let openShiftsCount = 0;
  let overdueRecapsCount = 0;
  let submittedRecapsCount = 0;

  for (const r of rows) {
    const slug = (r.statusSlug || "").trim().toLowerCase();
    const isoDay = (r.date || "").trim().slice(0, 10);

    if (BOOKED_SLUGS.has(slug)) {
      bookedCount += 1;
      if ((r.assignedBa ?? 0) > 0) staffedBookedCount += 1;
      if ((r.confirmedBa ?? 0) > 0) confirmedBookedCount += 1;
    } else if (PENDING_SLUGS.has(slug)) {
      pendingCount += 1;
    } else if (COMPLETED_SLUGS.has(slug)) {
      completedCount += 1;
    } else if (DECLINED_SLUGS.has(slug)) {
      declinedCount += 1;
    }

    if (isActiveShiftUnstaffed(r)) {
      if (!isoDay || isoDay >= todayIso) {
        unstaffedUpcomingCount += 1;
      }
      if (isoDay && isoDay >= todayIso && isoDay <= plus3DaysIso) {
        unstaffed72hCount += 1;
      }
    }

    openShiftsCount += Math.max(0, r.openShiftsOpen ?? 0);

    if (r.recapStatus === "due") {
      overdueRecapsCount += 1;
    } else if (r.recapStatus === "submitted") {
      submittedRecapsCount += 1;
    }
  }

  return {
    loadedCount: rows.length,
    bookedCount,
    pendingCount,
    completedCount,
    declinedCount,
    staffedBookedCount,
    confirmedBookedCount,
    unstaffed72hCount,
    unstaffedUpcomingCount,
    openShiftsCount,
    overdueRecapsCount,
    submittedRecapsCount,
  };
}

export interface TrackerFilterContextInput {
  activeStatus: string;
  dateRange: string;
  customRange?: { startDate: string; endDate: string } | null;
  marketFilter: string;
  schedulingFilter: string;
  recapFilter: TrackerRecapFilter;
  rmmLabel?: string | null;
  typeFilter: string;
  planName?: string | null;
  chain?: string | null;
  search: string;
  isClient?: boolean;
}

/** Build a compact, human-readable label summarizing the active tracker filter slice. */
export function formatTrackerFilterContextLabel(
  opts: TrackerFilterContextInput,
): string {
  const parts: string[] = [];

  const statusKey = (opts.activeStatus || "active").trim().toLowerCase();
  parts.push(STATUS_DISPLAY[statusKey] ?? opts.activeStatus);

  if (opts.dateRange === "custom" && opts.customRange) {
    parts.push(`${opts.customRange.startDate} to ${opts.customRange.endDate}`);
  } else {
    parts.push(DATE_RANGE_DISPLAY[opts.dateRange] ?? "All dates");
  }

  if (opts.marketFilter && opts.marketFilter !== "all") {
    parts.push(opts.marketFilter.toUpperCase());
  }

  if (opts.planName && opts.planName.trim()) {
    parts.push(`Plan: ${opts.planName.trim()}`);
  }

  if (opts.chain) {
    parts.push(opts.chain);
  }

  if (opts.schedulingFilter && opts.schedulingFilter !== "all") {
    if (opts.schedulingFilter === "__unstaffed") {
      parts.push(opts.isClient ? "Awaiting staffing" : "Unstaffed");
    } else if (opts.schedulingFilter === "__staffed") {
      parts.push("Staffed");
    } else if (opts.schedulingFilter === "already_scheduled") {
      parts.push("Scheduled with account");
    } else if (opts.schedulingFilter === "needs_scheduling") {
      parts.push("Needs scheduling");
    }
  }

  if (opts.recapFilter === "due") {
    parts.push("Recap due");
  } else if (opts.recapFilter === "submitted") {
    parts.push("Recap submitted");
  } else if (opts.recapFilter === "none") {
    parts.push("No recap yet");
  }

  if (
    opts.rmmLabel &&
    opts.rmmLabel.trim() &&
    opts.rmmLabel.trim().toLowerCase() !== "all"
  ) {
    parts.push(`RMM: ${opts.rmmLabel.trim()}`);
  }

  if (opts.typeFilter && opts.typeFilter !== "all") {
    parts.push(opts.typeFilter);
  }

  const q = opts.search.trim();
  if (q) {
    parts.push(`“${q}”`);
  }

  return parts.join(" · ");
}

function statusHumanLabel(slug: string): string {
  const key = (slug || "").trim().toLowerCase();
  return STATUS_DISPLAY[key] ?? (slug || "Pending");
}

function marketSuffix(market: string): string {
  const m = (market || "").trim();
  return m && m !== "—" ? ` · ${m}` : "";
}

function rmmSuffix(rmmLabel: string, isClient: boolean): string {
  if (isClient) return "";
  const label = (rmmLabel || "").trim();
  if (!label || label.toLowerCase() === "unassigned") return "";
  return ` · RMM: ${label}`;
}

export interface TrackerDispatchBriefInput {
  brandName: string;
  filterLabel: string;
  rows: readonly TrackerSliceRowLike[];
  matchingCount?: number;
  isClient?: boolean;
  nowMs?: number;
}

/** Format a paste-ready staffing, dispatch, and recap brief for ops/RMM or client threads. */
export function formatTrackerDispatchBrief(
  opts: TrackerDispatchBriefInput,
): string {
  const brand = (opts.brandName || "").trim() || "Brand";
  const filterLabel = (opts.filterLabel || "").trim() || "Active · All dates";
  const isClient = Boolean(opts.isClient);
  const nowMs = opts.nowMs ?? Date.now();
  const todayIso = localIsoDayFromMs(nowMs, 0);
  const plus3DaysIso = localIsoDayFromMs(nowMs, 3);

  const summary = computeTrackerSliceSummary(opts.rows, nowMs);
  const scopeSuffix =
    opts.matchingCount != null && opts.matchingCount > opts.rows.length
      ? ` (${opts.rows.length.toLocaleString("en-US")} of ${opts.matchingCount.toLocaleString("en-US")} matching loaded)`
      : "";

  const headline = isClient
    ? `${brand} — Schedule & Recap Brief (${filterLabel})`
    : `${brand} — Staffing & Dispatch Brief (${filterLabel})`;

  const pipelineLine = `• Pipeline: ${summary.loadedCount.toLocaleString("en-US")} ${
    summary.loadedCount === 1 ? "request" : "requests"
  }${scopeSuffix} — ${summary.bookedCount.toLocaleString("en-US")} booked, ${summary.pendingCount.toLocaleString("en-US")} pending approval${
    summary.completedCount > 0
      ? `, ${summary.completedCount.toLocaleString("en-US")} completed`
      : ""
  }`;

  const staffingLine = isClient
    ? `• Upcoming coverage: ${summary.staffedBookedCount.toLocaleString("en-US")} staffed · ${summary.unstaffed72hCount.toLocaleString("en-US")} awaiting staffing in next 72h (${summary.unstaffedUpcomingCount.toLocaleString("en-US")} upcoming awaiting staffing)`
    : `• Next 72h staffing: ${summary.unstaffed72hCount.toLocaleString("en-US")} unstaffed in next 72h (${summary.unstaffedUpcomingCount.toLocaleString("en-US")} upcoming unstaffed · ${summary.staffedBookedCount.toLocaleString("en-US")} staffed${
        summary.openShiftsCount > 0
          ? ` · ${summary.openShiftsCount.toLocaleString("en-US")} open shift ${
              summary.openShiftsCount === 1 ? "swap" : "swaps"
            }`
          : ""
      })`;

  const recapLine = `• Recaps: ${summary.overdueRecapsCount.toLocaleString("en-US")} overdue (past 30d) · ${summary.submittedRecapsCount.toLocaleString("en-US")} filed`;

  const lines: string[] = [headline, pipelineLine, staffingLine, recapLine];

  const unstaffedUpcoming = opts.rows
    .filter((r) => {
      if (!isActiveShiftUnstaffed(r)) return false;
      const isoDay = (r.date || "").trim().slice(0, 10);
      return !isoDay || isoDay >= todayIso;
    })
    .sort((a, b) => {
      const aDay = (a.date || "").trim().slice(0, 10);
      const bDay = (b.date || "").trim().slice(0, 10);
      const a72 = aDay && aDay >= todayIso && aDay <= plus3DaysIso ? 0 : 1;
      const b72 = bDay && bDay >= todayIso && bDay <= plus3DaysIso ? 0 : 1;
      if (a72 !== b72) return a72 - b72;
      if (aDay && bDay && aDay !== bDay) return aDay.localeCompare(bDay);
      if (aDay && !bDay) return -1;
      if (!aDay && bDay) return 1;
      return (a.venue || "").localeCompare(b.venue || "");
    });

  if (unstaffedUpcoming.length > 0) {
    lines.push(
      "",
      isClient ? "Awaiting staffing:" : "Priority unstaffed shifts:",
    );
    for (const r of unstaffedUpcoming.slice(0, 5)) {
      const timePart = r.timeLabel ? ` (${r.timeLabel})` : "";
      lines.push(
        `- ${r.dateLabel}${timePart} — ${r.venue}${marketSuffix(r.market)} [${statusHumanLabel(r.statusSlug)}]${rmmSuffix(r.rmmLabel, isClient)}`,
      );
    }
    if (unstaffedUpcoming.length > 5) {
      lines.push(`- …and ${unstaffedUpcoming.length - 5} more`);
    }
  }

  const pendingRows = opts.rows
    .filter((r) => PENDING_SLUGS.has((r.statusSlug || "").trim().toLowerCase()))
    .sort((a, b) => {
      const aDay = (a.date || "").trim().slice(0, 10);
      const bDay = (b.date || "").trim().slice(0, 10);
      if (aDay && bDay && aDay !== bDay) return aDay.localeCompare(bDay);
      if (aDay && !bDay) return -1;
      if (!aDay && bDay) return 1;
      return (a.venue || "").localeCompare(b.venue || "");
    });

  if (pendingRows.length > 0) {
    lines.push("", `Awaiting approval (${summary.pendingCount}):`);
    for (const r of pendingRows.slice(0, 5)) {
      const typePart = r.type && r.type !== "—" ? ` · ${r.type}` : "";
      lines.push(
        `- ${r.dateLabel} — ${r.venue}${marketSuffix(r.market)}${typePart}`,
      );
    }
    if (pendingRows.length > 5) {
      lines.push(`- …and ${pendingRows.length - 5} more`);
    }
  }

  const overdueRecaps = opts.rows
    .filter((r) => r.recapStatus === "due")
    .sort((a, b) => {
      const aDay = (a.date || "").trim().slice(0, 10);
      const bDay = (b.date || "").trim().slice(0, 10);
      if (aDay && bDay && aDay !== bDay) return bDay.localeCompare(aDay);
      return (a.venue || "").localeCompare(b.venue || "");
    });

  if (overdueRecaps.length > 0) {
    lines.push("", `Overdue recaps (${summary.overdueRecapsCount}):`);
    for (const r of overdueRecaps.slice(0, 5)) {
      lines.push(
        `- ${r.dateLabel} — ${r.venue}${marketSuffix(r.market)}${rmmSuffix(r.rmmLabel, isClient)}`,
      );
    }
    if (overdueRecaps.length > 5) {
      lines.push(`- …and ${overdueRecaps.length - 5} more`);
    }
  }

  return lines.join("\n");
}
