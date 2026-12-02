import { beforeEach, describe, expect, it, vi } from "vitest";
import { commitLocalUpdate } from "relay-runtime";

const { mockRefreshSidebarCounts, mockResetHotRelayDataPrefetch } = vi.hoisted(
  () => ({
    mockRefreshSidebarCounts: vi.fn(() => Promise.resolve(undefined)),
    mockResetHotRelayDataPrefetch: vi.fn(),
  }),
);
vi.mock("@/hooks/useSidebarCounts", () => ({
  refreshSidebarCounts: mockRefreshSidebarCounts,
}));
vi.mock("@/lib/prefetchHotRelayData", () => ({
  resetHotRelayDataPrefetch: mockResetHotRelayDataPrefetch,
}));
vi.mock("@api/auth/me", () => ({ fetchMe: vi.fn() }));
vi.mock("@api/auth/login", () => ({ login: vi.fn() }));

import environment from "@/api/relay/environment";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import {
  parseBrandRouteSwitchCommands,
  resolveTenantPublicLinks,
} from "@/layout/commandPaletteActions";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import { useAuthStore } from "@/store/authStore";

const TENANT_A: SwitchableTenant = {
  id: "VGVuYW50OjEwMQ==",
  uuid: "11111111-1111-4111-8111-111111111111",
  name: "Spark Demo Beverage",
  tenantSlug: "spark-demo-beverage",
  requestUrlName: "Spark Demo Beverage",
  checkinCode: "SD-DEMO01",
};

const TENANT_B: SwitchableTenant = {
  id: "VGVuYW50OjEwMg==",
  uuid: "22222222-2222-4222-8222-222222222222",
  name: "Summit Cold Brew",
  tenantSlug: "summit-cold-brew",
  requestUrlName: "Summit Cold Brew",
  checkinCode: "SC-DEMO02",
};

const TENANT_ARCHIVED: SwitchableTenant = {
  id: "VGVuYW50OjEwMw==",
  uuid: "33333333-3333-4333-8333-333333333333",
  name: "[ARCHIVED] Legacy Drink Co",
  tenantSlug: "archived-legacy-drink",
  requestUrlName: "legacy",
  checkinCode: "AL-OLD001",
};

const TENANT_WITH_TO: SwitchableTenant = {
  id: "VGVuYW50OjEwNA==",
  uuid: "44444444-4444-4444-8444-444444444444",
  name: "Ready to Drink",
  tenantSlug: "ready-to-drink",
  requestUrlName: "ready-to-drink",
  checkinCode: "RD-DEMO04",
};

const TENANT_WITH_SLASH: SwitchableTenant = {
  id: "VGVuYW50OjEwNQ==",
  uuid: "55555555-5555-4555-8555-555555555555",
  name: "A/B Beverage",
  tenantSlug: "ab-beverage",
  requestUrlName: "ab-beverage",
  checkinCode: "AB-DEMO05",
};

