import { describe, expect, it } from "vitest";
import {
  buildPnlCsv,
  computeGrossMarginPct,
  computePnlTotals,
  daysAgoDate,
  filterPnlRows,
  formatPnlMoney,
  formatPnlMoneyExact,
  formatPnlPct,
  isoLocalDate,
  nextPnlSortState,
  pnlBillingStatusLabel,
  sortPnlRows,
  type PnlRow,
} from "./pnlHelpers";

const SAMPLE_ROWS: PnlRow[] = [
  {
    uuid: "ev-1",
    date: "2026-11-15",
    name: "11/15/2026 - Whole Foods #104",
    baCount: 2,
    hours: 8,
    laborCost: 240,
    spend: 60,
    totalCost: 300,
    estimated: false,
    missingRates: 0,
    billableRevenue: 600,
    invoicedRevenue: 600,
    grossMargin: 300,
    grossMarginPct: 50,
    isBilled: true,
  },
  {
    uuid: "ev-2",
    date: "2026-11-18",
    name: "Sprouts #218",
    baCount: 1,
    hours: 4,
    laborCost: 140,
    spend: 85,
    totalCost: 225,
    estimated: true,
    missingRates: 0,
    billableRevenue: 300,
    invoicedRevenue: 0,
    grossMargin: 75,
    grossMarginPct: 25,
    isBilled: false,
  },
  {
    uuid: "ev-3",
    date: "2026-11-20",
    name: 'Central Market "Flagship" #09',
    baCount: 2,
    hours: 6,
    laborCost: 180,
    spend: 120,
    totalCost: 300,
    estimated: false,
    missingRates: 1,
    billableRevenue: null,
    invoicedRevenue: null,
    grossMargin: null,
    grossMarginPct: null,
    isBilled: false,
  },
];

describe("pnlHelpers — margin, cost & revenue math", () => {
  it("computes revenue vs labor/spend totals, gross margin %, and unit-cost averages", () => {
    const totals = computePnlTotals(SAMPLE_ROWS);
    expect(totals.baCount).toBe(5);
    expect(totals.hours).toBe(18);
    expect(totals.labor).toBe(560);
    expect(totals.spend).toBe(265);
    expect(totals.total).toBe(825);
    expect(totals.missing).toBe(1);
    expect(totals.billableRevenue).toBe(900);
    expect(totals.invoicedRevenue).toBe(600);
    expect(totals.hasRevenue).toBe(true);
    expect(totals.unbilledCount).toBe(2);
    expect(totals.grossMargin).toBe(75);
    expect(totals.grossMarginPct).toBeCloseTo((75 / 900) * 100, 5);
    expect(totals.avgPerHour).toBeCloseTo(825 / 18, 5);
    expect(totals.avgPerEvent).toBeCloseTo(825 / 3, 5);
  });

  it("handles negative margin accurately when labor + spend exceeds billable revenue", () => {
    const underwater: PnlRow[] = [
      {
        uuid: "neg-1",
        date: "2026-11-22",
        name: "Costly Festival",
        baCount: 4,
        hours: 20,
        laborCost: 800,
        spend: 450,
        totalCost: 1250,
        estimated: false,
        missingRates: 0,
        billableRevenue: 1000,
        invoicedRevenue: 1000,
        grossMargin: -250,
        grossMarginPct: -25,
        isBilled: true,
      },
    ];
    const totals = computePnlTotals(underwater);
    expect(totals.grossMargin).toBe(-250);
    expect(totals.grossMarginPct).toBeCloseTo(-25, 5);
  });

  it("handles zero-revenue and null-revenue rows without NaN or Infinity", () => {
    // Explicit $0 billable revenue -> negative margin in $, null margin %
    const zeroRev: PnlRow[] = [
      {
        uuid: "zero-1",
        date: "2026-11-23",
        name: "Comp Demo",
        baCount: 1,
        hours: 0,
        laborCost: 100,
        spend: 50,
        totalCost: 150,
        estimated: false,
        missingRates: 0,
        billableRevenue: 0,
        invoicedRevenue: 0,
        grossMargin: -150,
        grossMarginPct: null,
        isBilled: false,
      },
    ];
    const zeroTotals = computePnlTotals(zeroRev);
    expect(zeroTotals.hasRevenue).toBe(true);
    expect(zeroTotals.grossMargin).toBe(-150);
    expect(zeroTotals.grossMarginPct).toBeNull();
    expect(zeroTotals.avgPerHour).toBeNull();

    // No revenue on any row -> grossMargin & grossMarginPct both null
    const noRevTotals = computePnlTotals([SAMPLE_ROWS[2]]);
    expect(noRevTotals.hasRevenue).toBe(false);
    expect(noRevTotals.grossMargin).toBeNull();
    expect(noRevTotals.grossMarginPct).toBeNull();

    // Empty table
    const emptyTotals = computePnlTotals([]);
    expect(emptyTotals.total).toBe(0);
    expect(emptyTotals.avgPerHour).toBeNull();
    expect(emptyTotals.avgPerEvent).toBeNull();
    expect(emptyTotals.grossMargin).toBeNull();

    expect(computeGrossMarginPct(100, 0)).toBeNull();
    expect(computeGrossMarginPct(100, -50)).toBeNull();
    expect(computeGrossMarginPct(null, 500)).toBeNull();
    expect(computeGrossMarginPct(125, 500)).toBe(25);
  });

  it("classifies billing badge labels cleanly for Invoiced, Estimated, Unbilled, and unknown", () => {
    expect(pnlBillingStatusLabel(SAMPLE_ROWS[0])).toBe("Invoiced");
    expect(pnlBillingStatusLabel(SAMPLE_ROWS[1])).toBe("Estimated");
    expect(pnlBillingStatusLabel(SAMPLE_ROWS[2])).toBe("Unbilled");
    expect(
      pnlBillingStatusLabel({ isBilled: false, billableRevenue: 0 }),
    ).toBe("Estimated");
    expect(
      pnlBillingStatusLabel({ isBilled: null, billableRevenue: null }),
    ).toBeNull();
  });
});

