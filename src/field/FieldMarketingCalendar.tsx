import type { FmEvent } from "./fieldMarketingTypes";
import { isBooked, rowStatus } from "./fieldMarketingRules";

type Props = {
  month: string;
  events: FmEvent[];
  onMonth: (month: string) => void;
};

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const cursor = new Date(y, (m || 1) - 1 + delta, 1);
  return `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

export default function FieldMarketingCalendar({ month, events, onMonth }: Props) {
  const [year, mon] = month.split("-").map(Number);
  const first = new Date(year, (mon || 1) - 1, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, mon || 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: startPad }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const byDay = new Map<number, FmEvent[]>();
  for (const row of events) {
    if (!row.startsOn.startsWith(month)) continue;
    const day = Number(row.startsOn.slice(8, 10));
    const list = byDay.get(day) ?? [];
    list.push(row);
    byDay.set(day, list);
  }

  return (
    <section className="spark-card p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          className="spark-btn-ghost"
          onClick={() => onMonth(shiftMonth(month, -1))}
        >
          Prev
        </button>
        <p className="spark-title text-lg font-semibold">{monthLabel(month)}</p>
        <button
          type="button"
          className="spark-btn-ghost"
          onClick={() => onMonth(shiftMonth(month, 1))}
        >
          Next
        </button>
      </div>
      <div
        className="grid grid-cols-7 gap-1.5 text-[11px] font-semibold uppercase tracking-wider mb-1.5"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
          <div key={label} className="px-1.5 py-1">
            {label}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((day, index) => {
          const rows = day ? byDay.get(day) ?? [] : [];
          return (
            <div
              key={`${month}-${index}`}
              className="min-h-24 rounded-lg p-2"
              style={{
                background: day ? "var(--spark-bg)" : "transparent",
                border: day
                  ? "1px solid var(--spark-border)"
                  : "1px solid var(--spark-hairline)",
              }}
            >
              {day ? (
                <>
                  <p
                    className="text-xs font-semibold tabular-nums"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {day}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {rows.map((row) => {
                      const booked = isBooked(row);
                      return (
                        <li
                          key={row.id}
                          className="text-[11px] leading-snug rounded-md px-1.5 py-1"
                          style={
                            booked
                              ? {
                                  color: "var(--spark-ok-ink)",
                                  background: "var(--spark-ok-bg)",
                                  border: "1px solid var(--spark-ok-border)",
                                }
                              : {
                                  color: "var(--spark-text)",
                                  background: "var(--spark-surface)",
                                  border: "1px solid var(--spark-hairline)",
                                }
                          }
                          title={`${row.activityLabel} · ${row.marketLabel}`}
                        >
                          <span className="block truncate font-medium">{row.name}</span>
                          <span
                            className="block truncate text-[10px]"
                            style={{
                              color: booked
                                ? "var(--spark-ok-ink)"
                                : "var(--spark-text-meta)",
                            }}
                          >
                            {booked ? "Booked" : rowStatus(row)}
                            {row.marketLabel ? ` · ${row.marketLabel}` : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
