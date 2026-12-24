import { describe, expect, it } from "vitest";
import {
  amongEnoughDemos,
  bestAnswer,
  bestSlice,
  cleanRates,
  efficiencyHeadline,
  formatStoreEfficiencyLabel,
  samplesPerHourText,
  type EfficiencyRow,
} from "./fieldEfficiency";

const row = (label: string, over: Partial<EfficiencyRow> = {}): EfficiencyRow => ({
  label,
  recaps: 3,
  sampled: 300,
  sold: 30,
  hours: 12,
  samplesPerHour: 25,
  unitsPerHour: 2.5,
  ...over,
});

describe("field efficiency", () => {
  it("shows a dash when there is no rate", () => {
    expect(samplesPerHourText(row("x", { samplesPerHour: null }))).toBe("—");
    expect(samplesPerHourText(row("x", { samplesPerHour: 12.34 }))).toBe("12.3");
  });

  it("holds a rate the clock cannot support", () => {
    const held = cleanRates(row("Chevron", { samplesPerHour: 5500, unitsPerHour: 2400, sold: 2400 }));
    expect(held.samplesPerHour).toBeNull();
    expect(held.unitsPerHour).toBeNull();
    expect(held.sold).toBe(2400);
    expect(samplesPerHourText(row("Albertsons", { samplesPerHour: 294.1 }))).toBe("—");
    expect(bestSlice([row("Fri", { unitsPerHour: 5500 }), row("Sat", { unitsPerHour: 3.1 })])?.label).toBe(
      "Sat",
    );
  });

  it("picks the best slice by units per hour, ignoring thin slices", () => {
    const best = bestSlice([
      row("Sat", { unitsPerHour: 4 }),
      row("Sun", { unitsPerHour: 9, recaps: 1 }), // one activation: not enough
      row("Fri", { unitsPerHour: 2 }),
    ]);
    expect(best?.label).toBe("Sat");
  });

  it("falls back to samples per hour when nothing sold", () => {
    const best = bestSlice([
      row("Morning", { unitsPerHour: 0, samplesPerHour: 10 }),
      row("Evening", { unitsPerHour: null, samplesPerHour: 40 }),
    ]);
    expect(best?.label).toBe("Evening");
  });

  it("returns nothing without clocked hours", () => {
    expect(bestSlice([row("Sat", { hours: 0 })])).toBeNull();
    expect(efficiencyHeadline([], [])).toBeNull();
  });

  it("writes a plain headline", () => {
    expect(
      efficiencyHeadline(
        [row("Sat", { unitsPerHour: 4 }), row("Tue", { unitsPerHour: 1 })],
        [row("Afternoon", { unitsPerHour: 5 }), row("Morning", { unitsPerHour: 2 })],
      ),
    ).toBe("Saturdays and afternoon shifts sell the most per hour.");
  });

  it("does not call a samples shift a sales leader", () => {
    expect(
      efficiencyHeadline(
        [row("Fri", { unitsPerHour: 3 })],
        [row("Midday", { unitsPerHour: null, samplesPerHour: 20 })],
      ),
    ).toBe("Fridays sell the most per hour. Midday shifts sample the most per hour.");
  });

  it("answers with the same row the headline names, and its own figure", () => {
    const days = [row("Sat", { unitsPerHour: 4, recaps: 12 }), row("Tue", { unitsPerHour: 1 })];
    expect(bestAnswer(days, true)).toMatchObject({
      row: { label: "Sat", recaps: 12 },
      figure: "4 units sold per staffed hour",
    });
    expect(
      bestAnswer(
        [row("Morning", { unitsPerHour: null, samplesPerHour: 40 }), row("Evening", { unitsPerHour: 0, samplesPerHour: 9 })],
        true,
      )?.figure,
    ).toBe("40 samples per staffed hour");
  });

  it("gives no answer when two rows read the same, or there is only one", () => {
    expect(bestAnswer([row("Sat", { unitsPerHour: 4.04 }), row("Sun", { unitsPerHour: 4.01 })], true)).toBeNull();
    expect(bestAnswer([row("Sat")], true)).toBeNull();
  });

  it("ranks by units a demo when no shift has clocked hours", () => {
    const day = (label: string, avgUnitsPerVisit: number | null, recaps = 5) => ({
      ...row(label, { hours: 0, unitsPerHour: null, samplesPerHour: null, recaps }),
      avgUnitsPerVisit,
    });
    expect(bestAnswer([day("Fri", 6.2), day("Sat", 9, 1), day("Sun", 3)], false)).toMatchObject({
      row: { label: "Fri" },
      figure: "6.2 units sold per demo",
    });
    expect(bestAnswer([day("Fri", null), day("Sun", 0)], false)).toBeNull();
  });

  it("cleans embedded walk-in dates and program suffixes from store labels", () => {
    expect(
      formatStoreEfficiencyLabel(
        "10/30/2026 - Symmes Road, Fairfield, OH 45014 (Jungle Jim's) · Retail Sampling",
      ),
    ).toBe("Jungle Jim's");
    expect(
      formatStoreEfficiencyLabel(
        "10/30/2026 - Symmes Road, Fairfield, OH 45014 · Event Activation",
      ),
    ).toBe("Symmes Road, Fairfield, OH 45014");
    expect(formatStoreEfficiencyLabel("Village Keg Wine & Spirit Shoppe")).toBe(
      "Village Keg Wine & Spirit Shoppe",
    );
  });

  it("says how many demos a day or time needs before it can be called best", () => {
    expect(amongEnoughDemos("Saturdays and midday shifts sell the most per hour.", "days and times")).toBe(
      "Among days and times with 2 or more demos, Saturdays and midday shifts sell the most per hour.",
    );
    expect(amongEnoughDemos("Midday shifts sell the most per hour.", "times of day")).toBe(
      "Among times of day with 2 or more demos, midday shifts sell the most per hour.",
    );
  });
});
