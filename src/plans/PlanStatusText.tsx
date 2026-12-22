import type { PlanStatus } from "./planHealth";

/**
 * Orange and a dot only when someone has to act. `quiet` keeps just the dot
 * orange, for a list where every line is a job.
 */
export function PlanStatusText({
  status,
  quiet = false,
}: {
  status: Pick<PlanStatus, "label" | "needsAction">;
  quiet?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm whitespace-nowrap ${
        status.needsAction ? "font-semibold" : ""
      }`}
      style={{
        color: !status.needsAction
          ? "var(--spark-text-secondary)"
          : quiet
            ? "var(--spark-text)"
            : "var(--spark-orange)",
      }}
    >
      {status.needsAction ? (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: "var(--spark-orange)" }}
        />
      ) : null}
      {status.label}
    </span>
  );
}

export default PlanStatusText;
