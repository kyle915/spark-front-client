import { describe, expect, it } from "vitest";
import {
  MULTI_AGENCY_SIDEBAR_PATHS,
  shouldShowMultiAgencySidebarLinks,
} from "./clientSidebarNav";

describe("clientSidebarNav (R7 multi-agency link visibility)", () => {
  it("lists the three multi-agency workspace paths", () => {
    expect(MULTI_AGENCY_SIDEBAR_PATHS.has("/workspace")).toBe(true);
    expect(MULTI_AGENCY_SIDEBAR_PATHS.has("/imports")).toBe(true);
    expect(MULTI_AGENCY_SIDEBAR_PATHS.has("/finance-queue")).toBe(true);
  });

  it("always shows links in admin mode regardless of tenant profile", () => {
    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: false,
        workspaceOverview: {
          mode: "managed",
          planTier: "managed_sow",
          providers: [{ isIgniteManaged: true }],
        },
      }),
    ).toBe(true);
  });

  it("hides multi-agency links for standard Ignite-managed clients", () => {
    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceRole: "brand_admin",
        contexts: [{ tenantUuid: "t1", providerUuid: null, workspaceRole: "brand_admin" }],
        workspaceOverview: {
          mode: "managed",
          planTier: "managed_sow",
          viewerProviderUuid: null,
          providers: [{ isIgniteManaged: true }],
        },
      }),
    ).toBe(false);

    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceOverview: null,
      }),
    ).toBe(false);
  });

  it("shows multi-agency links for pilot, self-serve, hybrid, or external agency workspaces", () => {
    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceOverview: {
          mode: "pilot",
          planTier: "managed_sow",
        },
      }),
    ).toBe(true);

    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceOverview: {
          mode: "managed",
          planTier: "pilot_pro",
        },
      }),
    ).toBe(true);

    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceOverview: {
          mode: "managed",
          planTier: "managed_sow",
          providers: [
            { isIgniteManaged: true },
            { isIgniteManaged: false },
          ],
        },
      }),
    ).toBe(true);

    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        workspaceRole: "provider_manager",
      }),
    ).toBe(true);

    expect(
      shouldShowMultiAgencySidebarLinks({
        isClient: true,
        contexts: [{ tenantUuid: "t1", providerUuid: "prov-1" }],
      }),
    ).toBe(true);
  });
});
