import { describe, expect, it } from "vitest";
import { coverageLabel, weekCoverage } from "./weekCoverage";

const today = new Date(2026, 11, 21); // a Monday

describe("weekCoverage", () => {
  it("covers a calendar month the same way", () => {
    const month = weekCoverage("2026-11-01", "2026-11-22", "2026-12-21", today, "month");
    expect(month).toEqual({ from: "2026-11-22", to: "2026-11-30", partial: true });
    expect(weekCoverage("2026-02-01", "2026-01-01", "2026-12-21", today, "month").to).toBe(
      "2026-02-28",
    );
  });

  it("marks a first week the range starts partway through", () => {
    const week = weekCoverage("2026-11-16", "2026-11-22", "2026-12-21", today);
    expect(week).toEqual({ from: "2026-11-22", to: "2026-11-22", partial: true });
    expect(coverageLabel(week)).toBe("Nov 22");
  });

  it("leaves a full week alone", () => {
    const week = weekCoverage("2026-11-23", "2026-11-22", "2026-12-21", today);
    expect(week.partial).toBe(false);
    expect(coverageLabel(week)).toBe("Nov 23 – Nov 29");
  });

  it("stops the current week at today", () => {
    expect(weekCoverage("2026-12-21", "2026-11-22", "2026-12-31", today)).toEqual({
      from: "2026-12-21",
      to: "2026-12-21",
      partial: true,
    });
  });

  it("marks a last week the range ends partway through", () => {
    const week = weekCoverage("2026-11-30", "2026-11-01", "2026-12-02", today);
    expect(coverageLabel(week)).toBe("Nov 30 – Dec 2");
    expect(week.partial).toBe(true);
  });
});
