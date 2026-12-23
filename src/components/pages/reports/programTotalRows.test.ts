import { describe, expect, it } from "vitest";
import { monthTable, totalRows } from "./programTotalRows";

type Comparison = Parameters<typeof totalRows>[0];

const program = (over = {}) => ({
  recaps: 40,
  demos: 38,
  consumersSampled: 1000,
  cansSold: 120,
  packsSold: 30,
  dryDemos: 0,
  dryPeopleEngaged: 0,
  firstTimeConsumers: 400,
  firstTimeBase: 1000,
  brandAwareConsumers: 300,
  willingToPurchase: 500,
  ...over,
});
const totals = (over = {}) => ({
  recaps: 40,
  consumersReached: 1000,
  samplesDistributed: 1000,
  productsSold: 150,
  cansSold: 120,
  packsSold: 30,
  totalEngagements: 1400,
  firstTimeConsumers: 400,
  brandAwareConsumers: 300,
  willingToPurchase: 500,
  program: program(),
  ...over,
});
const comparison = (over = {}) =>
  ({
    currentLabel: "Nov 1 – Nov 30, 2026",
    previousLabel: "Oct 1 – Oct 31, 2026",
    current: totals(),
    previous: totals({ program: program({ firstTimeConsumers: 200 }) }),
    months: [],
    ...over,
  }) as unknown as Comparison;
const row = (c: Comparison, key: string) => totalRows(c).find((r) => r.key === key);

describe("program totals", () => {
  it("gives every audience answer its value, its prior and its change", () => {
    expect(row(comparison(), "firstTime")).toMatchObject({
      value: 400,
      previous: 200,
      change: { kind: "change", text: "+100%" },
      metric: "first_time_consumers",
    });
    expect(totalRows(comparison()).map((r) => r.key)).toEqual([
      "firstTime",
      "brandAware",
      "willing",
      "cans",
      "packs",
      "totalEngagements",
      "recaps",
      "counted",
    ]);
  });

  it("counts every approved recap, and separately the recaps counted for conversion", () => {
    const c = comparison({
      // 28 approved, 24 of them counted for conversion, on 23 events.
      current: totals({ recaps: 28, program: program({ recaps: 24, demos: 23 }) }),
      previous: totals({ recaps: 24, program: program({ recaps: 23, demos: 22 }) }),
    });
    expect(row(c, "recaps")).toMatchObject({
      label: "Approved recaps",
      value: 28,
      previous: 24,
      change: { text: "+17%" },
    });
    expect(row(c, "counted")).toMatchObject({
      label: "Recaps counted for conversion",
      value: 24,
      previous: 23,
      note: "Retail and on-premise recaps that recorded people or samples, on 23 events",
    });
  });

  it("compares approved recaps even when none of the earlier ones counted for conversion", () => {
    const c = comparison({
      current: totals({ recaps: 28 }),
      previous: totals({ recaps: 20, program: program({ recaps: 0, demos: 0 }) }),
    });
    expect(row(c, "recaps")).toMatchObject({ previous: 20, change: { text: "+40%" } });
    expect(row(c, "counted")).toMatchObject({ previous: null });
  });

  it("shows no change for audience answers one period did not ask everywhere", () => {
    const c = comparison({
      previous: totals({ program: program({ firstTimeBase: 600 }) }),
    });
    expect(row(c, "firstTime")?.change).toBeNull();
    expect(row(c, "cans")?.change).not.toBeNull();
  });

  it("averages people sampled over the events that recorded a count", () => {
    const c = totalRows(comparison(), {
      now: { total: 900, events: 20, recaps: 22 },
      before: { total: 800, events: 20, recaps: 20 },
    }).find((r) => r.key === "perEvent");
    expect(c).toMatchObject({
      value: 45,
      previous: 40,
      note: "Across 20 events that recorded a count",
    });
    expect(c?.change?.text).toBe("+13%");
  });

  it("works the change in the average out before rounding it", () => {
    // 66.8 against 66.1 is +1%. The printed 67 and 66 would say +2%.
    const c = totalRows(comparison(), {
      now: { total: 1336, events: 20, recaps: 22 },
      before: { total: 1322, events: 20, recaps: 20 },
    }).find((r) => r.key === "perEvent");
    expect(c).toMatchObject({ value: 67, previous: 66 });
    expect(c?.change?.text).toBe("+1%");
  });

  it("leaves cans and packs out when nobody recorded any, and says what dry demos count", () => {
    const quiet = { cansSold: 0, packsSold: 0 };
    const c = comparison({
      current: totals({ program: program({ ...quiet, dryDemos: 3, dryPeopleEngaged: 90 }) }),
      previous: totals({ program: program(quiet) }),
    });
    expect(row(c, "cans")).toBeUndefined();
    expect(row(c, "dry")?.note).toContain("90 people engaged");
  });

  it("keeps products sold for a brand that is not a sales program", () => {
    const c = comparison({
      current: totals({ program: null }),
      previous: totals({ program: null }),
    });
    expect(row(c, "sold")?.value).toBe(150);
    expect(row(c, "counted")).toBeUndefined();
  });
});

describe("by month", () => {
  const month = (key: string, over = {}) => ({
    month: key,
    recaps: 0,
    engagements: 0,
    samples: 0,
    consumersSampled: 0,
    unitsSold: 0,
    ...over,
  });

  it("starts at the first month with something in it and drops empty columns", () => {
    const table = monthTable(
      [
        month("2026-01"),
        month("2026-02", { recaps: 4 }),
        month("2026-03", { recaps: 1 }),
      ],
      [{ monthStart: "2026-02-01", consumers: 240 }],
      [{ monthStart: "2026-02-01", sold: 50, base: 200, pct: 25 }],
    );
    expect(table).toEqual({
      columns: [
        "Consumers sampled",
        "Units sold",
        "Counted for conversion",
        "Conversion %",
        "Approved recaps",
      ],
      rows: [
        { month: "Feb 2026", cells: ["240", "50", "200", "25.0%", "4"] },
        { month: "Mar 2026", cells: ["—", "—", "—", "—", "1"] },
      ],
    });
  });

  it("shows the number each conversion rate divides by", () => {
    const table = monthTable(
      [
        month("2026-10", { recaps: 9 }),
        month("2026-11", { recaps: 12 }),
      ],
      [{ monthStart: "2026-11-01", consumers: 1297 }],
      [
        { monthStart: "2026-10-01", sold: 100, base: 400, pct: 25 },
        { monthStart: "2026-11-01", sold: 176, base: 797, pct: 22.1 },
      ],
    );
    const november = Object.fromEntries(
      (table?.columns ?? []).map((column, i) => [column, table?.rows[1].cells[i]]),
    );
    expect(november).toMatchObject({
      "Consumers sampled": "1,297",
      "Units sold": "176",
      "Counted for conversion": "797",
      "Conversion %": "22.1%",
    });
  });

  it("has nothing to say about a single month", () => {
    expect(monthTable([month("2026-02", { recaps: 4 })], [], [])).toBeNull();
  });
});
