import { describe, expect, it } from "vitest";
import {
  alignPriorWeeks,
  averageWeek,
  chartUnit,
  formatStageValue,
  monthFacts,
  monthLabel,
  monthRows,
  stageChartCopy,
  stageWeeks,
  supportsPerDemo,
  weekLabel,
  type SalesWeek,
  type SampledWeek,
} from "./weeklyStageSeries";

const sampled = (over: Partial<SampledWeek> = {}): SampledWeek => ({
  weekStart: "2026-11-02",
  consumers: 412,
  recaps: 11,
  events: 10,
  approvedRecaps: 12,
  approvedEvents: 11,
  ...over,
});
const sales = (over: Partial<SalesWeek> = {}): SalesWeek => ({
  weekStart: "2026-11-02",
  sold: 38,
  base: 120,
  recaps: 12,
  events: 12,
  pct: 31.7,
  ...over,
});
const only = (input: Parameters<typeof stageWeeks>[0]) => stageWeeks(input)[0];

describe("stageWeeks", () => {
  it("divides by that week's demos that recorded a count, not by its recaps", () => {
    const week = only({ metric: "sampled", mode: "perDemo", sampledWeeks: [sampled()] });
    expect(week.value).toBe(41);
    expect(week.detail).toBe("412 sampled / 10 demos");
    expect(
      only({ metric: "sampled", sampledWeeks: [sampled()] }).detail,
    ).toBe("10 demos, 41 per demo");
  });

  it("leaves a gap when nothing was recorded and says which kind", () => {
    const quiet = sampled({ consumers: 0, recaps: 0, events: 0, approvedRecaps: 0, approvedEvents: 0 });
    expect(only({ metric: "sampled", sampledWeeks: [quiet] })).toMatchObject({
      value: null,
      gap: "No approved recaps",
    });
    expect(
      only({ metric: "sampled", sampledWeeks: [{ ...quiet, approvedRecaps: 3, approvedEvents: 3 }] })
        .gap,
    ).toBe("No sample count recorded");
  });

  it("keeps a recorded zero as zero", () => {
    const zero = sampled({ consumers: 0 });
    expect(only({ metric: "sampled", sampledWeeks: [zero] }).value).toBe(0);
    expect(only({ metric: "sampled", mode: "perDemo", sampledWeeks: [zero] }).value).toBe(0);
  });

  it("never reads a week without units as 0 sold", () => {
    const blank = sales({ sold: 0, pct: null });
    for (const metric of ["sold", "conversion"] as const) {
      expect(only({ metric, sampledWeeks: [], salesWeeks: [blank] })).toMatchObject({
        value: null,
        gap: "No units recorded",
      });
    }
    expect(
      only({ metric: "conversion", sampledWeeks: [], salesWeeks: [sales({ base: 0, pct: null })] })
        .gap,
    ).toBe("Nothing counted for conversion");
  });

  it("uses the server's rate beside the counts it was made from, whatever the mode", () => {
    for (const mode of ["total", "perDemo"] as const) {
      expect(
        only({ metric: "conversion", mode, sampledWeeks: [], salesWeeks: [sales()] }),
      ).toMatchObject({ value: 31.7, detail: "38 sold of 120 counted for conversion" });
    }
  });

  it("counts every event with an approved recap as run, and zero when there were none", () => {
    expect(only({ metric: "events", sampledWeeks: [sampled()] })).toMatchObject({
      value: 11,
      detail: "12 approved recaps",
    });
    expect(
      only({ metric: "events", sampledWeeks: [sampled({ approvedRecaps: 0, approvedEvents: 0 })] })
        .value,
    ).toBe(0);
  });
});

