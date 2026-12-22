import { Link } from "react-router";
import { PlanStatusText } from "./PlanStatusText";
import { shortPlanWindow, type PlanPipeline, type PlanStatus } from "./planHealth";

export type TimelinePlan = {
  id: string;
  uuid: string;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  pipeline: PlanPipeline;
};

const DAY = 86_400_000;
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();

/** Every dated plan against the calendar, with today marked. */
export function PlanTimeline<T extends TimelinePlan>({
  plans,
  statusOf,
  now = new Date(),
}: {
  plans: readonly T[];
  statusOf: (plan: T) => PlanStatus;
  now?: Date;
}) {
  const dated = plans
    .filter((p) => p.startDate || p.endDate)
    .map((p) => ({
      plan: p,
      from: day((p.startDate || p.endDate)!),
      to: day((p.endDate || p.startDate)!),
    }))
    .sort((a, b) => a.from - b.from);
  const undated = plans.length - dated.length;
  const today = now.getTime();
  const first = new Date(Math.min(today, ...dated.map((d) => d.from)));
  const last = new Date(Math.max(today, ...dated.map((d) => d.to)));
  const start = new Date(first.getFullYear(), first.getMonth(), 1).getTime();
  const end = new Date(last.getFullYear(), last.getMonth() + 1, 1).getTime();
  const pct = (t: number) => ((t - start) / (end - start)) * 100;
  const months: Date[] = [];
  for (
    let m = new Date(start);
    m.getTime() < end;
    m = new Date(m.getFullYear(), m.getMonth() + 1, 1)
  ) {
    months.push(m);
  }

  return (
    <div className="spark-card overflow-x-auto" data-testid="plans-timeline">
      <div style={{ minWidth: Math.max(720, 220 + months.length * 96) }}>
        <div className="plans-timeline-row" aria-hidden="true">
          <span />
          <div className="relative h-9">
            {months.map((m, i) => (
              <span
                key={m.getTime()}
                className="absolute top-0 h-full pl-2 pt-2.5 text-xs text-spark-meta whitespace-nowrap"
                style={{ left: `${pct(m.getTime())}%` }}
              >
                {m.toLocaleDateString("en-US", {
                  month: "short",
                  ...(i === 0 || m.getMonth() === 0 ? { year: "numeric" } : {}),
                })}
              </span>
            ))}
          </div>
        </div>
        {dated.map(({ plan, from, to }) => {
          const done = plan.pipeline.planned
            ? Math.min(1, plan.pipeline.executed / plan.pipeline.planned)
            : 0;
          return (
            <div key={plan.id} className="plans-timeline-row border-t border-spark-hairline">
              <div className="min-w-0 px-5 py-3">
                <Link
                  to={`/plans/${plan.uuid}`}
                  className="block truncate text-sm font-semibold text-spark-text no-underline hover:underline"
                >
                  {plan.name}
                </Link>
                <PlanStatusText status={statusOf(plan)} />
              </div>
              <div className="relative">
                {months.map((m) => (
                  <i
                    key={m.getTime()}
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-spark-hairline"
                    style={{ left: `${pct(m.getTime())}%` }}
                  />
                ))}
                <i
                  aria-hidden="true"
                  className="absolute inset-y-0"
                  style={{ left: `${pct(today)}%`, borderLeft: "1.5px solid var(--spark-text)" }}
                />
                <Link
                  to={`/plans/${plan.uuid}`}
                  className="plans-timeline-bar"
                  title={`${plan.name}, ${shortPlanWindow(plan.startDate, plan.endDate, now)}`}
                  aria-label={`${plan.name}, ${shortPlanWindow(plan.startDate, plan.endDate, now)}, ${plan.pipeline.executed} of ${plan.pipeline.planned} stops have a recap`}
                  style={{
                    left: `${pct(from)}%`,
                    width: `${Math.max(1.2, pct(to + DAY) - pct(from))}%`,
                  }}
                >
                  <span style={{ width: `${done * 100}%` }} />
                </Link>
              </div>
            </div>
          );
        })}
        <p className="m-0 border-t border-spark-hairline px-5 py-2.5 text-xs text-spark-meta">
          The dark part of each bar is the share of stops with a recap. The line marks today.
          {undated > 0
            ? ` ${undated} plan${undated === 1 ? " has" : "s have"} no dates and ${undated === 1 ? "is" : "are"} only in the list.`
            : ""}
        </p>
      </div>
    </div>
  );
}

export default PlanTimeline;
