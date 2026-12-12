import { describe, expect, it } from "vitest";
import {
  readClientDashboardTabFromHash,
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

  it("resolves active tab between overview (including legacy #performance) and program-report", () => {
    expect(readClientDashboardTabFromHash("")).toBe("overview");
    expect(readClientDashboardTabFromHash("#overview")).toBe("overview");
    expect(readClientDashboardTabFromHash("#performance")).toBe("overview");
    expect(readClientDashboardTabFromHash("#PERFORMANCE")).toBe("overview");
    expect(readClientDashboardTabFromHash("#program-report")).toBe("program-report");
    expect(readClientDashboardTabFromHash("#PROGRAM-REPORT")).toBe("program-report");
    expect(readClientDashboardTabFromHash("#report")).toBe("program-report");
    expect(readClientDashboardTabFromHash("#report-velocity")).toBe("program-report");
    expect(readClientDashboardTabFromHash("#unknown")).toBe("overview");
  });
});
