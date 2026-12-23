import { describe, expect, it } from "vitest";
import {
  audienceGapLabel,
  changeBadge,
  computeRateDelta,
  formatRateDeltaLabel,
  givenChangeBadge,
  hiddenChangeNote,
  percentChange,
} from "./periodDelta";

describe("changeBadge", () => {
  it("prints the change with a full sentence for screen readers", () => {
    expect(
      changeBadge(
        percentChange({ current: 118, previous: 100, currentCount: 40, previousCount: 30 }),
      ),
    ).toEqual({
      direction: "up",
      label: "+18%",
      explanation: "Up 18% from 100 in the prior period",
    });
  });

  it("shows no badge for a hidden change", () => {
    const thin = percentChange({ current: 118, previous: 100, currentCount: 40, previousCount: 9 });
    expect(thin.note).toMatch(/9 approved recaps/);
    expect(changeBadge(thin)).toBeNull();
    expect(hiddenChangeNote([null, thin])).toBe(thin.note);
    expect(hiddenChangeNote([undefined])).toBeNull();
  });
});

describe("givenChangeBadge", () => {
  it("words a change from the API the same way", () => {
    expect(givenChangeBadge(18.4, "percent", "July")).toEqual({
      direction: "up",
      label: "+18%",
      explanation: "Up 18% from July",
    });
    expect(givenChangeBadge(-4.5, "points")).toEqual({
      direction: "down",
      label: "-4.5 pts",
      explanation: "Down 4.5 points from the prior period",
    });
    expect(givenChangeBadge(0.1, "points")?.label).toBe("No change");
  });

  it("shows nothing when the API sent no change", () => {
    expect(givenChangeBadge(null, "percent")).toBeNull();
    expect(givenChangeBadge(Number.NaN, "points")).toBeNull();
  });
});

describe("audienceGapLabel", () => {
  const asked = { firstTimeBase: 120, consumersSampled: 120 };
  const partial = { firstTimeBase: 40, consumersSampled: 120 };

  it("names the period whose recaps didn't all ask first-time", () => {
    expect(audienceGapLabel(asked, partial, "Sep 2026", "Aug 2026")).toBe("Aug 2026");
    expect(audienceGapLabel(partial, asked, "Sep 2026", "Aug 2026")).toBe("Sep 2026");
  });

  it("is null when both sides asked everywhere or a side has no program", () => {
    expect(audienceGapLabel(asked, asked, "Sep 2026", "Aug 2026")).toBeNull();
    expect(audienceGapLabel(asked, null, "Sep 2026", "Aug 2026")).toBeNull();
  });
});

describe("computeRateDelta", () => {
  it("reports a rate change in points, not relative %", () => {
    const d = computeRateDelta(23.8, 22.4, null);
    expect(d).toEqual({ kind: "pts", pts: 1.4 });
    expect(formatRateDeltaLabel(d)).toBe("+1.4 pts");
    expect(formatRateDeltaLabel(computeRateDelta(20, 21.3, null))).toBe(
      "-1.3 pts",
    );
    expect(formatRateDeltaLabel(computeRateDelta(20, 20.02, null))).toBe(
      "+0.0 pts",
    );
  });

  it("hides the change behind the shared sparse note", () => {
    const note = "Aug 4 – Sep 3, 2026 had only 9 recaps — % changes hidden.";
    const d = computeRateDelta(24, 6, note);
    expect(d).toEqual({ kind: "sparse", note });
    expect(formatRateDeltaLabel(d)).toBe("n/a");
  });

  it("is none when either rate is missing", () => {
    expect(computeRateDelta(24, null, null)).toEqual({ kind: "none" });
    expect(computeRateDelta(undefined, 20, undefined)).toEqual({ kind: "none" });
  });
});
