/**
 * Pure filtering, sorting, summary, and clipboard brief helpers for
 * `SparkStaffingBoard.tsx` and `SparkPayroll.tsx`.
 */

export type StaffingQuickFilter =
  | "all"
  | "unstaffed"
  | "next_72h_gaps"
  | "staffed";

export interface StaffingBoardShiftLike {
  readonly eventId: string;
  readonly eventName: string;
  readonly brandName: string;
  readonly date?: string | null;
  readonly startTime?: string | null;
  readonly startLocal?: string | null;
  readonly endLocal?: string | null;
  readonly address?: string | null;
  readonly store?: string | null;
  readonly isStaffed: boolean;
  readonly assigned: ReadonlyArray<{ readonly name: string }>;
}

const HOURS_72_MS = 72 * 60 * 60 * 1000;

function shiftStartTimestampMs(
  shift: Pick<StaffingBoardShiftLike, "date" | "startTime">,
): number | null {
  if (shift.startTime) {
    const parsed = Date.parse(shift.startTime);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (shift.date) {
    const dayStr = String(shift.date).slice(0, 10);
    const parts = dayStr.split("-").map(Number);
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      // Noon local time avoids TZ midnight drift when checking 72h calendar horizon.
      return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0).getTime();
    }
  }
  return null;
}

export function isShiftNext72hGap(
  shift: Pick<StaffingBoardShiftLike, "isStaffed" | "date" | "startTime">,
  nowMs = Date.now(),
): boolean {
  if (shift.isStaffed) return false;
  const startMs = shiftStartTimestampMs(shift);
  if (startMs == null) return false;
  // Include shifts starting today (up to 6h ago for in-progress day) through +72h.
  return startMs >= nowMs - 6 * 60 * 60 * 1000 && startMs <= nowMs + HOURS_72_MS;
}

export function matchesStaffingQuickFilter(
  shift: Pick<StaffingBoardShiftLike, "isStaffed" | "date" | "startTime">,
  filter: StaffingQuickFilter,
  nowMs = Date.now(),
): boolean {
  switch (filter) {
    case "unstaffed":
      return !shift.isStaffed;
    case "next_72h_gaps":
      return isShiftNext72hGap(shift, nowMs);
    case "staffed":
      return shift.isStaffed;
    case "all":
    default:
      return true;
  }
}

export function countStaffingQuickFilters(
  shifts: ReadonlyArray<
    Pick<StaffingBoardShiftLike, "isStaffed" | "date" | "startTime">
  >,
  nowMs = Date.now(),
): Record<StaffingQuickFilter, number> {
  let unstaffed = 0;
  let next_72h_gaps = 0;
  let staffed = 0;
  for (const s of shifts) {
    if (s.isStaffed) {
      staffed += 1;
    } else {
      unstaffed += 1;
      if (isShiftNext72hGap(s, nowMs)) next_72h_gaps += 1;
    }
  }
  return {
    all: shifts.length,
    unstaffed,
    next_72h_gaps,
    staffed,
  };
}

function fmtIsoDayShort(iso: string | null | undefined): string {
  if (!iso) return "Unscheduled";
  const parts = String(iso).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return String(iso).slice(0, 10);
  }
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function fmtLocalClock(raw: string | null | undefined): string {
  if (!raw) return "";
  const m = String(raw).match(/(\d{1,2}):(\d{2})/);
  if (!m) return String(raw);
  const h = Number(m[1]);
  const min = m[2];
  if (!Number.isFinite(h)) return String(raw);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return min === "00" ? `${h12}${suffix}` : `${h12}:${min}${suffix}`;
}

export function formatOpenShiftsDispatchBrief(opts: {
  scopeLabel: string;
  rangeLabel: string;
  shifts: ReadonlyArray<StaffingBoardShiftLike>;
  nowMs?: number;
}): string {
  const nowMs = opts.nowMs ?? Date.now();
  const counts = countStaffingQuickFilters(opts.shifts, nowMs);
  const openShifts = opts.shifts.filter((s) => !s.isStaffed);

  const lines: string[] = [
    `Open Shifts Staffing Brief — ${opts.scopeLabel} (${opts.rangeLabel})`,
    `${counts.unstaffed} open shift${counts.unstaffed === 1 ? "" : "s"} out of ${counts.all} total · ${counts.next_72h_gaps} within next 72h · ${counts.staffed} staffed`,
  ];

  if (openShifts.length === 0) {
    lines.push("", "All shifts in this view are staffed.");
    return lines.join("\n");
  }

  const byDay = new Map<string, StaffingBoardShiftLike[]>();
  for (const s of openShifts) {
    const dayKey = s.date ? String(s.date).slice(0, 10) : "TBD";
    const list = byDay.get(dayKey) ?? [];
    list.push(s);
    byDay.set(dayKey, list);
  }

  const sortedDays = Array.from(byDay.keys()).sort();
  for (const dayKey of sortedDays) {
    const list = byDay.get(dayKey) ?? [];
    list.sort((a, b) =>
      `${a.brandName} ${a.store || a.eventName}`.localeCompare(
        `${b.brandName} ${b.store || b.eventName}`,
      ),
    );
    lines.push("", `${fmtIsoDayShort(dayKey)} (${list.length} open):`);
    for (const s of list) {
      const venue = (s.store || s.eventName || "Shift").trim();
      const start = fmtLocalClock(s.startLocal ?? s.startTime);
      const end = fmtLocalClock(s.endLocal);
      const timeStr = start && end ? `${start}–${end}` : start;
      const urgent = isShiftNext72hGap(s, nowMs) ? "[≤72h] " : "";
      const addr = s.address?.trim() ? ` · ${s.address.trim()}` : "";
      const timePart = timeStr ? ` (${timeStr})` : "";
      lines.push(`• ${urgent}${s.brandName} — ${venue}${timePart}${addr}`);
    }
  }

  return lines.join("\n");
}

