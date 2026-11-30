import { describe, expect, it } from "vitest";
import {
  buildUnifiedVenueIndex,
  extractStoreNumberHint,
  formatCoverageBadge,
  formatShortDemoDate,
  formatVenueSubMeta,
  matchUnifiedVenues,
} from "./unifiedVenueIndex";

describe("unifiedVenueIndex (+ New Request Account Map typeahead)", () => {
  it("merges recap-discovered e<pk> pins, uploaded roster doors, and prior requests without duplicates", () => {
    const index = buildUnifiedVenueIndex({
      mapPins: [
        {
          name: "New Seasons Market - Williams",
          retailerName: "New Seasons Market",
          address: "3445 N Williams Ave, Portland, OR 97227",
          lat: 45.5482,
          lng: -122.6666,
          date: "2026-10-14",
          locationName: "Portland",
          stateCode: "OR",
          coverageClass: "repeat",
          visitCount: 3,
          planned: false,
          storeKey: "e501",
          lastVisitDate: "2026-10-14",
        },
        {
          name: "Zupan's Market #2",
          retailerName: "",
          address: "2340 W Burnside St, Portland, OR 97210",
          lat: 45.5236,
          lng: -122.6984,
          date: "2026-09-20",
          locationName: "Portland",
          stateCode: "OR",
          coverageClass: "sampled",
          visitCount: 1,
          planned: false,
          storeKey: "e502",
          lastVisitDate: "2026-09-20",
        },
      ],
      accountList: [
        {
          uuid: "u-roster-1",
          name: "Market of Choice #11",
          address: "1090 SE Belmont St",
          city: "Portland",
          state: "OR",
          zip: "97214",
          chain: "Market of Choice",
          lat: 45.5165,
          lng: -122.6548,
          positionStatus: "ok",
        },
      ],
      requestNodes: [
        {
          name: "New Seasons Market · 2026-10-14",
          retailerName: "New Seasons Market",
          address: "3445 N Williams Ave, Portland, OR 97227",
          date: "2026-10-14",
          distributorId: "dist-or-1",
          requestTypeId: "rt-retail",
        },
      ],
    });

    expect(index).toHaveLength(3);

    const repeatDoor = index.find((d) => d.key === "e501")!;
    expect(repeatDoor.coverage).toBe("repeat");
    expect(formatCoverageBadge(repeatDoor.coverage, repeatDoor.visitCount, repeatDoor.planned)).toBe(
      "Repeat · 3 visits",
    );
    expect(formatVenueSubMeta(repeatDoor)).toBe("Last demo Oct 14, 2026");
    expect(repeatDoor.distributorId).toBe("dist-or-1");
    expect(repeatDoor.requestTypeId).toBe("rt-retail");
    expect(repeatDoor.position).toEqual({ lat: 45.5482, lng: -122.6666 });

    // Recap-discovered door without a direct Request row still inherits OR state distributor
    const sampledDoor = index.find((d) => d.key === "e502")!;
    expect(formatCoverageBadge(sampledDoor.coverage, sampledDoor.visitCount, sampledDoor.planned)).toBe(
      "Sampled",
    );
    expect(sampledDoor.distributorId).toBe("dist-or-1");
    expect(sampledDoor.storeNumberHint).toBe("2");

    // Uploaded CSV account list door is searchable with Never visited + Account roster pills
    const rosterDoor = index.find((d) => d.name === "Market of Choice #11")!;
    expect(formatCoverageBadge(rosterDoor.coverage, rosterDoor.visitCount, rosterDoor.planned)).toBe(
      "Never visited",
    );
    expect(formatVenueSubMeta(rosterDoor)).toBe("Account roster");
    expect(rosterDoor.storeNumberHint).toBe("11");

    // Empty query returns top ranked doors immediately on focus; token search matches name/city/street
    expect(matchUnifiedVenues(index, "")).toHaveLength(3);
    expect(matchUnifiedVenues(index, "burnside")[0]?.key).toBe("e502");
    expect(matchUnifiedVenues(index, "belmont or")[0]?.name).toBe("Market of Choice #11");
  });

  it("extracts store numbers and formats calendar-safe demo dates", () => {
    expect(extractStoreNumberHint("7-Eleven #25448")).toBe("25448");
    expect(extractStoreNumberHint("Target Store 1234")).toBe("1234");
    expect(extractStoreNumberHint("Whole Foods Market")).toBeNull();
    expect(formatShortDemoDate("2026-11-05")).toBe("Nov 5, 2026");
  });
});