describe("averageWeek", () => {
  const weeks = [sales({ sold: 20, base: 100, events: 2 }), sales({ sold: 0, base: 100, events: 3 })];
  it("is a ratio of the sums for rates", () => {
    const conversion = stageWeeks({ metric: "conversion", sampledWeeks: [], salesWeeks: weeks });
    expect(averageWeek(conversion, "conversion", "total")).toBe(10);
    const perDemo = stageWeeks({
      metric: "sold",
      mode: "perDemo",
      sampledWeeks: [],
      salesWeeks: weeks,
    });
    expect(averageWeek(perDemo, "sold", "perDemo")).toBe(4);
  });
  it("averages only the weeks that have a total", () => {
    const totals = stageWeeks({ metric: "sold", sampledWeeks: [], salesWeeks: weeks });
    expect(averageWeek(totals, "sold", "total")).toBe(20);
    expect(averageWeek([], "sold", "total")).toBeNull();
  });
});

describe("labels", () => {
  it("prints each figure in its own unit", () => {
    expect(formatStageValue(3.24, "sold", "perDemo")).toBe("3.2");
    expect(formatStageValue(41, "sampled", "perDemo")).toBe("41");
    expect(formatStageValue(0, "sampled", "perDemo")).toBe("0");
    expect(formatStageValue(20.66, "conversion")).toBe("20.7%");
    expect(formatStageValue(1234, "sampled")).toBe("1,234");
  });
  it("offers per demo only where it says something new", () => {
    expect(["sampled", "sold", "conversion", "events"].map((m) => supportsPerDemo(m as never))).toEqual(
      [true, true, false, false],
    );
  });
  it("names the week in progress", () => {
    const today = new Date(2026, 10, 4);
    expect(weekLabel("2026-11-02", today)).toBe("This week");
    expect(weekLabel("2026-10-26", today)).toBe("Oct 26");
  });
  it("matches the prior period by position", () => {
    const prior = stageWeeks({ metric: "sampled", sampledWeeks: [sampled()] });
    expect(alignPriorWeeks(2, prior)).toEqual([prior[0], null]);
  });
  it("titles say what the bars are", () => {
    expect(stageChartCopy("sampled").title).toBe("Consumers sampled per week");
    expect(stageChartCopy("sampled", "perDemo").title).toBe("Consumers sampled per demo, by week");
    expect(stageChartCopy("events", "total", "event").title).toBe("Field events per week");
  });
});

describe("months", () => {
  const month = (monthStart: string, consumers: number, events = 4) => {
    const { weekStart, ...row } = sampled({ consumers, events, recaps: events });
    void weekStart;
    return { ...row, monthStart };
  };

  it("draws months only past 26 weeks", () => {
    expect(chartUnit("2026-01-01", "2026-07-01")).toBe("week");
    expect(chartUnit("2026-01-01", "2026-07-02")).toBe("month");
    expect(chartUnit("2026-10-30", "2026-11-28")).toBe("week");
  });

  it("keeps the server's months as they are and names them", () => {
    const rows = monthRows([month("2026-08-01", 900), month("2026-09-01", 0)]);
    expect(rows.map((r) => [r.weekStart, r.consumers])).toEqual([
      ["2026-08-01", 900],
      ["2026-09-01", 0],
    ]);
    const today = new Date(2026, 8, 12);
    expect(monthLabel("2026-08-01", false, today)).toBe("Aug");
    expect(monthLabel("2026-08-01", true, today)).toBe("Aug 2026");
    expect(monthLabel("2026-09-01", true, today)).toBe("This month");
    expect(stageChartCopy("sampled", "total", "demo", "month").title).toBe(
      "Consumers sampled per month",
    );
    expect(stageChartCopy("sold", "perDemo", "demo", "month").title).toBe(
      "Units sold per demo, by month",
    );
  });

  it("names the highest month, the average full month and the light ones", () => {
    const months = stageWeeks({
      metric: "sampled",
      sampledWeeks: monthRows([
        month("2026-06-01", 100),
        month("2026-07-01", 2000),
        month("2026-08-01", 900),
        month("2026-09-01", 700),
      ]),
    });
    const lastIsPart = (i: number) => i === 3;
    expect(monthFacts(months, lastIsPart, "sampled", "total")).toBe(
      "Highest month: July 2026 (2,000). Average full month: 1,000. 1 month under 15% of the highest.",
    );
    expect(monthFacts(months.slice(0, 1), () => false, "sampled", "total")).toBeNull();
  });
});
