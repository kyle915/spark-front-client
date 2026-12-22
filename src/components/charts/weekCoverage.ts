export interface WeekCoverage {
  from: string;
  to: string;
  /** Fewer than seven days of this week fall inside the range so far. */
  partial: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Which days of a Monday-to-Sunday bar are inside the selected range, up to today. */
export function weekCoverage(
  weekStart: string,
  rangeStart: string,
  rangeEnd: string,
  today: Date = new Date(),
): WeekCoverage {
  const sunday = parse(weekStart);
  sunday.setDate(sunday.getDate() + 6);
  const weekEnd = toYmd(sunday);
  // YYYY-MM-DD strings compare in date order.
  const from = rangeStart > weekStart && rangeStart <= weekEnd ? rangeStart : weekStart;
  const last = [weekEnd, rangeEnd, toYmd(today)].filter((day) => day >= from).sort()[0];
  const to = last ?? weekEnd;
  return { from, to, partial: from > weekStart || to < weekEnd };
}

/** "Nov 22" or "Nov 22 – Nov 28". */
export function coverageLabel({ from, to }: WeekCoverage): string {
  const short = (ymd: string) =>
    parse(ymd).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return from === to ? short(from) : `${short(from)} – ${short(to)}`;
}