/* ── Payroll Timesheet triage, sorting & closeout brief ── */

export type PayrollQuickFilter =
  | "all"
  | "flagged"
  | "unapproved"
  | "approved_unpaid"
  | "has_extras";

export type PayrollSortKey =
  | "name"
  | "shifts"
  | "hours"
  | "base_pay"
  | "extras"
  | "total_payout"
  | "status";

export type PayrollSortDir = "asc" | "desc";

export interface PayrollRowLike {
  readonly ambassadorUuid: string;
  readonly name: string;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly shifts: number;
  readonly hours: number;
  readonly estimatedPay?: number | null;
  readonly mileageReimbursement: number;
  readonly extensionPay: number;
  readonly expenseReimbursement: number;
  readonly referralBonus: number;
  readonly totalPayout?: number | null;
  readonly needsReview: boolean;
  readonly highHoursCheckWarnings: number;
  readonly geofenceMismatchMiles?: number | null;
  readonly approved: boolean;
  readonly paidAt?: string | null;
}

export function payrollRowExtrasTotal(r: PayrollRowLike): number {
  return (
    r.mileageReimbursement +
    r.extensionPay +
    r.expenseReimbursement +
    r.referralBonus
  );
}

export function payrollRowEffectiveTotal(r: PayrollRowLike): number | null {
  return r.totalPayout ?? r.estimatedPay ?? null;
}

export function isPayrollRowFlagged(
  r: PayrollRowLike,
  lookBaUuids?: ReadonlySet<string>,
): boolean {
  return Boolean(
    r.needsReview ||
      r.highHoursCheckWarnings > 0 ||
      (r.geofenceMismatchMiles != null && r.geofenceMismatchMiles > 0) ||
      lookBaUuids?.has(r.ambassadorUuid),
  );
}

function payrollStatusRank(r: PayrollRowLike): number {
  if (r.paidAt) return 3;
  if (r.approved) return 2;
  if (r.needsReview || r.highHoursCheckWarnings > 0) return 0;
  return 1;
}

export function countPayrollQuickFilters(
  rows: ReadonlyArray<PayrollRowLike>,
  lookBaUuids?: ReadonlySet<string>,
): Record<PayrollQuickFilter, number> {
  let flagged = 0;
  let unapproved = 0;
  let approved_unpaid = 0;
  let has_extras = 0;
  for (const r of rows) {
    if (isPayrollRowFlagged(r, lookBaUuids)) flagged += 1;
    if (!r.approved) unapproved += 1;
    if (r.approved && !r.paidAt) approved_unpaid += 1;
    if (payrollRowExtrasTotal(r) > 0) has_extras += 1;
  }
  return {
    all: rows.length,
    flagged,
    unapproved,
    approved_unpaid,
    has_extras,
  };
}

function compareNullablePayrollNum(
  a: number | null | undefined,
  b: number | null | undefined,
  dir: PayrollSortDir,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === "asc" ? a - b : b - a;
}

export function filterAndSortPayrollRows<T extends PayrollRowLike>(
  rows: ReadonlyArray<T>,
  opts: {
    query: string;
    statusFilter: PayrollQuickFilter;
    sortKey: PayrollSortKey | null;
    sortDir: PayrollSortDir;
    lookBaUuids?: ReadonlySet<string>;
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    switch (opts.statusFilter) {
      case "flagged":
        if (!isPayrollRowFlagged(r, opts.lookBaUuids)) return false;
        break;
      case "unapproved":
        if (r.approved) return false;
        break;
      case "approved_unpaid":
        if (!r.approved || Boolean(r.paidAt)) return false;
        break;
      case "has_extras":
        if (payrollRowExtrasTotal(r) <= 0) return false;
        break;
      case "all":
      default:
        break;
    }
    if (!q) return true;
    const hay = `${r.name} ${r.email ?? ""} ${r.phone ?? ""}`.toLowerCase();
    return hay.includes(q);
  });

  if (!opts.sortKey) return filtered;

  const sorted = [...filtered];
  const dir = opts.sortDir;
  sorted.sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case "name":
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        if (dir === "desc") cmp = -cmp;
        break;
      case "shifts":
        cmp = dir === "asc" ? a.shifts - b.shifts : b.shifts - a.shifts;
        break;
      case "hours":
        cmp = dir === "asc" ? a.hours - b.hours : b.hours - a.hours;
        break;
      case "base_pay":
        cmp = compareNullablePayrollNum(a.estimatedPay, b.estimatedPay, dir);
        break;
      case "extras": {
        const ea = payrollRowExtrasTotal(a);
        const eb = payrollRowExtrasTotal(b);
        cmp = dir === "asc" ? ea - eb : eb - ea;
        break;
      }
      case "total_payout":
        cmp = compareNullablePayrollNum(
          payrollRowEffectiveTotal(a),
          payrollRowEffectiveTotal(b),
          dir,
        );
        break;
      case "status": {
        const sa = payrollStatusRank(a);
        const sb = payrollStatusRank(b);
        cmp = dir === "asc" ? sa - sb : sb - sa;
        break;
      }
    }
    if (cmp !== 0) return cmp;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return sorted;
}