describe("pnlHelpers — filtering, sorting, formatting & CSV export", () => {
  it("filters rows by search query (event name, ISO date, formatted date), flaggedOnly, and unbilledOnly", () => {
    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "whole foods",
        flaggedOnly: false,
        unbilledOnly: false,
      }).map((r) => r.uuid),
    ).toEqual(["ev-1"]);

    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "2026-11-18",
        flaggedOnly: false,
        unbilledOnly: false,
      }).map((r) => r.uuid),
    ).toEqual(["ev-2"]);

    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "nov 20",
        flaggedOnly: false,
        unbilledOnly: false,
      }).map((r) => r.uuid),
    ).toEqual(["ev-3"]);

    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "",
        flaggedOnly: true,
        unbilledOnly: false,
      }).map((r) => r.uuid),
    ).toEqual(["ev-2", "ev-3"]);

    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "",
        flaggedOnly: false,
        unbilledOnly: true,
      }).map((r) => r.uuid),
    ).toEqual(["ev-2", "ev-3"]);

    expect(
      filterPnlRows(SAMPLE_ROWS, {
        search: "sprouts",
        flaggedOnly: true,
        unbilledOnly: true,
      }).map((r) => r.uuid),
    ).toEqual(["ev-2"]);
  });

  it("sorts cleanly with null dates/revenue/margin pinned to the bottom and cycles sort states", () => {
    expect(
      sortPnlRows(SAMPLE_ROWS, { key: "grossMargin", direction: "desc" }).map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-1", "ev-2", "ev-3"]);
    expect(
      sortPnlRows(SAMPLE_ROWS, { key: "grossMargin", direction: "asc" }).map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-2", "ev-1", "ev-3"]);

    // Cleaned name sort ignores the leading ISO date prefix on ev-1
    expect(
      sortPnlRows(SAMPLE_ROWS, { key: "name", direction: "asc" }).map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-3", "ev-2", "ev-1"]);

    const withNullDate: PnlRow[] = [
      { ...SAMPLE_ROWS[0], uuid: "no-date", date: null },
      SAMPLE_ROWS[1],
      SAMPLE_ROWS[2],
    ];
    expect(
      sortPnlRows(withNullDate, { key: "date", direction: "asc" }).map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-2", "ev-3", "no-date"]);
    expect(
      sortPnlRows(withNullDate, { key: "date", direction: "desc" }).map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-3", "ev-2", "no-date"]);

    // Sort cycle: name starts asc -> desc -> null; numbers start desc -> asc -> null
    expect(nextPnlSortState(null, "name")).toEqual({
      key: "name",
      direction: "asc",
    });
    expect(nextPnlSortState({ key: "name", direction: "asc" }, "name")).toEqual({
      key: "name",
      direction: "desc",
    });
    expect(
      nextPnlSortState({ key: "name", direction: "desc" }, "name"),
    ).toBeNull();
    expect(nextPnlSortState(null, "totalCost")).toEqual({
      key: "totalCost",
      direction: "desc",
    });
    expect(
      nextPnlSortState({ key: "totalCost", direction: "desc" }, "totalCost"),
    ).toEqual({ key: "totalCost", direction: "asc" });
    expect(
      nextPnlSortState({ key: "totalCost", direction: "asc" }, "totalCost"),
    ).toBeNull();
  });

  it("formats local dates, currency values, percentages, and exports CSV with TOTAL footer", () => {
    const ref = new Date(2026, 5, 15);
    expect(isoLocalDate(ref)).toBe("2026-06-15");
    expect(isoLocalDate(daysAgoDate(30, ref))).toBe("2026-05-16");
    expect(formatPnlMoney(1250)).toBe("$1,250");
    expect(formatPnlMoneyExact(45.5)).toBe("$45.50");
    expect(formatPnlPct(38.46)).toBe("38.5%");

    const totals = computePnlTotals(SAMPLE_ROWS);
    const csv = buildPnlCsv(SAMPLE_ROWS, totals);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain("Date,Event,BAs,Hours,Labor,Spend,Total");
    expect(lines[3]).toContain(`"Central Market ""Flagship"" #09"`);
    expect(lines[3]).toContain(",Unbilled,,1");
    expect(lines[4]).toContain(",TOTAL,5,18.0,560.00,265.00,825.00,900.00,600.00,75.00,8.3,2 unbilled,,");
  });
});
