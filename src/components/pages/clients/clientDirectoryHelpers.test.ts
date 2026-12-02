import { describe, expect, it } from "vitest";
import {
  buildBrandCountsLookup,
  filterClientDirectoryStakeholders,
  formatStakeholderDisplayName,
  isStakeholderAwaitingSignIn,
  type DirectoryStakeholderItem,
} from "./clientDirectoryHelpers";
import {
  canConfigurePacingTarget,
  pacingPromptStorageKey,
} from "../client-dashboard/programPacingHelpers";

const SAMPLE_STAKEHOLDERS: DirectoryStakeholderItem[] = [
  {
    userId: "U1",
    userUuid: "u-1",
    email: "lee@livfamus.com",
    firstName: "Lee",
    lastName: "Killingsworth",
    passwordSet: true,
    lastLogin: "2026-12-01T18:00:00Z",
    brands: [
      {
        tenantId: "31",
        tenantRelayId: "VGVuYW50OjMx",
        tenantUuid: "t-31",
        tenantName: "FAMUS Energy",
        tenantSlug: "famus-energy",
        workspaceRole: "brand_admin",
      },
      {
        tenantId: "33",
        tenantRelayId: "VGVuYW50OjMz",
        tenantUuid: "t-33",
        tenantName: "Wook Water",
        tenantSlug: "wook-water",
        workspaceRole: "member",
      },
    ],
  },
  {
    userId: "U2",
    userUuid: "u-2",
    email: "andy@americanice.com",
    firstName: "Andy",
    lastName: "Dunham",
    passwordSet: false,
    lastLogin: null,
    brands: [
      {
        tenantId: "12",
        tenantRelayId: "VGVuYW50OjEy",
        tenantUuid: "t-12",
        tenantName: "American Ice",
        tenantSlug: "american-ice",
        workspaceRole: "member",
      },
    ],
  },
];

describe("clientDirectoryHelpers", () => {
  it("formats stakeholder display names cleanly", () => {
    expect(
      formatStakeholderDisplayName({
        firstName: "Lee",
        lastName: "Killingsworth",
        email: "lee@livfamus.com",
      }),
    ).toBe("Lee Killingsworth");
    expect(
      formatStakeholderDisplayName({
        firstName: "",
        lastName: "",
        email: "ops@brand.co",
      }),
    ).toBe("ops@brand.co");
  });

  it("identifies stakeholders awaiting their first sign-in", () => {
    expect(
      isStakeholderAwaitingSignIn({ passwordSet: false, lastLogin: null }),
    ).toBe(true);
    expect(
      isStakeholderAwaitingSignIn({
        passwordSet: false,
        lastLogin: "2026-12-01T00:00:00Z",
      }),
    ).toBe(false);
    expect(
      isStakeholderAwaitingSignIn({ passwordSet: true, lastLogin: null }),
    ).toBe(false);
  });

  it("filters stakeholders by mode and brand/name/email query", () => {
    expect(
      filterClientDirectoryStakeholders(SAMPLE_STAKEHOLDERS, {
        search: "",
        mode: "multi",
      }).map((s) => s.email),
    ).toEqual(["lee@livfamus.com"]);

    expect(
      filterClientDirectoryStakeholders(SAMPLE_STAKEHOLDERS, {
        search: "",
        mode: "awaiting",
      }).map((s) => s.email),
    ).toEqual(["andy@americanice.com"]);

    expect(
      filterClientDirectoryStakeholders(SAMPLE_STAKEHOLDERS, {
        search: "wook",
        mode: "all",
      }).map((s) => s.email),
    ).toEqual(["lee@livfamus.com"]);
  });

  it("indexes brand counts by numeric ID, Relay ID, and normalized name", () => {
    const map = buildBrandCountsLookup([
      {
        tenantId: "31",
        tenantRelayId: "VGVuYW50OjMx",
        tenantUuid: "t-31",
        tenantName: "FAMUS Energy",
        stakeholderCount: 4,
        awaitingSignInCount: 1,
        activeCount: 3,
      },
    ]);
    expect(map.get("31")?.stakeholderCount).toBe(4);
    expect(map.get("VGVuYW50OjMx")?.awaitingSignInCount).toBe(1);
    expect(map.get("name:famus energy")?.activeCount).toBe(3);
  });
});

describe("pacing prompt visibility and storage helpers", () => {
  it("scopes localStorage key per tenant", () => {
    expect(pacingPromptStorageKey("42")).toBe("spark:pacingPromptDismissed:42");
    expect(pacingPromptStorageKey("")).toBe(
      "spark:pacingPromptDismissed:default",
    );
  });

  it("allows admins and brand_admins to configure targets while hiding unconfigured prompts from standard client viewers", () => {
    expect(
      canConfigurePacingTarget({
        isAdmin: false,
        canToggleRole: false,
        workspaceRole: "member",
      }),
    ).toBe(false);
    expect(
      canConfigurePacingTarget({
        isAdmin: false,
        canToggleRole: false,
        workspaceRole: "brand_admin",
      }),
    ).toBe(true);
    expect(
      canConfigurePacingTarget({
        isAdmin: false,
        canToggleRole: true,
        workspaceRole: "member",
      }),
    ).toBe(true);
  });
});