export interface PayrollSliceSummary {
  baCount: number;
  shifts: number;
  hours: number;
  basePay: number;
  extras: number;
  totalPayout: number;
  approvedCount: number;
  paidCount: number;
  unapprovedCount: number;
  flaggedCount: number;
}

export function summarizePayrollRows(
  rows: ReadonlyArray<PayrollRowLike>,
  lookBaUuids?: ReadonlySet<string>,
): PayrollSliceSummary {
  let shifts = 0;
  let hours = 0;
  let basePay = 0;
  let extras = 0;
  let totalPayout = 0;
  let approvedCount = 0;
  let paidCount = 0;
  let unapprovedCount = 0;
  let flaggedCount = 0;

  for (const r of rows) {
    shifts += r.shifts;
    hours += r.hours;
    basePay += r.estimatedPay ?? 0;
    const rowExtras = payrollRowExtrasTotal(r);
    extras += rowExtras;
    totalPayout += payrollRowEffectiveTotal(r) ?? 0;
    if (r.paidAt) paidCount += 1;
    if (r.approved) approvedCount += 1;
    else unapprovedCount += 1;
    if (isPayrollRowFlagged(r, lookBaUuids)) flaggedCount += 1;
  }

  return {
    baCount: rows.length,
    shifts,
    hours,
    basePay,
    extras,
    totalPayout,
    approvedCount,
    paidCount,
    unapprovedCount,
    flaggedCount,
  };
}

function fmtUsd(n: number): string {
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPayrollCloseoutBrief(opts: {
  startDate: string;
  endDate: string;
  tenantLabel: string;
  rows: ReadonlyArray<PayrollRowLike>;
  totalRowCount: number;
  lookBaUuids?: ReadonlySet<string>;
}): string {
  const s = summarizePayrollRows(opts.rows, opts.lookBaUuids);
  const scope =
    opts.rows.length < opts.totalRowCount
      ? `Filtered (${opts.rows.length} of ${opts.totalRowCount} BAs)`
      : `${s.baCount} BA${s.baCount === 1 ? "" : "s"}`;
  const lines: string[] = [
    `Payroll Closeout Brief — ${opts.tenantLabel} (${opts.startDate} to ${opts.endDate})`,
    `${scope} · ${s.shifts} shifts · ${s.hours.toFixed(2)}h · Base ${fmtUsd(s.basePay)} + Extras ${fmtUsd(s.extras)} = Total ${fmtUsd(s.totalPayout)}`,
    `Closeout state: ${s.paidCount} paid · ${s.approvedCount - s.paidCount} approved/unpaid · ${s.unapprovedCount} unapproved · ${s.flaggedCount} flagged`,
  ];

  const flaggedRows = opts.rows
    .filter((r) => isPayrollRowFlagged(r, opts.lookBaUuids))
    .slice(0, 6);
  if (flaggedRows.length > 0) {
    lines.push("", "Needs review before Wingspan closeout:");
    for (const r of flaggedRows) {
      const reasons: string[] = [];
      if (r.highHoursCheckWarnings > 0) {
        reasons.push(`${r.highHoursCheckWarnings} high warning${r.highHoursCheckWarnings === 1 ? "" : "s"}`);
      }
      if (r.geofenceMismatchMiles != null && r.geofenceMismatchMiles > 0) {
        reasons.push(`${r.geofenceMismatchMiles.toFixed(1)} mi geofence`);
      }
      if (r.needsReview && reasons.length === 0) reasons.push("needs review");
      if (opts.lookBaUuids?.has(r.ambassadorUuid) && reasons.length === 0) {
        reasons.push("hours check flag");
      }
      const total = payrollRowEffectiveTotal(r);
      lines.push(
        `• ${r.name}: ${r.hours.toFixed(2)}h · ${total != null ? fmtUsd(total) : "rate pending"} (${reasons.join(", ")})`,
      );
    }
  }

  return lines.join("\n");
}
