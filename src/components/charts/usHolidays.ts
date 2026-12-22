/** US holidays that move store traffic, worked out from the calendar. Nothing stored. */
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Day of the nth weekday (0 = Sunday) in a month (1-12). */
function nthWeekday(y: number, m: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

function lastMonday(y: number, m: number): number {
  const end = new Date(Date.UTC(y, m, 0));
  return end.getUTCDate() - ((end.getUTCDay() + 6) % 7);
}

export interface Holiday {
  date: string;
  name: string;
}

export function usHolidays(year: number): Holiday[] {
  return [
    { date: ymd(year, 1, 1), name: "New Year's Day" },
    { date: ymd(year, 5, lastMonday(year, 5)), name: "Memorial Day" },
    { date: ymd(year, 7, 4), name: "July 4th" },
    { date: ymd(year, 9, nthWeekday(year, 9, 1, 1)), name: "Labor Day" },
    { date: ymd(year, 11, nthWeekday(year, 11, 4, 4)), name: "Thanksgiving" },
    { date: ymd(year, 12, 25), name: "Christmas" },
  ];
}

/** Holidays inside the seven days starting at `weekStart` (YYYY-MM-DD). */
export function holidaysInWeek(weekStart: string): Holiday[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return [];
  const [y, m, d] = weekStart.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1, d + 6));
  const weekEnd = ymd(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate());
  const years = [...new Set([y, last.getUTCFullYear()])];
  return years
    .flatMap(usHolidays)
    .filter((h) => h.date >= weekStart && h.date <= weekEnd);
}

/** "Thanksgiving, Nov 26" */
export function holidayLabel({ date, name }: Holiday): string {
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${name}, ${day}`;
}
