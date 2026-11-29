import { describe, expect, it } from "vitest";
import {
  computeBucketDelta,
  computeWeeklyRestingAggregate,
  computeWeeklyScrubReadout,
} from "./weeklyScrubMath";

describe("weeklyScrubMath", () => {
  it("computes resting aggregates for sampled, activations, and weighted avg", () => {
    const rows = [
      { consumers: 300, recaps: 3 }, // avg 100
      { consumers: 100, recaps: 2 }, // avg 50
    ];

    expect(computeWeeklyRestingAggregate(rows, "sampled")).toBe(400);
    expect(computeWeeklyRestingAggregate(rows, "activations")).toBe(5);
    // Weighted period average: (300 + 100) / (3 + 2) = 80 (never 100 + 50 = 150)
    expect(computeWeeklyRestingAggregate(rows, "avg")).toBe(80);
    expect(computeWeeklyRestingAggregate([], "avg")).toBe(0);
    expect(computeWeeklyRestingAggregate([{ consumers: 50, recaps: 0 }], "avg")).toBe(0);
  });

  it("handles positive, negative, flat, and division-by-zero bucket deltas without NaN or Infinity", () => {
    expect(computeBucketDelta(150, 100, "prev wk")).toEqual({
      direction: "up",
      label: "+50%",
      sublabel: "vs prev wk",
    });
    expect(computeBucketDelta(75, 100, "prev wk")).toEqual({
      direction: "down",
      label: "-25%",
      sublabel: "vs prev wk",
    });
    expect(computeBucketDelta(100, 100, "prev wk")).toEqual({
      direction: "flat",
      label: "Flat",
      sublabel: "vs prev wk",
    });

    // Division-by-zero safety
    expect(computeBucketDelta(42, 0, "prev wk")).toEqual({
      direction: "flat",
      label: "New",
      sublabel: "vs 0 prev wk",
    });
    expect(computeBucketDelta(0, 0, "prev wk")).toEqual({
      direction: "flat",
      label: "0%",
      sublabel: "vs prev wk",
    });

    // Null / non-finite safety
    expect(computeBucketDelta(42, null, "prev wk")).toBeNull();
    expect(computeBucketDelta(Number.NaN, 100, "prev wk")).toBeNull();
    expect(computeBucketDelta(100, Number.POSITIVE_INFINITY, "prev wk")).toBeNull();
  });

  it("returns resting aggregate and transitions cleanly across hovered buckets", () => {
    const rows = [
      { consumers: 120, recaps: 2 },
      { consumers: 180, recaps: 3 },
      { consumers: 90, recaps: 1 },
    ];
    const labels = ["Nov 2", "Nov 9", "Nov 16"];
    const values = [120, 180, 90];

    const resting = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: null,
    });
    expect(resting).toEqual({
      value: 390,
      contextLabel: "3-week total",
      delta: null,
      isHovering: false,
      note: null,
    });

    const firstWeek = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: 0,
    });
    expect(firstWeek).toEqual({
      value: 120,
      contextLabel: "Nov 2",
      delta: null,
      isHovering: true,
      note: "First week",
    });

    const secondWeek = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: 1,
    });
    expect(secondWeek).toEqual({
      value: 180,
      contextLabel: "Nov 9",
      delta: { direction: "up", label: "+50%", sublabel: "vs prev wk" },
      isHovering: true,
      note: null,
    });
  });

  it("supports avg metric resting vs hovered week without summing averages", () => {
    const rows = [
      { consumers: 300, recaps: 3 },
      { consumers: 100, recaps: 2 },
    ];
    const labels = ["Nov 2", "Nov 9"];
    const values = [100, 50];

    const resting = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "avg",
      hoveredIndex: null,
    });
    expect(resting.value).toBe(80);
    expect(resting.contextLabel).toBe("Period avg");

    const hovered = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "avg",
      hoveredIndex: 1,
    });
    expect(hovered).toEqual({
      value: 50,
      contextLabel: "Nov 9",
      delta: { direction: "down", label: "-50%", sublabel: "vs prev wk" },
      isHovering: true,
      note: null,
    });
  });

  it("aligns comparePrior resting and hovered deltas and handles null prior buckets", () => {
    const rows = [
      { consumers: 200, recaps: 2 },
      { consumers: 300, recaps: 3 },
      { consumers: 150, recaps: 1 },
    ];
    const priorRows = [
      { consumers: 100, recaps: 1 },
      { consumers: 200, recaps: 2 },
    ];
    const labels = ["Nov 2", "Nov 9", "Nov 16"];
    const values = [200, 300, 150];
    const alignedPrior = [100, 200, null];

    const resting = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: null,
      alignedPrior,
      priorRows,
      priorShortLabel: "prior 21d",
    });
    expect(resting.value).toBe(650);
    expect(resting.delta).toEqual({
      direction: "up",
      label: "+117%",
      sublabel: "vs prior 21d",
    });

    const hoveredAligned = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: 0,
      alignedPrior,
      priorRows,
      priorShortLabel: "prior 21d",
    });
    expect(hoveredAligned.delta).toEqual({
      direction: "up",
      label: "+100%",
      sublabel: "vs prior 21d",
    });

    const hoveredNullPrior = computeWeeklyScrubReadout({
      labels,
      values,
      rows,
      metric: "sampled",
      hoveredIndex: 2,
      alignedPrior,
      priorRows,
      priorShortLabel: "prior 21d",
    });
    expect(hoveredNullPrior).toEqual({
      value: 150,
      contextLabel: "Nov 16",
      delta: null,
      isHovering: true,
      note: "No prior 21d data",
    });
  });

  it("handles empty, all-zero, single-bucket, and out-of-bounds hoveredIndex safely", () => {
    const empty = computeWeeklyScrubReadout({
      labels: [],
      values: [],
      hoveredIndex: 0,
    });
    expect(empty).toEqual({
      value: 0,
      contextLabel: "No weeks",
      delta: null,
      isHovering: false,
      note: null,
    });

    const allZero = computeWeeklyScrubReadout({
      labels: ["Nov 2", "Nov 9"],
      values: [0, 0],
      hoveredIndex: 1,
    });
    expect(allZero).toEqual({
      value: 0,
      contextLabel: "Nov 9",
      delta: { direction: "flat", label: "0%", sublabel: "vs prev wk" },
      isHovering: true,
      note: null,
    });

    const singleRest = computeWeeklyScrubReadout({
      labels: ["This week"],
      values: [145],
      hoveredIndex: null,
    });
    expect(singleRest.value).toBe(145);
    expect(singleRest.isHovering).toBe(false);

    const singleHover = computeWeeklyScrubReadout({
      labels: ["This week"],
      values: [145],
      hoveredIndex: 0,
    });
    expect(singleHover).toEqual({
      value: 145,
      contextLabel: "This week",
      delta: null,
      isHovering: true,
      note: "Single week",
    });

    for (const badIndex of [-1, 5, 1.5, Number.NaN]) {
      const clamped = computeWeeklyScrubReadout({
        labels: ["Nov 2", "Nov 9"],
        values: [100, 200],
        hoveredIndex: badIndex,
      });
      expect(clamped.isHovering).toBe(false);
      expect(clamped.value).toBe(300);
    }
  });
});
