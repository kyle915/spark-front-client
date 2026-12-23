import { averagePerEvent } from "@/lib/consumerBreakdown";
import { MIN_COMPARE_RECAPS } from "@/lib/periodDelta";
import { formatStageValue, type SampledWeek, type StageNoun } from "./weeklyStageSeries";

const MOVED = 0.2;
const STEADY = 0.05;

interface Pair {
  people: number;
  recaps: number;
  events: number;
  perDemo: number | null;
}

export interface RecentChange {
  recent: Pair;
  before: Pair;
}

function pair(weeks: ReadonlyArray<SampledWeek>): Pair {
  const sum = (key: "consumers" | "approvedRecaps" | "approvedEvents" | "events") =>
    weeks.reduce((total, w) => total + Math.max(0, w[key]), 0);
  const people = sum("consumers");
  return {
    people,
    recaps: sum("approvedRecaps"),
    events: sum("approvedEvents"),
    perDemo: averagePerEvent(people, sum("events")),
  };
}

const moved = (now: number, was: number) => was > 0 && Math.abs(now - was) / was >= MOVED;

/**
 * The last two full weeks against the two before them. A long window can be up
 * overall while the program is slowing, and the headline change hides that.
 * Pass full weeks only. Silent unless both pairs have enough recaps to compare
 * and either the people sampled or the average per demo moved by a fifth.
 */
export function recentChange(fullWeeks: ReadonlyArray<SampledWeek>): RecentChange | null {
  if (fullWeeks.length < 4) return null;
  const recent = pair(fullWeeks.slice(-2));
  const before = pair(fullWeeks.slice(-4, -2));
  if (recent.recaps < MIN_COMPARE_RECAPS || before.recaps < MIN_COMPARE_RECAPS) return null;
  const perDemoMoved =
    recent.perDemo !== null && before.perDemo !== null && moved(recent.perDemo, before.perDemo);
  return moved(recent.people, before.people) || perDemoMoved ? { recent, before } : null;
}

/** Says how many demos there were, then whether each one did better or worse. */
export function recentChangeSentence(
  { recent, before }: RecentChange,
  noun: StageNoun = "demo",
): string {
  const n = (value: number) => value.toLocaleString("en-US");
  const demos = `Last 2 full weeks: ${n(recent.events)} ${noun}${
    recent.events === 1 ? "" : "s"
  } with approved recaps, ${n(before.events)} in the 2 before.`;
  if (recent.perDemo === null || before.perDemo === null) return demos;
  const shift = (recent.perDemo - before.perDemo) / before.perDemo;
  const verb = Math.abs(shift) <= STEADY ? "held steady" : shift > 0 ? "rose" : "fell";
  const show = (value: number) => formatStageValue(value, "sampled", "perDemo");
  return `${demos} People sampled per ${noun} ${verb} (${show(recent.perDemo)}, was ${show(before.perDemo)}).`;
}
