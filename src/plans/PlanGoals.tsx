export type PlanGoalRow = {
  key: string;
  label: string;
  actual: number;
  goal?: number | null;
  money?: boolean;
};

const show = (n: number, money?: boolean) =>
  `${money ? "$" : ""}${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** Each number the plan set out to hit, next to where it stands. */
export function PlanGoals({ rows }: { rows: readonly PlanGoalRow[] }) {
  return (
    <dl className="m-0 divide-y divide-spark-hairline">
      {rows.map(({ key, label, actual, goal, money }) => (
        <div key={key} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-sm text-spark-secondary">{label}</dt>
            <dd className="m-0 text-sm text-spark-meta tab-num">
              <strong className="text-base font-semibold text-spark-text">
                {show(actual, money)}
              </strong>
              {goal ? ` of ${show(goal, money)}` : null}
            </dd>
          </div>
          {goal ? (
            <div
              aria-hidden="true"
              className="mt-2 h-1.5 overflow-hidden rounded-[3px]"
              style={{ background: "rgba(var(--spark-ink-rgb), 0.07)" }}
            >
              <span
                className="block h-full"
                style={{
                  width: `${Math.min(100, (actual / goal) * 100)}%`,
                  background: "var(--spark-text)",
                }}
              />
            </div>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

export default PlanGoals;
