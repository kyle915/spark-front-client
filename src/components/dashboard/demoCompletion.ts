import type { DemoCompletionQuery } from "@api/queries/__generated__/DemoCompletionQuery.graphql";

export type Completion = NonNullable<DemoCompletionQuery["response"]["demoCompletion"]>;
export type Reliability = NonNullable<DemoCompletionQuery["response"]["fieldReliability"]>;

export type CompletionStep = {
  key: string;
  label: string;
  count: number;
  /** What fell out before this step, or null when nothing did. */
  lost: string | null;
  /** True when some of it is late enough that a person has to act. */
  late: boolean;
  /** Where to work on it. The list there has its own dates, so its count can differ. */
  action: { to: string; label: string } | null;
};

/** Below this many a percentage swings too much to read. */
const MIN_FOR_PERCENT = 10;

export function reliabilityFigure(part: number, whole: number): string {
  if (whole <= 0) return "—";
  if (whole < MIN_FOR_PERCENT) return `${part} of ${whole}`;
  return `${Math.round((part / whole) * 100)}%`;
}

const demos = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "demo" : "demos"}`;

/** How much of what is still owed is more than a day old, said after "still owe a recap". */
function lateSuffix(late: number, owed: number): string {
  if (late <= 0) return ", none past 24 hours";
  if (late >= owed) return ", all past 24 hours";
  return `, ${late.toLocaleString("en-US")} past 24 hours`;
}

export function completionSteps(
  d: Completion,
  reliability: Reliability | null = null,
): CompletionStep[] {
  const unworked = d.booked - d.worked;
  const owed = d.worked - d.filed;
  const unapproved = d.filed - d.approved;
  // The two counts are read separately, so late is never shown above what is owed.
  const late = reliability ? Math.min(Math.max(reliability.recapsMissing, 0), owed) : 0;
  return [
    {
      key: "booked",
      label: "Booked or walk-up",
      count: d.booked,
      lost: null,
      late: false,
      action: null,
    },
    {
      key: "worked",
      label: "Worked",
      count: d.worked,
      lost: unworked > 0 ? `${demos(unworked)} with no check-in or recap` : null,
      late: false,
      action: null,
    },
    {
      key: "filed",
      label: "Recap filed",
      count: d.filed,
      lost:
        owed > 0
          ? `${demos(owed)} still ${owed === 1 ? "owes" : "owe"} a recap${reliability ? lateSuffix(late, owed) : ""}`
          : null,
      late: late > 0,
      action: { to: "/recaps/missing", label: "Missing recaps" },
    },
    {
      key: "approved",
      label: "Recap approved",
      count: d.approved,
      lost: unapproved > 0 ? `${demos(unapproved)} waiting for approval` : null,
      late: false,
      action: { to: "/recaps/list?status=needs_review", label: "Review recaps" },
    },
  ];
}

/** 0.4 → "under an hour", 20 → "20 hours", 60 → "2.5 days". */
export function clientWaitLabel(hours: number | null): string | null {
  if (hours == null || !Number.isFinite(hours)) return null;
  if (hours < 1) return "under an hour";
  if (hours < 48) {
    const h = Math.round(hours);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days} days`;
}
