import SparkInfoTip from "@/shared/SparkInfoTip";

export type ScorecardKpi = {
  key: string;
  label: string;
  detail: string;
  target: number;
  planned: number | null;
  logged: number | null;
  unit: string;
  note?: string | null;
};

function fmtNum(value: number | null | undefined): string {
  if (value == null) return "—";
  return value.toLocaleString();
}

function unitFor(value: number, unit: string): string {
  return value === 1 && unit.endsWith("s") ? unit.slice(0, -1) : unit;
}

function pctOf(logged: number | null, target: number): number {
  if (logged == null || target <= 0) return 0;
  return Math.round((logged / target) * 100);
}

/**
 * One scorecard bucket. Leads with the actual result (manual log, else
 * approved recaps on the plan) against the monthly target; the plan's
 * forecast is secondary and "No forecast" when no plan in scope gave one.
 */
export default function ScorecardKpiCard({
  kpi,
  loading = false,
  showTarget = true,
  className = "spark-card p-4 flex flex-col justify-between",
}: {
  kpi: ScorecardKpi;
  loading?: boolean;
  showTarget?: boolean;
  className?: string;
}) {
  const pct = pctOf(kpi.logged, kpi.target);
  const hasActual = kpi.logged != null;
  return (
    <article className={className}>
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.11em] leading-snug"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {kpi.label}
          </p>
          {kpi.detail ? (
            <SparkInfoTip
              note={kpi.detail}
              label={kpi.label}
              className="shrink-0 -mt-0.5"
            />
          ) : null}
        </div>
        <p className="tab-num text-[28px] lg:text-[32px] font-bold tracking-tight leading-none">
          <span
            style={{
              color: hasActual ? "var(--spark-text)" : "var(--spark-faint)",
            }}
          >
            {loading ? "…" : fmtNum(kpi.logged)}
          </span>
          {showTarget ? (
            <span
              className="text-sm font-medium ml-1"
              style={{ color: "var(--spark-text-meta)" }}
            >
              / {kpi.target.toLocaleString()}
            </span>
          ) : null}
        </p>
        <div className="mt-2.5 space-y-0.5">
          <p
            className="text-xs font-medium"
            style={{
              color: hasActual
                ? "var(--spark-text-secondary)"
                : "var(--spark-text-meta)",
            }}
          >
            Actual {unitFor(kpi.logged ?? 0, kpi.unit)}
            {hasActual ? "" : " · none yet"}
          </p>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            {kpi.planned == null
              ? "No forecast"
              : `Planned: ${kpi.planned.toLocaleString()} ${unitFor(kpi.planned, kpi.unit)}`}
          </p>
        </div>
        {showTarget ? (
          <div className="mt-3" aria-hidden>
            <div
              className="h-1.5 w-full rounded-full overflow-hidden"
              style={{ background: "var(--spark-surface-2)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.min(100, pct)}%`,
                  background:
                    pct >= 100 ? "var(--spark-ok-ink)" : "var(--spark-lime)",
                  minWidth: hasActual && (kpi.logged ?? 0) > 0 ? 4 : 0,
                }}
              />
            </div>
            <p
              className="mt-1.5 mono text-[10px] font-medium"
              style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
            >
              {pct}% OF TARGET
            </p>
          </div>
        ) : null}
      </div>
      {kpi.note ? (
        <p
          className="mt-3 pt-2.5 text-[11px] leading-snug"
          style={{
            color: "var(--spark-text-meta)",
            borderTop: "1px solid var(--spark-hairline)",
          }}
        >
          {kpi.note}
        </p>
      ) : null}
    </article>
  );
}
