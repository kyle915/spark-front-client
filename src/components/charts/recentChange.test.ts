import { describe, expect, it } from "vitest";
import { recentChange, recentChangeSentence } from "./recentChange";
import type { SampledWeek } from "./weeklyStageSeries";

/** One week of `demos` demos that each sampled `each` people. */
const week = (demos: number, each: number, over: Partial<SampledWeek> = {}): SampledWeek => ({
  weekStart: "2026-11-02",
  consumers: demos * each,
  recaps: demos,
  events: demos,
  approvedRecaps: demos,
  approvedEvents: demos,
  ...over,
});
const say = (weeks: SampledWeek[]) => {
  const change = recentChange(weeks);
  return change ? recentChangeSentence(change) : null;
};

describe("recentChange", () => {
  it("separates fewer demos from weaker ones", () => {
    expect(say([week(14, 42), week(14, 42), week(6, 41), week(6, 41)])).toBe(
      "Last 2 full weeks: 12 demos with approved recaps, 28 in the 2 before. People sampled per demo held steady (41, was 42).",
    );
    expect(say([week(10, 41), week(10, 41), week(10, 24), week(10, 24)])).toBe(
      "Last 2 full weeks: 20 demos with approved recaps, 20 in the 2 before. People sampled per demo fell (24, was 41).",
    );
  });

  it("reports a rise the same way", () => {
    expect(say([week(10, 41), week(10, 41), week(10, 52), week(10, 52)])).toContain(
      "People sampled per demo rose (52, was 41).",
    );
  });

  it("needs ten approved recaps on both sides", () => {
    expect(say([week(10, 40), week(10, 40), week(4, 40), week(5, 40)])).toBeNull();
    expect(say([week(4, 40), week(5, 40), week(10, 40), week(10, 40)])).toBeNull();
    expect(say([week(10, 40), week(10, 40), week(5, 40), week(5, 40)])).not.toBeNull();
  });

  it("stays silent for small moves and for fewer than four full weeks", () => {
    expect(say([week(10, 40), week(10, 40), week(10, 42), week(10, 42)])).toBeNull();
    expect(say([week(20, 40), week(10, 10), week(10, 10)])).toBeNull();
  });

  it("leaves the average out when no count was recorded", () => {
    const uncounted = { consumers: 0, recaps: 0, events: 0 };
    expect(say([week(10, 40), week(10, 40), week(6, 0, uncounted), week(6, 0, uncounted)])).toBe(
      "Last 2 full weeks: 12 demos with approved recaps, 20 in the 2 before.",
    );
  });

  it("never says Down and never prints a percentage", () => {
    for (const text of [
      say([week(14, 42), week(14, 42), week(6, 41), week(6, 41)]),
      say([week(10, 41), week(10, 41), week(10, 24), week(10, 24)]),
    ]) {
      expect(text).not.toMatch(/down|%/i);
    }
  });
});
