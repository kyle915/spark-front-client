import { describe, expect, it } from "vitest";
import { percentChange, pointChange } from "./periodDelta";

const ok = { currentCount: 40, previousCount: 30, priorLabel: "the prior 30 days" };

describe("percentChange", () => {
  it.each([
    [1493, 1204, ok, "change", "+24%"],
    [600, 1200, ok, "change", "-50%"],
    [1000, 1001, ok, "flat", "No change"],
    [1100, 80, ok, "large", "Up from 80"],
    [480, 80, ok, "change", "+500%"],
    [120, 0, { ...ok, previousCount: 0 }, "new", "New"],
    [120, 30, { ...ok, previousCount: 9 }, "hidden", ""],
    [120, 30, { ...ok, currentCount: 9 }, "hidden", ""],
    [50, 0, ok, "hidden", ""],
    [0, 0, ok, "none", ""],
    [null, 10, ok, "none", ""],
  ] as const)("%s from %s is %s", (current, previous, counts, kind, text) => {
    expect(percentChange({ current, previous, ...counts })).toMatchObject({ kind, text });
  });

  it("says why a change is hidden and spells out one that is shown", () => {
    expect(percentChange({ current: 50, previous: 5, ...ok, previousCount: 1 }).note).toBe(
      "No change shown: the prior 30 days had 1 approved recap. A comparison needs at least 10.",
    );
    expect(percentChange({ current: 1493, previous: 1204, ...ok }).explanation).toBe(
      "Up 24% from 1,204 in the prior 30 days",
    );
  });
});

describe("the earlier value beside a change", () => {
  it.each([
    [1493, 1204, ok, "1,204"],
    [600, 1200, ok, "1,200"],
    [1000, 1001, ok, "1,001"],
    [70.4, 61.25, ok, "61.3"],
  ] as const)("%s from %s prints it", (current, previous, counts, previousText) => {
    expect(percentChange({ current, previous, ...counts }).previousText).toBe(previousText);
  });

  it.each([
    ["a jump that already names it", 1100, 80, ok],
    ["the first period with recaps", 120, 0, { ...ok, previousCount: 0 }],
    ["too few recaps", 120, 30, { ...ok, previousCount: 9 }],
    ["nothing before", 50, 0, ok],
    ["nothing at all", 0, 0, ok],
  ] as const)("leaves it out for %s", (_why, current, previous, counts) => {
    expect(percentChange({ current, previous, ...counts })).not.toHaveProperty("previousText");
  });

  it("does the same for a rate, with its percent sign", () => {
    const base = { currentBase: 2045, previousBase: 1500, ...ok };
    expect(pointChange({ current: 22.4, previous: 21, ...base }).previousText).toBe("21.0%");
    expect(pointChange({ current: 20, previous: 20.1, ...base }).previousText).toBe("20.1%");
    expect(
      pointChange({ current: 20, previous: 40, ...base, previousBase: 99 }),
    ).not.toHaveProperty("previousText");
    expect(pointChange({ current: null, previous: 40, ...base })).not.toHaveProperty("previousText");
  });
});

describe("pointChange", () => {
  it.each([
    [22.4, 21, 2045, 1500, "change", "+1.4 pts"],
    [20, 24.5, 2045, 1500, "change", "-4.5 pts"],
    [20, 20.1, 2045, 1500, "flat", "No change"],
    [20, 40, 2045, 99, "hidden", ""],
    [20, 40, null, null, "change", "-20.0 pts"],
    [null, 40, 2045, 1500, "none", ""],
  ] as const)("%s from %s", (current, previous, currentBase, previousBase, kind, text) => {
    expect(
      pointChange({ current, previous, currentBase, previousBase, ...ok }),
    ).toMatchObject({ kind, text });
  });

  it("is never New", () => {
    expect(pointChange({ current: 20, previous: 0, ...ok, previousCount: 0 }).kind).toBe("hidden");
  });
});
