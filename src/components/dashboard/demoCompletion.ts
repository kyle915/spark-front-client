import type { DemoCompletionQuery } from "@api/queries/__generated__/DemoCompletionQuery.graphql";

export type Completion = NonNullable<DemoCompletionQuery["response"]["demoCompletion"]>;

export type CompletionStep = {
  key: string;
  label: string;
  count: number;
  /** What fell out before this step, or null when nothing did. */
  lost: string | null;
  to: string | null;
};

const demos = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "demo" : "demos"}`;

export function completionSteps(d: Completion): CompletionStep[] {
  const step = (
    key: string,
    label: string,
    count: number,
    before: number,
    reason: string,
    to: string | null = null,
  ): CompletionStep => {
    const lost = before - count;
    return { key, label, count, lost: lost > 0 ? `${demos(lost)} ${reason}` : null, to };
  };
  return [
    step("booked", "Booked or walk-up", d.booked, d.booked, ""),
    step("worked", "Worked", d.worked, d.booked, "with no check-in or recap"),
    step("filed", "Recap filed", d.filed, d.worked, "still owe a recap", "/recaps/missing"),
    step("approved", "Recap approved", d.approved, d.filed, "waiting for approval", "/recaps"),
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
