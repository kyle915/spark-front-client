import { describe, expect, it } from "vitest";
import { addDaysIso } from "@/utils/venueDay";
import {
  filterUpcomingRows,
  rowNeedsAttention,
  UPCOMING_HORIZONS,
} from "./upcomingFilters";
import {
  formatUpcomingDayHeading,
  formatUpcomingLocation,
  formatUpcomingTimeRange,
  formatVenueClock,
  groupUpcomingRowsByDay,
  isDayInUpcomingWindow,
  isQuietUpcomingStatus,
  isUpcomingRowReschedulable,
  parseVenueClock,
  shouldIncludeUpcomingRequest,
  sortUpcomingRows,
} from "./upcomingHelpers";

const SAMPLE_ROWS = [
  {
    uuid: "ev-1",
    name: "Whole Foods #104",
    location: "525 N Lamar Blvd, Austin, TX 78703",
    date: "2026-12-08",
    sortAt: "2026-12-08T11:00:00",
    statusSlug: "approved",
    hasAddress: true,
    source: "event" as const,
  },
  {
    uuid: "req-2",
    name: "Sprouts #218",
    location: "Denver, CO",
    date: "2026-12-07",
    sortAt: "2026-12-07T14:00:00",
    statusSlug: "pending",
    hasAddress: true,
    source: "request" as const,
  },
  {
    uuid: "ev-3",
    name: "Central Market #09",
    location: "Dallas, TX",
    date: "2026-12-07",
    sortAt: "2026-12-07T09:30:00",
    statusSlug: "scheduled",
    hasAddress: false,
    source: "event" as const,
  },
  {
    uuid: "req-4",
    name: "HEB Mueller",
    location: "Austin, TX",
    date: "2026-12-10",
    sortAt: "2026-12-10T10:00:00",
    statusSlug: "queue",
    hasAddress: true,
    source: "request" as const,
  },
];

describe("upcomingFilters", () => {
  it("exposes 7, 14, and 30 day horizons", () => {
    expect(UPCOMING_HORIZONS).toEqual([
      { days: 7, label: "7 days" },
      { days: 14, label: "14 days" },
      { days: 30, label: "30 days" },
    ]);
  });

  it("flags rows needing attention (pending, queue, or missing street address)", () => {
    expect(
      rowNeedsAttention({ statusSlug: "pending", hasAddress: true }),
    ).toBe(true);
    expect(rowNeedsAttention({ statusSlug: "queue", hasAddress: true })).toBe(
      true,
    );
    expect(
      rowNeedsAttention({ statusSlug: "approved", hasAddress: false }),
    ).toBe(true);
    expect(
      rowNeedsAttention({ statusSlug: "approved", hasAddress: true }),
    ).toBe(false);
    expect(rowNeedsAttention({ statusSlug: "scheduled" })).toBe(false);
  });

  it("filters rows by attention flag and search query across venue name and location", () => {
    expect(filterUpcomingRows(SAMPLE_ROWS, "all", "")).toHaveLength(4);
    expect(
      filterUpcomingRows(SAMPLE_ROWS, "attention", "").map((r) => r.uuid),
    ).toEqual(["req-2", "ev-3", "req-4"]);

    // Case-insensitive + trimmed search on location (market/city/state)
    expect(
      filterUpcomingRows(SAMPLE_ROWS, "all", "  austin, tx ").map(
        (r) => r.uuid,
      ),
    ).toEqual(["ev-1", "req-4"]);

    // Combined attention + venue/market query
    expect(
      filterUpcomingRows(SAMPLE_ROWS, "attention", "austin").map((r) => r.uuid),
    ).toEqual(["req-4"]);
    expect(
      filterUpcomingRows(SAMPLE_ROWS, "attention", "sprouts").map(
        (r) => r.uuid,
      ),
    ).toEqual(["req-2"]);
    expect(filterUpcomingRows(SAMPLE_ROWS, "all", "nonexistent")).toEqual([]);
  });
});

