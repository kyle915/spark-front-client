const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Format a calendar date (`YYYY-MM-DD`) without UTC day-shifting, or any
 * parseable date/timestamp string. Returns `""` for missing or invalid input.
 */
export function formatCalendarDate(
  value: string | null | undefined,
  options?: Intl.DateTimeFormatOptions,
  locale = "en-US",
): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const ymd = YMD_RE.exec(trimmed);
  const d = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(
    locale,
    options ?? {
      month: "short",
      day: "numeric",
      year: "numeric",
    },
  );
}

/**
 * Format a `Date` as a local `YYYY-MM-DD` string.
 */
export function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
