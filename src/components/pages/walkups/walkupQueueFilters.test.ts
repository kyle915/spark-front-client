import { describe, expect, it } from "vitest";
import {
  filterPendingAmbassadorRows,
  filterWalkupRows,
  walkupGeofenceDisplay,
  walkupRecapHref,
} from "./walkupQueueFilters";

const NOW = Date.parse("2026-12-07T18:00:00Z");

describe("walkupQueueFilters", () => {
  it("resolves direct recap links for custom and legacy recaps", () => {
    expect(
      walkupRecapHref({
        hasRecap: true,
        recapUuid: "abc-123",
        recapKind: "custom",
      }),
    ).toBe("/recap/view-custom/abc-123");
    expect(
      walkupRecapHref({
        hasRecap: true,
        recapUuid: "leg-456",
        recapKind: "legacy",
      }),
    ).toBe("/recap/view/leg-456");
    expect(walkupRecapHref({ hasRecap: false, recapUuid: "abc-123" })).toBeNull();
    expect(walkupRecapHref({ hasRecap: true, recapUuid: null })).toBeNull();
  });

  it("filters walk-up shifts by search, brand, and date window", () => {
    const rows = [
      {
        ambassadorName: "Maya Patel",
        ambassadorEmail: "maya@example.com",
        ambassadorPhone: "512-555-0101",
        eventName: "Whole Foods Austin",
        brandName: "Liquid Death",
        clockInAt: "2026-12-07T15:00:00Z",
        createdAt: "2026-12-07T15:00:00Z",
      },
      {
        ambassadorName: "Jordan Lee",
        ambassadorEmail: "jordan@example.com",
        ambassadorPhone: "305-555-0199",
        eventName: "Total Wine Miami",
        brandName: "Torch THC",
        clockInAt: "2026-11-25T15:00:00Z",
        createdAt: "2026-11-25T15:00:00Z",
      },
    ];

    expect(
      filterWalkupRows(rows, {
        search: "austin",
        brand: "",
        dateWindow: "all",
        nowMs: NOW,
      }).map((r) => r.ambassadorName),
    ).toEqual(["Maya Patel"]);

    expect(
      filterWalkupRows(rows, {
        search: "",
        brand: "Torch THC",
        dateWindow: "all",
        nowMs: NOW,
      }).map((r) => r.ambassadorName),
    ).toEqual(["Jordan Lee"]);

    expect(
      filterWalkupRows(rows, {
        search: "",
        brand: "",
        dateWindow: "7d",
        nowMs: NOW,
      }).map((r) => r.ambassadorName),
    ).toEqual(["Maya Patel"]);
  });

  it("filters pending ambassadors by search (including A-XXXX code) and signup date", () => {
    const rows = [
      {
        uuid: "019a0000-0000-7000-8000-00000000f4c2",
        phone: "512-555-9000",
        createdAt: "2026-12-06T12:00:00Z",
        user: { firstName: "Elena", lastName: "Gomez", email: "elena@example.com" },
      },
      {
        uuid: "019a0000-0000-7000-8000-00000000aa11",
        phone: "212-555-1111",
        createdAt: "2026-10-01T12:00:00Z",
        user: { firstName: "Sam", lastName: "Rivera", email: "sam@example.com" },
      },
    ];

    expect(
      filterPendingAmbassadorRows(rows, {
        search: "A-F4C2",
        dateWindow: "all",
        nowMs: NOW,
      }),
    ).toHaveLength(1);

    expect(
      filterPendingAmbassadorRows(rows, {
        search: "",
        dateWindow: "30d",
        nowMs: NOW,
      }).map((r) => r.user?.firstName),
    ).toEqual(["Elena"]);
  });

  it("distinguishes Not clocked in, No venue pin, No GPS, and distance in quick inspect", () => {
    expect(
      walkupGeofenceDisplay({
        clockInAt: null,
        distanceFromVenueMi: null,
        hasClockInGps: false,
        hasVenuePin: true,
      }).label,
    ).toBe("Not clocked in");
    expect(
      walkupGeofenceDisplay({
        clockInAt: "2026-12-19T18:04:00Z",
        distanceFromVenueMi: null,
        hasClockInGps: true,
        hasVenuePin: false,
      }).label,
    ).toBe("No venue pin");
    expect(
      walkupGeofenceDisplay({
        clockInAt: "2026-12-19T18:04:00Z",
        distanceFromVenueMi: null,
        hasClockInGps: false,
        hasVenuePin: true,
      }).label,
    ).toBe("No GPS");
    expect(
      walkupGeofenceDisplay({
        clockInAt: "2026-12-19T18:04:00Z",
        distanceFromVenueMi: 0.42,
        hasClockInGps: true,
        hasVenuePin: true,
      }).label,
    ).toBe("0.42 mi");
  });
});