describe("upcomingHelpers — time formatting, day grouping, window bounds & dedupe", () => {
  it("parses ISO and wall-clock time strings and formats AM/PM ranges cleanly", () => {
    expect(parseVenueClock("2026-05-29T07:00:00")).toEqual({ h: 7, m: "00" });
    expect(parseVenueClock("14:30")).toEqual({ h: 14, m: "30" });
    expect(parseVenueClock(null)).toBeNull();
    expect(parseVenueClock("TBD")).toBeNull();

    expect(formatVenueClock({ h: 0, m: "00" }, true)).toBe("12 AM");
    expect(formatVenueClock({ h: 12, m: "00" }, true)).toBe("12 PM");
    expect(formatVenueClock({ h: 13, m: "15" }, false)).toBe("1:15");

    // Same half-day omits meridiem on compact start, keeps it on startFull
    expect(
      formatUpcomingTimeRange("2026-05-29T06:30:00", "2026-05-29T09:00:00"),
    ).toEqual({ start: "6:30", startFull: "6:30 AM", end: "9 AM" });

    // Cross-meridiem keeps AM on both start and startFull
    expect(
      formatUpcomingTimeRange("2026-05-29T10:30:00", "2026-05-29T14:00:00"),
    ).toEqual({ start: "10:30 AM", startFull: "10:30 AM", end: "2 PM" });

    // Start only (no end time)
    expect(formatUpcomingTimeRange("2026-05-29T16:00:00", null)).toEqual({
      start: "4 PM",
      startFull: "4 PM",
      end: "",
    });

    // Missing start -> Time TBD
    expect(formatUpcomingTimeRange(null, "2026-05-29T16:00:00")).toEqual({
      start: "Time TBD",
      startFull: "Time TBD",
      end: "",
    });
  });

  it("formats calendar-safe day headings and evaluates quiet/reschedulable status sets", () => {
    expect(formatUpcomingDayHeading("2026-11-15")).toBe("Sunday, Nov 15");

    expect(isQuietUpcomingStatus("approved")).toBe(true);
    expect(isQuietUpcomingStatus("scheduled")).toBe(true);
    expect(isQuietUpcomingStatus("")).toBe(true);
    expect(isQuietUpcomingStatus("pending")).toBe(false);
    expect(isQuietUpcomingStatus("cancelled")).toBe(false);

    expect(
      isUpcomingRowReschedulable({ source: "event", statusSlug: "scheduled" }),
    ).toBe(true);
    expect(
      isUpcomingRowReschedulable({ source: "request", statusSlug: "pending" }),
    ).toBe(false);
    expect(
      isUpcomingRowReschedulable({ source: "event", statusSlug: "cancelled" }),
    ).toBe(false);
    expect(
      isUpcomingRowReschedulable({ source: "event", statusSlug: "completed" }),
    ).toBe(false);
  });

  it("sorts rows by day then wall-clock time and groups them chronologically by date key", () => {
    const sorted = sortUpcomingRows(SAMPLE_ROWS);
    expect(sorted.map((r) => r.uuid)).toEqual([
      "ev-3",
      "req-2",
      "ev-1",
      "req-4",
    ]);

    const grouped = groupUpcomingRowsByDay(sorted);
    expect(grouped.map(([day]) => day)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-10",
    ]);
    expect(grouped[0][1].map((r) => r.uuid)).toEqual(["ev-3", "req-2"]);
    expect(groupUpcomingRowsByDay([])).toEqual([]);
  });

  it("enforces inclusive horizon boundary dates and deduplicates locations and linked requests", () => {
    const today = "2026-12-28";
    const end7 = addDaysIso(today, 7);
    expect(end7).toBe("2027-01-04");
    expect(isDayInUpcomingWindow("2026-12-27", today, end7)).toBe(false);
    expect(isDayInUpcomingWindow("2026-12-28", today, end7)).toBe(true);
    expect(isDayInUpcomingWindow("2027-01-04", today, end7)).toBe(true);
    expect(isDayInUpcomingWindow("2027-01-05", today, end7)).toBe(false);
    expect(isDayInUpcomingWindow(null, today, end7)).toBe(false);

    expect(
      formatUpcomingLocation(
        "Whole Foods #104",
        "whole foods #104",
        "525 N Lamar Blvd",
      ),
    ).toBe("525 N Lamar Blvd");
    expect(
      formatUpcomingLocation(
        "Austin Sampling",
        "Whole Foods #104",
        "525 N Lamar Blvd",
      ),
    ).toBe("Whole Foods #104 · 525 N Lamar Blvd");
    expect(
      formatUpcomingLocation(
        "Austin Sampling",
        "Whole Foods #104",
        "WHOLE FOODS #104",
      ),
    ).toBe("Whole Foods #104");

    const seen = new Set(["ev-101"]);
    expect(
      shouldIncludeUpcomingRequest(
        { statusSlug: "pending", eventUuid: "ev-101" },
        seen,
      ),
    ).toBe(false);
    expect(
      shouldIncludeUpcomingRequest(
        { statusSlug: "completed", eventUuid: null },
        seen,
      ),
    ).toBe(false);
    expect(
      shouldIncludeUpcomingRequest(
        { statusSlug: "declined", eventUuid: null },
        seen,
      ),
    ).toBe(false);
    expect(
      shouldIncludeUpcomingRequest(
        { statusSlug: "pending", eventUuid: "ev-202" },
        seen,
      ),
    ).toBe(true);
  });
});
