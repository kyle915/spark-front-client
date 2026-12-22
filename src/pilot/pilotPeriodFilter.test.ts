import { describe, expect, it } from "vitest";
import {
  ALL_TIME_START,
  buyerDeckPeriod,
  buyerReportPeriodLabel,
  resolveBuyerReportPeriod,
} from "./pilotPeriodFilter";

const NOW = new Date(2026, 11, 21, 21, 30);

describe("buyer report period", () => {
  it("sends real dates for All, ending on the viewer's own today", () => {
    expect(resolveBuyerReportPeriod("all", "", "", NOW)).toEqual({
      periodStart: ALL_TIME_START,
      periodEnd: "2026-12-21",
    });
  });
  it("leaves the other ranges as they were", () => {
    expect(resolveBuyerReportPeriod("30d", "", "", NOW)).toEqual({
      periodStart: "2026-11-22",
      periodEnd: "2026-12-21",
    });
  });
  it("labels the window in words", () => {
    expect(buyerReportPeriodLabel(ALL_TIME_START, "2026-12-21")).toBe("All time");
    expect(buyerReportPeriodLabel("2026-11-25", "2026-12-21")).toBe(
      "Nov 25 – Dec 21, 2026",
    );
  });
  it("never puts the all-time start on a deck a buyer will read", () => {
    expect(buyerDeckPeriod(ALL_TIME_START, "2026-12-21")).toEqual({
      periodStart: "2026-11-24",
      periodEnd: "2026-12-21",
    });
    expect(buyerDeckPeriod("2026-10-01", "2026-12-21").periodStart).toBe("2026-10-01");
  });
});
