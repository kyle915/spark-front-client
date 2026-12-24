import SparkConfirm from "@/shared/SparkConfirm";
import type { OverlapTarget } from "./useAssignToShift";

/** Asks before somebody who already works at that time is booked again. */
export default function DoubleBookConfirm({
  targets,
  busy,
  onConfirm,
  onCancel,
}: {
  targets: ReadonlyArray<OverlapTarget>;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (targets.length === 0) return null;
  const one = targets.length === 1 ? targets[0].name : null;
  return (
    <SparkConfirm
      kicker="Double-booking conflict"
      title={one ? `Double-book ${one}?` : `Double-book ${targets.length} ambassadors?`}
      body={
        <div className="space-y-2.5">
          <p className="m-0">
            {one
              ? `${one} already has an overlapping shift scheduled.`
              : "These ambassadors already have overlapping shifts scheduled."}
          </p>
          <div
            className="rounded-xl p-3 space-y-1.5"
            style={{
              background: "var(--spark-danger-bg)",
              border: "1px solid var(--spark-danger-border)",
            }}
          >
            {targets.map((t) => (
              <div key={t.baId} className="text-xs">
                <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                  {t.name}
                </span>
                {t.summary ? (
                  <p className="m-0 mt-0.5" style={{ color: "var(--spark-danger-ink)" }}>
                    {t.summary}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          <p className="m-0 text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Confirm to override the conflict guard and double-book this shift.
          </p>
        </div>
      }
      confirmLabel="Assign anyway (double-book)"
      cancelLabel="Cancel"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
