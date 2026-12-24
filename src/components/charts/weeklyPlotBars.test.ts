import { describe, expect, it } from "vitest";
import { chartQuiet } from "@/lib/sparkChart";
import {
  axisLabels,
  barValueLabels,
  PRIOR_BARS_MAX,
  priorBars,
  priorLine,
  unnamedMarks,
  weeklyBarLook,
} from "./weeklyPlotBars";

const weeks = (n: number) => Array.from({ length: n }, (_, i) => `Week ${i + 1}`);

describe("how the weeks are drawn", () => {
  it.each([
    [4, { priorAsBars: true, named: true, maxBarThickness: 64 }],
    [8, { priorAsBars: true, named: true, maxBarThickness: 64 }],
    [9, { priorAsBars: true, named: false, maxBarThickness: 36 }],
    [13, { priorAsBars: true, named: false, maxBarThickness: 36 }],
    [14, { priorAsBars: false, named: false, maxBarThickness: 36 }],
  ])("%i of them", (count, look) => {
    expect(weeklyBarLook(count)).toEqual(look);
  });

  it("puts the earlier weeks to the left, with no figures on them", () => {
    const bars = priorBars({ name: "Prior 30d", values: [10, null, 30], capAt: null, maxBarThickness: 64 });
    expect(bars.type).toBe("bar");
    // Chart.js places a group by order, and dataset 0 must stay the current weeks.
    expect(bars.order).toBeLessThan(1);
    // valueLabels skips a dataset in this colour.
    expect(bars.borderColor).toBe(chartQuiet());
    expect(bars.data).toEqual([10, null, 30]);
  });

  it("stops the earlier bars at the top of a zoomed axis, and keeps a gap a gap", () => {
    const bars = priorBars({ name: "Prior 30d", values: [900, null, 30], capAt: 400, maxBarThickness: 64 });
    expect(bars.data).toEqual([400, null, 30]);
  });

  it("keeps the dashed line, and its gaps, for a long range", () => {
    const values = Array.from({ length: PRIOR_BARS_MAX + 1 }, (_, i) => (i === 0 ? null : i * 10));
    const line = priorLine({ name: "Prior 90d", values });
    expect(line.type).toBe("line");
    expect(line.data).toEqual(values);
    expect(line.spanGaps).toBe(false);
    expect(line.borderDash).toEqual([4, 4]);
  });
});

describe("the figure over each bar", () => {
  const show = (v: number) => v.toLocaleString("en-US");

  it("is the value recorded, and nothing where nothing was", () => {
    expect(barValueLabels({ values: [1204, null, 0, 88], show, skip: -1, capAt: null })).toEqual([
      "1,204",
      "",
      "0",
      "88",
    ]);
  });

  it("leaves out a bar that already has its own label", () => {
    expect(barValueLabels({ values: [1204, 900, 88], show, skip: 1, capAt: 1000 })).toEqual(["", "", "88"]);
  });
});

describe("the words under the bars", () => {
  const names = (n: number, at: number, name: string) =>
    Array.from({ length: n }, (_, i) => (i === at ? [name] : []));

  it("prints a holiday's name under its week, and says the last week is not over", () => {
    expect(
      axisLabels({
        labels: ["Nov 23", "Nov 30", "This week"],
        current: 2,
        holidays: names(3, 0, "Thanksgiving"),
        slot: 180,
        chartUnit: "week",
      }),
    ).toEqual([["Nov 23", "Thanksgiving"], "Nov 30", "This week, so far"]);
  });

  it("folds long words to fit a narrow week", () => {
    expect(
      axisLabels({
        labels: ["Jan 18", "This week"],
        current: 1,
        holidays: names(2, 0, "Independence Day"),
        slot: 84,
        chartUnit: "week",
      }),
    ).toEqual([
      ["Jan 18", "Independence", "Day"],
      ["This week,", "so far"],
    ]);
  });

  it("leaves words out before they run into each other, but never the current one", () => {
    const labels = [...weeks(12), "This week"];
    const shown = axisLabels({ labels, current: 12, holidays: null, slot: 24, chartUnit: "week" });
    expect(shown).toHaveLength(13);
    expect(shown[12]).toBe("So far");
    const at = shown.flatMap((text, i) => (text === "" ? [] : [i]));
    const steps = at.slice(1).map((i, n) => i - at[n]);
    expect(Math.min(...steps) * 24).toBeGreaterThanOrEqual(48);
  });

  it("names every one of a few weeks on a phone", () => {
    const labels = ["Nov 23", "Nov 30", "Dec 7", "Dec 14", "This week"];
    const shown = axisLabels({ labels, current: 4, holidays: null, slot: 50, chartUnit: "week" });
    expect(shown).toEqual([...labels.slice(0, 4), "So far"]);
  });

  it("gives a holiday its dot and its line where the week lost its words", () => {
    // New Year's to mid-February on a phone: every second week has no words under it.
    const labels = ["Dec 28", "Jan 4", "Jan 11", "Jan 18", "Jan 25", "Feb 1", "Feb 8", "This week"];
    const holidays = [["New Year's Day"], [], [], ["MLK Day"], [], [], ["Valentine's Day"], []];
    const marks = holidays.map((names) => names.map((name) => `${name}, 2027`));
    const phone = axisLabels({ labels, current: 7, holidays, slot: 40, chartUnit: "week" });
    const left = unnamedMarks(marks, holidays, phone);
    holidays.forEach((names, i) => {
      const printed = [phone[i]].flat().join(" ");
      if (names[0]) expect(printed.includes(names[0]) || left[i].length === 1, names[0]).toBe(true);
    });
    expect(left.flat().length).toBeGreaterThan(0);
    // With room for every name there is nothing left to mark.
    const wide = axisLabels({ labels, current: 7, holidays, slot: 180, chartUnit: "week" });
    expect(unnamedMarks(marks, holidays, wide).flat()).toEqual([]);
    // Over a long range no name is printed, so every holiday keeps its dot.
    expect(unnamedMarks(marks, null, wide)).toEqual(marks);
  });

  it("keeps every word when no week is in progress and there is room", () => {
    expect(
      axisLabels({ labels: weeks(4), current: -1, holidays: null, slot: 200, chartUnit: "week" }),
    ).toEqual(weeks(4));
  });

  it("reads as a month over a long range", () => {
    expect(
      axisLabels({ labels: ["Oct", "This month"], current: 1, holidays: null, slot: 200, chartUnit: "month" })[1],
    ).toBe("This month, so far");
  });
});
