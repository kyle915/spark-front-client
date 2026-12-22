import { describe, expect, it } from "vitest";
import {
  isReportHash,
  resolveClientDashboardLegacyHash,
} from "./clientDashboardNav";

describe("clientDashboardNav (R7 tab consolidation & legacy hash redirects)", () => {
  it("redirects legacy #approvals and #map hashes to dedicated routes", () => {
    expect(resolveClientDashboardLegacyHash("#approvals")).toBe("/my-approvals");
    expect(resolveClientDashboardLegacyHash("APPROVALS")).toBe("/my-approvals");
    expect(resolveClientDashboardLegacyHash("#map")).toBe("/account-map");
    expect(resolveClientDashboardLegacyHash("#performance")).toBeNull();
    expect(resolveClientDashboardLegacyHash("")).toBeNull();
  });

  it("knows which links point into the report, including the old tab", () => {
    for (const hash of ["#program-report", "#PROGRAM-REPORT", "#report", "#report-velocity"]) {
      expect(isReportHash(hash)).toBe(true);
    }
    for (const hash of ["", "#overview", "#performance", "#reporting"]) {
      expect(isReportHash(hash)).toBe(false);
    }
  });
});
