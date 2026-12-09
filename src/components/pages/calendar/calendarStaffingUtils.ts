import { type CalendarViewMode, ymdOf } from "./calendarGridUtils";
import type {
  CalendarBaWeekRow,
  CalendarDayLaborTotal,
  CalendarStaffingShift,
  CalendarStaffingWeekData,
} from "./calendarStaffingClient";

export interface CalendarViewTabOption {
  key: CalendarViewMode;
  label: string;
}

const BASE_VIEW_TABS: readonly CalendarViewTabOption[] = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
];

const ADMIN_VIEW_TABS: readonly CalendarViewTabOption[] = [
  ...BASE_VIEW_TABS,
  { key: "by_ba", label: "By BA" },
];

/**
 * Calendar view tabs: clients stay on Day / Week / Month; admins also see By BA.
 */
export function getCalendarViewTabs(
  isAdmin: boolean,
): readonly CalendarViewTabOption[] {
  return isAdmin ? ADMIN_VIEW_TABS : BASE_VIEW_TABS;
}

/* ───────────────── Coverage rail preference ───────────────── */

export type CoverageRailPref = "open" | "closed" | null;

const COVERAGE_RAIL_STORAGE_KEY = "@spark.calendar.coverageRail";

export function readCoverageRailPref(): CoverageRailPref {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COVERAGE_RAIL_STORAGE_KEY);
    if (raw === "open" || raw === "closed") return raw;
  } catch {
    // Ignore storage access errors in restricted browsers.
  }
  return null;
}

export function writeCoverageRailPref(next: "open" | "closed"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COVERAGE_RAIL_STORAGE_KEY, next);
  } catch {
    // Ignore storage access errors in restricted browsers.
  }
}

export function resolveCoverageRailOpen(opts: {
  userPref: CoverageRailPref;
  view: CalendarViewMode;
  openCoverRequestsCount: number;
}): boolean {
  if (opts.userPref === "open") return true;
  if (opts.userPref === "closed") return false;
  return opts.view === "by_ba" || opts.openCoverRequestsCount > 0;
}

/* ───────────────── Retail & Beverage Peak Holidays ───────────────── */

