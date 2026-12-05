import { describe, expect, it } from "vitest";
import {
  buildLiveShiftMapPoints,
  cleanDialablePhone,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
} from "./liveBoardFilters";

const SAMPLE_SHIFTS = [
  {
    store: "Whole Foods #101",
    eventName: "Austin Demo",
    brandName: "Torch THC",
    address: "525 N Lamar Blvd",
    lat: 30.27,
    lng: -97.75,
    assigned: [
      {
        name: "Maya R.",
        status: "clocked_in",
        phone: "(512) 555-0199",
        lat: 30.2704,
        lng: -97.7502,
      },
    ],
  },
  {
    store: "Kroger #55",
    eventName: "Dallas Demo",
    brandName: "Torch THC",
    address: "4142 Cedar Springs",
    lat: 32.81,
    lng: -96.81,
    assigned: [
      {
        name: "Jordan K.",
        status: "no_show",
        phone: "+1-214-555-0144",
        lat: null,
        lng: null,
      },
    ],
  },
];

describe("liveBoardFilters", () => {
  it("counts status buckets and filters by status + BA/store query", () => {
    const counts = countLiveBoardFilterBuckets(SAMPLE_SHIFTS);
    expect(counts).toEqual({
      all: 2,
      late: 1,
      awaiting: 0,
      clocked_in: 1,
      done: 0,
      upcoming: 0,
    });

    expect(
      filterLiveBoardShifts(SAMPLE_SHIFTS, { filter: "late", query: "" }).map(
        (s) => s.store,
      ),
    ).toEqual(["Kroger #55"]);

    expect(
      filterLiveBoardShifts(SAMPLE_SHIFTS, { filter: "all", query: "512" }).map(
        (s) => s.store,
      ),
    ).toEqual(["Whole Foods #101"]);
  });

  it("formats dialable US phone numbers for tel: and sms: links and rejects placeholders", () => {
    expect(cleanDialablePhone("(512) 555-0199")).toEqual({
      display: "(512) 555-0199",
      telHref: "tel:+15125550199",
      smsHref: "sms:+15125550199",
    });
    expect(cleanDialablePhone("walkup@placeholder.local")).toBeNull();
    expect(cleanDialablePhone("123")).toBeNull();
  });

  it("plots BA GPS + venue fallback for staff and strictly venue-only pins for client live", () => {
    const staffPins = buildLiveShiftMapPoints(SAMPLE_SHIFTS, {
      includeBaFixes: true,
    });
    expect(staffPins).toHaveLength(2);
    expect(staffPins[0]?.kind).toBe("ba_gps");
    expect(staffPins[0]?.tone).toBe("on_clock");
    expect(staffPins[1]?.kind).toBe("venue");
    expect(staffPins[1]?.tone).toBe("late");

    const clientPins = buildLiveShiftMapPoints(SAMPLE_SHIFTS, {
      includeBaFixes: false,
    });
    expect(clientPins.every((p) => p.kind === "venue")).toBe(true);
    expect(clientPins[0]?.lat).toBe(30.27);
  });
});
