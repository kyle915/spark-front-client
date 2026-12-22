import { describe, expect, it } from "vitest";
import { holidayLabel, holidaysInWeek, usHolidays } from "./usHolidays";

describe("usHolidays", () => {
  it("places the moving holidays on the right dates", () => {
    const dates = (y: number) => usHolidays(y).map((h) => h.date);
    expect(dates(2026)).toEqual([
      "2026-01-01", "2026-05-25", "2026-07-04", "2026-09-07", "2026-11-26", "2026-12-25",
    ]);
    expect(dates(2027)).toEqual([
      "2027-01-01", "2027-05-31", "2027-07-04", "2027-09-06", "2027-11-25", "2027-12-25",
    ]);
  });
  it("finds holidays in a week, including across the new year", () => {
    expect(holidaysInWeek("2026-11-23").map(holidayLabel)).toEqual(["Thanksgiving, Nov 26"]);
    expect(holidaysInWeek("2026-12-28").map(holidayLabel)).toEqual(["New Year's Day, Jan 1"]);
    expect(holidaysInWeek("2026-11-30")).toEqual([]);
    expect(holidaysInWeek("Nov 23")).toEqual([]);
  });
});