export interface UpcomingRetailHoliday {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Mon, May 25"
  daysAway: number;
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_SHORT = [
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

function utcDayNumber(year: number, month0: number, day: number): number {
  return Math.floor(Date.UTC(year, month0, day) / 86_400_000);
}

/** Nth weekday (0=Sun..6=Sat) in month0 (0=Jan..11=Dec) of a calendar year. */
function nthWeekdayOfMonth(
  year: number,
  month0: number,
  weekday: number,
  n: number,
): Date {
  const firstDow = new Date(year, month0, 1).getDay();
  const offset = (weekday - firstDow + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  return new Date(year, month0, day);
}

/** Last weekday (0=Sun..6=Sat) in month0 (0=Jan..11=Dec) of a calendar year. */
function lastWeekdayOfMonth(
  year: number,
  month0: number,
  weekday: number,
): Date {
  const lastDate = new Date(year, month0 + 1, 0);
  const diff = (lastDate.getDay() - weekday + 7) % 7;
  return new Date(year, month0, lastDate.getDate() - diff);
}

function formatHolidayShortLabel(d: Date): string {
  return `${WEEKDAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function retailHolidaysForYear(
  year: number,
): Array<{ id: string; name: string; dateObj: Date }> {
  const superBowl = nthWeekdayOfMonth(year, 1, 0, 2); // 2nd Sunday of February
  const memorialDay = lastWeekdayOfMonth(year, 4, 1); // Last Monday of May
  const laborDay = nthWeekdayOfMonth(year, 8, 1, 1); // 1st Monday of September
  const thanksgiving = nthWeekdayOfMonth(year, 10, 4, 4); // 4th Thursday of November
  const blackFriday = new Date(
    thanksgiving.getFullYear(),
    thanksgiving.getMonth(),
    thanksgiving.getDate() + 1,
  );

  return [
    { id: `${year}-new-years-day`, name: "New Year's Day", dateObj: new Date(year, 0, 1) },
    { id: `${year}-super-bowl`, name: "Super Bowl Sunday", dateObj: superBowl },
    { id: `${year}-memorial-day`, name: "Memorial Day", dateObj: memorialDay },
    { id: `${year}-juneteenth`, name: "Juneteenth", dateObj: new Date(year, 5, 19) },
    { id: `${year}-independence-day`, name: "Independence Day", dateObj: new Date(year, 6, 4) },
    { id: `${year}-labor-day`, name: "Labor Day", dateObj: laborDay },
    { id: `${year}-halloween`, name: "Halloween", dateObj: new Date(year, 9, 31) },
    { id: `${year}-thanksgiving`, name: "Thanksgiving", dateObj: thanksgiving },
    { id: `${year}-black-friday`, name: "Black Friday", dateObj: blackFriday },
    { id: `${year}-christmas-eve`, name: "Christmas Eve", dateObj: new Date(year, 11, 24) },
    { id: `${year}-christmas-day`, name: "Christmas Day", dateObj: new Date(year, 11, 25) },
    { id: `${year}-new-years-eve`, name: "New Year's Eve", dateObj: new Date(year, 11, 31) },
  ];
}

/**
 * Pure deterministic helper returning the next `count` US retail & beverage-peak
 * holidays on or after `anchorDate`, with exact calendar calculations for any year.
 */
export function upcomingRetailHolidays(
  anchorDate: Date,
  count = 4,
): UpcomingRetailHoliday[] {
  if (count <= 0) return [];
  const anchorY = anchorDate.getFullYear();
  const anchorM = anchorDate.getMonth();
  const anchorD = anchorDate.getDate();
  const anchorDayNum = utcDayNumber(anchorY, anchorM, anchorD);

  const yearsNeeded = Math.max(2, Math.ceil(count / 12) + 1);
  const candidates: UpcomingRetailHoliday[] = [];

  for (let offset = 0; offset < yearsNeeded; offset += 1) {
    for (const h of retailHolidaysForYear(anchorY + offset)) {
      const hDayNum = utcDayNumber(
        h.dateObj.getFullYear(),
        h.dateObj.getMonth(),
        h.dateObj.getDate(),
      );
      const daysAway = hDayNum - anchorDayNum;
      if (daysAway < 0) continue;
      candidates.push({
        id: h.id,
        name: h.name,
        date: ymdOf(h.dateObj),
        label: formatHolidayShortLabel(h.dateObj),
        daysAway,
      });
    }
  }

  candidates.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name));
  return candidates.slice(0, count);
}

export function formatDaysAwayLabel(daysAway: number): string {
  if (daysAway <= 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  return `In ${daysAway}d`;
}

/* ───────────────── Formatting & Aggregation Helpers ───────────────── */

export function formatStaffingHours(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, hours) : 0;
  return `${safe.toFixed(1)}h`;
}

export function formatLaborCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const hasCents = Math.abs(safe - Math.round(safe)) >= 0.005;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(safe);
}

function formatFallbackClockTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const m = trimmed.match(/(?:T|\s|^)(\d{1,2}):(\d{2})/);
  if (!m) return trimmed;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return trimmed;
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = ((hh + 11) % 12) + 1;
  return mm === 0 ? `${h12} ${ampm}` : `${h12}:${String(mm).padStart(2, "0")} ${ampm}`;
}

export function formatShiftTimeWindow(
  shift: Pick<
    CalendarStaffingShift,
    "startLocal" | "endLocal" | "startTime" | "endTime"
  >,
): string {
  const start = shift.startLocal?.trim() || formatFallbackClockTime(shift.startTime);
  const end = shift.endLocal?.trim() || formatFallbackClockTime(shift.endTime);
  if (start && end) return `${start}–${end}`;
  return start || end || "Time TBD";
}

export function formatShortYmd(ymd: string): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const d = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return formatHolidayShortLabel(d);
}

export function formatCoverDateTime(dateYmd: string, startTime: string | null): string {
  const day = formatShortYmd(dateYmd);
  const clock = formatFallbackClockTime(startTime);
  return clock ? `${day} · ${clock}` : day;
}

export function formatWeekRangeHeading(days: readonly Date[]): string {
  if (days.length === 0) return "";
  const first = days[0];
  const last = days[days.length - 1];
  const sameMonth =
    first.getMonth() === last.getMonth() &&
    first.getFullYear() === last.getFullYear();
  const startMonth = MONTH_SHORT[first.getMonth()].toUpperCase();
  const endMonth = MONTH_SHORT[last.getMonth()].toUpperCase();
  if (sameMonth) {
    return `${startMonth} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`;
  }
  return `${startMonth} ${first.getDate()} – ${endMonth} ${last.getDate()}, ${last.getFullYear()}`;
}

export function initialsForName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "BA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export interface StaffingWeekSummary {
  totalShifts: number;
  openCount: number;
  openHours: number;
  totalHours: number;
  totalEstimatedPay: number;
}

export function summarizeStaffingWeek(
  data: Pick<CalendarStaffingWeekData, "openShifts" | "baRows" | "dailyTotals">,
): StaffingWeekSummary {
  const openHours = data.openShifts.reduce((acc, s) => acc + s.hours, 0);
  if (data.dailyTotals.length > 0) {
    let totalShifts = 0;
    let openCount = 0;
    let totalHours = 0;
    let totalEstimatedPay = 0;
    for (const d of data.dailyTotals) {
      totalShifts += d.shiftCount;
      openCount += d.openCount;
      totalHours += d.totalHours;
      totalEstimatedPay += d.estimatedPay;
    }
    return {
      totalShifts,
      openCount: Math.max(openCount, data.openShifts.length),
      openHours,
      totalHours,
      totalEstimatedPay,
    };
  }
  const baShiftCount = data.baRows.reduce((acc, r) => acc + r.shifts.length, 0);
  const baHours = data.baRows.reduce((acc, r) => acc + r.totalHours, 0);
  const baPay = data.baRows.reduce((acc, r) => acc + r.estimatedPay, 0);
  return {
    totalShifts: baShiftCount + data.openShifts.length,
    openCount: data.openShifts.length,
    openHours,
    totalHours: baHours,
    totalEstimatedPay: baPay,
  };
}

function shiftMatchesQuery(shift: CalendarStaffingShift, q: string): boolean {
  const hay = `${shift.eventName} ${shift.store ?? ""} ${shift.brandName}`.toLowerCase();
  return hay.includes(q);
}

/**
 * Apply the Calendar toolbar's search query & "Unstaffed only" toggle cleanly
 * onto the By BA weekly staffing payload, recalculating daily totals when filtered.
 */
export function filterStaffingWeekData(
  data: CalendarStaffingWeekData,
  opts: { searchQuery: string; unstaffedOnly: boolean },
): CalendarStaffingWeekData {
  const q = opts.searchQuery.trim().toLowerCase();
  if (!q && !opts.unstaffedOnly) return data;

  const openShifts = q
    ? data.openShifts.filter((s) => shiftMatchesQuery(s, q))
    : data.openShifts;

  const baRows: CalendarBaWeekRow[] = opts.unstaffedOnly
    ? []
    : data.baRows
        .map((row) => {
          const nameMatches = row.name.toLowerCase().includes(q);
          const matchedShifts = nameMatches
            ? row.shifts
            : row.shifts.filter((s) => shiftMatchesQuery(s, q));
          if (!nameMatches && matchedShifts.length === 0) return null;
          if (matchedShifts.length === row.shifts.length) return row;
          const totalHours = matchedShifts.reduce((acc, s) => acc + s.hours, 0);
          const estimatedPay = matchedShifts.reduce(
            (acc, s) => acc + s.estimatedPay,
            0,
          );
          return {
            ...row,
            shifts: matchedShifts,
            totalHours,
            estimatedPay,
          };
        })
        .filter((r): r is CalendarBaWeekRow => r !== null);

  const byDate = new Map<string, CalendarDayLaborTotal>();
  for (const d of data.dailyTotals) {
    byDate.set(d.date, {
      date: d.date,
      shiftCount: 0,
      openCount: 0,
      totalHours: 0,
      estimatedPay: 0,
    });
  }
  const ensureDay = (date: string): CalendarDayLaborTotal => {
    const existing = byDate.get(date);
    if (existing) return existing;
    const created: CalendarDayLaborTotal = {
      date,
      shiftCount: 0,
      openCount: 0,
      totalHours: 0,
      estimatedPay: 0,
    };
    byDate.set(date, created);
    return created;
  };

  for (const s of openShifts) {
    const bucket = ensureDay(s.date);
    bucket.openCount += 1;
    bucket.shiftCount += 1;
    bucket.totalHours += s.hours;
    bucket.estimatedPay += s.estimatedPay;
  }
  for (const row of baRows) {
    for (const s of row.shifts) {
      const bucket = ensureDay(s.date);
      bucket.shiftCount += 1;
      bucket.totalHours += s.hours;
      bucket.estimatedPay += s.estimatedPay;
    }
  }

  return {
    ...data,
    openShifts,
    baRows,
    dailyTotals: Array.from(byDate.values()),
  };
}
