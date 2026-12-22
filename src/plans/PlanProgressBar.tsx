import type { PlanPipeline } from "./planHealth";

/** One bar for the whole goal: recaps in, staffed, still to staff, still to schedule. */
export function PlanProgressBar({
  pipeline,
  targetCount,
  height = 6,
}: {
  pipeline: PlanPipeline;
  targetCount?: number | null;
  height?: number;
}) {
  const { planned, staffed, executed } = pipeline;
  const goal = Math.max(targetCount ?? 0, planned, 1);
  const segments = [
    { key: "in", n: executed, tone: "var(--spark-text)" },
    {
      key: "staffed",
      n: Math.max(0, staffed - executed),
      tone: "rgba(var(--spark-ink-rgb), 0.48)",
    },
    {
      key: "open",
      n: Math.max(0, planned - Math.max(staffed, executed)),
      tone: "rgba(var(--spark-ink-rgb), 0.22)",
    },
  ].filter((s) => s.n > 0);
  const label = `${planned} of ${goal} scheduled, ${staffed} staffed, ${executed} with a recap`;
  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className="flex w-full overflow-hidden rounded-[3px]"
      style={{ height, gap: 2, background: "rgba(var(--spark-ink-rgb), 0.07)" }}
    >
      {segments.map((s) => (
        <span
          key={s.key}
          style={{ width: `${(s.n / goal) * 100}%`, background: s.tone }}
        />
      ))}
    </div>
  );
}

export default PlanProgressBar;
