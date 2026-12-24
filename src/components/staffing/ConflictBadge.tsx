import type { CandidateConflictDisplay } from "./conflictHelpers";

const TITLE = {
  double_booked: "This BA is already booked on an overlapping shift.",
  tight_travel: "Tight travel window between shifts.",
  same_day: "This BA is already on another shift that day.",
};

/** The mark beside somebody who has other work around this shift. */
export default function ConflictBadge({ conflict }: { conflict: CandidateConflictDisplay }) {
  if (conflict.kind === "none") return null;
  const tone = conflict.kind === "double_booked" ? "danger" : "warn";
  return (
    <span
      className="mono text-xs font-semibold shrink-0 tab-num"
      title={conflict.summary || TITLE[conflict.kind]}
      style={{
        color: tone === "danger" ? "var(--spark-danger-ink)" : "var(--spark-warn-badge-ink)",
        background: `var(--spark-${tone}-bg)`,
        border: `1px solid var(--spark-${tone}-border)`,
        borderRadius: "var(--spark-radius-control)",
        padding: "1px 7px",
      }}
    >
      {conflict.badgeLabel}
    </span>
  );
}
