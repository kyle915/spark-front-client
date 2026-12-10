import { CalendarDays } from "lucide-react";

export type QuarterSummary = {
  quarter: string;
  months: string;
  consumers: number;
  purchases: number;
  conversion: number;
  color: string;
  border: string;
};

export default function QuarterSummaryCards({
  data,
}: {
  data: QuarterSummary[];
}) {
  return (
    <section
      aria-label="Quarterly performance summary"
      className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
    >
      {data.map((q, idx) => (
        <article
          key={q.quarter || idx}
          className="spark-card p-4 flex flex-col justify-between gap-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarDays
                size={15}
                strokeWidth={1.8}
                style={{ color: "var(--spark-text-meta)" }}
                aria-hidden="true"
              />
              <span
                className="display text-sm font-bold truncate"
                style={{ color: "var(--spark-text)" }}
              >
                {q.quarter}
              </span>
            </div>

            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap"
              style={{
                background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-meta)",
              }}
            >
              {q.months}
            </span>
          </div>

          <div>
            <p
              className="label-mini m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Conversion rate
            </p>
            <p
              className="display text-2xl font-bold tab-num m-0 mt-0.5"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {q.conversion}%
            </p>
          </div>

          <div
            className="grid grid-cols-2 gap-3 pt-3"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <div>
              <p
                className="label-mini m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Consumers
              </p>
              <p
                className="text-sm font-semibold tab-num m-0 mt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                {q.consumers.toLocaleString()}
              </p>
            </div>
            <div>
              <p
                className="label-mini m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Purchases
              </p>
              <p
                className="text-sm font-semibold tab-num m-0 mt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                {q.purchases.toLocaleString()}
              </p>
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