describe("workspaceSwitch & CommandPalette brand+route parsing", () => {
  beforeEach(() => {
    useAuthStore.getState().clearTenant();
  });

  it("supports optional targetPath and replace options in switchWorkspace while keeping default behavior", () => {
    const navigate = vi.fn();
    commitLocalUpdate(environment, (store) => {
      store.create("client:stale-switch-test", "Dummy");
    });

    const dest = switchWorkspace(TENANT_B, {
      pathname: "/requests/list",
      targetPath: "/reports",
      navigate,
    });

    expect(dest).toBe("/reports");
    expect(navigate).toHaveBeenCalledWith("/reports", { replace: true });
    expect(useAuthStore.getState().tenantUuid).toBe(TENANT_B.uuid);
    expect(
      environment.getStore().getSource().get("client:stale-switch-test"),
    ).toBeUndefined();

    // Optional replace: false preserves history stack when requested
    navigate.mockClear();
    switchWorkspace(TENANT_A, {
      pathname: "/reports",
      targetPath: "/today",
      replace: false,
      navigate,
    });
    expect(navigate).toHaveBeenCalledWith("/today", { replace: false });

    // Normalizes targetPath leading slash and client root `/` -> `/client-dashboard`
    navigate.mockClear();
    const normalizedNoSlash = switchWorkspace(TENANT_B, {
      pathname: "/requests/list",
      targetPath: "  reports ",
      navigate,
    });
    expect(normalizedNoSlash).toBe("/reports");
    expect(navigate).toHaveBeenCalledWith("/reports", { replace: true });

    navigate.mockClear();
    const clientRoot = switchWorkspace(TENANT_A, {
      pathname: "/requests/list",
      targetPath: "/",
      isClient: true,
      navigate,
    });
    expect(clientRoot).toBe("/client-dashboard");
    expect(navigate).toHaveBeenCalledWith("/client-dashboard", { replace: true });

    // Strips brand-scoped filters (?ba=, ?retailer=, ?rmm=, ?q=) BEFORE updating
    // authStore so newly mounted route trees never read stale BA filters.
    const callOrder: string[] = [];
    const orderedNavigate = vi.fn(() => {
      callOrder.push(`navigate:${useAuthStore.getState().tenantUuid}`);
    });
    const stripped = switchWorkspace(TENANT_B, {
      pathname: "/recaps/list",
      search: "?status=approved&ba=Shauntavia+Huggins&retailer=Target&rmm=9&q=tallahassee",
      navigate: orderedNavigate,
    });
    expect(stripped).toBe("/recaps/list?status=approved");
    expect(orderedNavigate).toHaveBeenCalledWith(
      "/recaps/list?status=approved",
      { replace: true },
    );
    expect(callOrder).toEqual([`navigate:${TENANT_A.uuid}`]);
    expect(useAuthStore.getState().tenantUuid).toBe(TENANT_B.uuid);

    // Clears transient location.state (e.g. baFromNav) even when search is empty
    orderedNavigate.mockClear();
    switchWorkspace(TENANT_A, {
      pathname: "/recaps/list",
      search: "",
      hasRouteState: true,
      navigate: orderedNavigate,
    });
    expect(orderedNavigate).toHaveBeenCalledWith("/recaps/list", {
      replace: true,
    });
  });

  it("handles brand names containing 'to' or '/' and 'switch brand to <brand> <route>' syntax", () => {
    const tenants = [TENANT_A, TENANT_B, TENANT_WITH_TO, TENANT_WITH_SLASH];

    const readyToDrinkReports = parseBrandRouteSwitchCommands(
      "Ready to Drink reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(readyToDrinkReports[0]?.tenant.uuid).toBe(TENANT_WITH_TO.uuid);
    expect(readyToDrinkReports[0]?.targetPath).toBe("/reports");

    const readyToDrinkArrow = parseBrandRouteSwitchCommands(
      "Ready to Drink -> reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(readyToDrinkArrow[0]?.tenant.uuid).toBe(TENANT_WITH_TO.uuid);
    expect(readyToDrinkArrow[0]?.targetPath).toBe("/reports");

    const switchBrandTo = parseBrandRouteSwitchCommands(
      "switch brand to Summit reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(switchBrandTo[0]?.tenant.uuid).toBe(TENANT_B.uuid);
    expect(switchBrandTo[0]?.targetPath).toBe("/reports");

    const switchClientToWithTo = parseBrandRouteSwitchCommands(
      "switch client to Ready to Drink to tracker",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(switchClientToWithTo[0]?.tenant.uuid).toBe(TENANT_WITH_TO.uuid);
    expect(switchClientToWithTo[0]?.targetPath).toBe("/requests/list");

    const slashBrandReports = parseBrandRouteSwitchCommands(
      "A/B reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(slashBrandReports[0]?.tenant.uuid).toBe(TENANT_WITH_SLASH.uuid);
    expect(slashBrandReports[0]?.targetPath).toBe("/reports");
  });

  it("parses both multi-token and explicit delimiter brand+route commands", () => {
    const tenants = [TENANT_A, TENANT_B, TENANT_ARCHIVED];

    const summitReports = parseBrandRouteSwitchCommands(
      "Summit reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(summitReports[0]?.tenant.uuid).toBe(TENANT_B.uuid);
    expect(summitReports[0]?.targetPath).toBe("/reports");
    expect(summitReports[0]?.label).toContain("Summit Cold Brew");
    expect(summitReports[0]?.label).toContain("Reports");

    const explicitArrow = parseBrandRouteSwitchCommands(
      "switch Summit -> tracker",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(explicitArrow[0]?.tenant.uuid).toBe(TENANT_B.uuid);
    expect(explicitArrow[0]?.targetPath).toBe("/requests/list");

    const clientScoped = parseBrandRouteSwitchCommands(
      "Summit approvals",
      tenants,
      { currentTenantUuid: TENANT_A.uuid, isClient: true },
    );
    expect(clientScoped[0]?.targetPath).toBe("/my-approvals");

    // Admin-only routes are hidden when isClient is true
    const clientJobs = parseBrandRouteSwitchCommands("Summit jobs", tenants, {
      currentTenantUuid: TENANT_A.uuid,
      isClient: true,
    });
    expect(clientJobs).toEqual([]);

    // Archived tenants excluded unless explicitly searched
    const archivedExcluded = parseBrandRouteSwitchCommands(
      "Legacy reports",
      tenants,
      { currentTenantUuid: TENANT_A.uuid },
    );
    expect(archivedExcluded).toEqual([]);
  });

  it("resolves public link slugs with truthy fallback instead of masking empty strings", () => {
    expect(
      resolveTenantPublicLinks(
        { checkinCode: "  ", requestUrlName: "" },
        { checkinCode: "SC-DEMO02", requestUrlName: "summit-cold-brew" },
      ),
    ).toEqual({
      checkinCode: "SC-DEMO02",
      requestSlug: "summit-cold-brew",
    });

    expect(
      resolveTenantPublicLinks(
        { checkinCode: "SD-DEMO01", requestUrlName: "spark-demo" },
        { checkinCode: "OTHER", requestUrlName: "other" },
      ),
    ).toEqual({
      checkinCode: "SD-DEMO01",
      requestSlug: "spark-demo",
    });
  });
});
