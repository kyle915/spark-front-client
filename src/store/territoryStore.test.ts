import { createElement } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  isClient: true,
  commitMutationMock: vi.fn(),
  fetchQueryMock: vi.fn(),
}));

vi.mock("react-relay", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-relay")>();
  return {
    ...actual,
    commitMutation: hoisted.commitMutationMock,
    fetchQuery: hoisted.fetchQueryMock,
  };
});

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
}));

vi.mock("@/layout/NotificationBell", () => ({
  default: () => null,
}));

vi.mock("@/layout/MobileNavContext", () => ({
  useMobileNav: () => ({ open: false, toggle: vi.fn(), close: vi.fn() }),
}));

vi.mock("@/hooks/usePublicFormLink", () => ({
  usePublicFormLink: () => null,
}));

import {
  US_STATES,
  chainsInStoreNames,
  currentChains,
  extractStateCodeFromAddress,
  formatTerritorySummary,
  matchesTerritory,
  matchesTerritoryEvent,
  normalizeTerritoryChains,
  normalizeTerritoryStates,
} from "@/shared/usStates";
import { toRetailerRenames } from "@/shared/chainNames";
import { useRetailerRenamesStore } from "@/store/retailerRenamesStore";
import {
  buildTerritoryStorageKey,
  matchesTerritoryScope,
  readCurrentTerritoryFilterArgs,
  resolveTenantTerritoryKey,
  selectTerritoryHydrationReady,
  useTerritoryStore,
} from "@/store/territoryStore";
import { useAuthStore } from "@/store/authStore";
import {
  EMPTY_LIBRARY_FILTERS,
  toFilterInput,
} from "@/components/pages/photos/photoLibrary";
import SparkTopbar from "@/layout/SparkTopbar";

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

installMemoryLocalStorage();

const readSrc = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("R10 usStates & territory matching helpers", () => {
  it("contains all 50 US states plus DC", () => {
    expect(US_STATES.length).toBe(51);
    expect(US_STATES.some((s) => s.code === "DC")).toBe(true);
    expect(US_STATES.some((s) => s.code === "TX")).toBe(true);
  });

  it("normalizes states and chains cleanly", () => {
    expect(normalizeTerritoryStates([" fl ", "GA", "fl", "invalid", "12"])).toEqual([
      "FL",
      "GA",
    ]);
    expect(
      normalizeTerritoryChains([
        "  Whole   Foods ",
        "whole foods",
        "H-E-B",
        "   ",
      ]),
    ).toEqual(["Whole Foods", "H-E-B"]);
  });

  it("extracts state codes from US addresses", () => {
    expect(
      extractStateCodeFromAddress("525 N Lamar Blvd, Austin, TX 78703"),
    ).toBe("TX");
    expect(extractStateCodeFromAddress("Miami, FL")).toBe("FL");
    expect(extractStateCodeFromAddress("Unknown location")).toBeNull();
  });

  it("matches territory with AND across states and chains", () => {
    const scope = { states: ["FL", "GA"], chains: ["Whole Foods"] };
    expect(
      matchesTerritory(
        {
          stateCode: "FL",
          retailerNames: ["Whole Foods Market #102"],
        },
        scope,
      ),
    ).toBe(true);
    expect(
      matchesTerritory(
        {
          stateCode: "TX",
          retailerNames: ["Whole Foods Market #104"],
        },
        scope,
      ),
    ).toBe(false);
    expect(
      matchesTerritory(
        {
          stateCode: "FL",
          retailerNames: ["Sprouts Farmers Market"],
        },
        scope,
      ),
    ).toBe(false);
    expect(
      matchesTerritory(
        {
          address: "100 Main St, Atlanta, GA 30303",
          retailerNames: ["whole foods"],
        },
        scope,
      ),
    ).toBe(true);
  });

  it("lists each chain once, however its stores are written", () => {
    expect(
      chainsInStoreNames([
        "HEB", "H-E-B #614", "Heb 725", "Walmart - Austin", "Walmart", "N/A", "Target Liquor",
      ]),
    ).toEqual(["H-E-B", "Walmart", "Target Liquor"]);
    expect(normalizeTerritoryChains(["HEB", "H-E-B", "Publix"])).toEqual(["HEB", "Publix"]);
  });

  it("matches a chain by its rule, not by a word in the name", () => {
    const target = { states: [], chains: ["Target"] };
    expect(matchesTerritory({ retailerNames: ["Target #1201"] }, target)).toBe(true);
    expect(matchesTerritory({ retailerNames: ["Target Liquor"] }, target)).toBe(false);
    expect(
      matchesTerritoryEvent({ name: "Target spring demo", retailer: { name: "Publix #42" } }, target),
    ).toBe(false);
    expect(
      matchesTerritoryEvent({ name: "8/16/2026 - 1 Main St (Target #12) · Demo" }, target),
    ).toBe(true);
  });

  it("matches enriched EventsQuery event shapes", () => {
    expect(
      matchesTerritoryEvent(
        {
          address: "123 Market St",
          name: "Demo",
          state: null,
          location: { state: { code: "GA" } },
          retailer: { name: "Publix #42" },
          request: null,
        },
        { states: ["GA"], chains: ["Publix"] },
      ),
    ).toBe(true);
    expect(
      matchesTerritoryEvent(
        {
          address: "123 Market St, Orlando, FL 32801",
          name: "Demo",
          state: null,
          location: null,
          retailer: null,
          request: { retailerName: "Target", state: { code: "FL" } },
        },
        { states: ["GA"], chains: [] },
      ),
    ).toBe(false);
  });

  it("formats compact summary labels", () => {
    expect(formatTerritorySummary(["fl", "ga"], [])).toBe("FL, GA");
    expect(formatTerritorySummary(["FL", "GA", "TX", "NC"], [])).toBe(
      "FL, GA +2",
    );
    expect(formatTerritorySummary(["FL"], ["Whole Foods", "Publix"])).toBe(
      "FL · 2 chains",
    );
  });
});

describe("a filter and the names staff combined", () => {
  const rows = [{ name: "total vine", retailer: "Total Wine & More", wholeChain: false }];
  const renames = toRetailerRenames(rows);
  const answer = (value: unknown) => ({ toPromise: async () => value });
  const load = (tenant: string, force = false) =>
    useRetailerRenamesStore.getState().load(tenant, { force });

  beforeEach(() => {
    useRetailerRenamesStore.getState().resetForTests();
    hoisted.fetchQueryMock.mockReset().mockReturnValue(answer({ retailerRenames: rows }));
  });
  afterEach(() => useRetailerRenamesStore.getState().resetForTests());

  it("offers the row's name once, and keeps names nobody combined as written", () => {
    expect(chainsInStoreNames(["Total Vine", "Total Wine #903", "HEB"], renames)).toEqual([
      "Total Wine & More",
      "H-E-B",
    ]);
    expect(currentChains(["HEB", "Total Vine", "Total Wine"], renames)).toEqual([
      "HEB",
      "Total Wine & More",
    ]);
    expect(currentChains(["HEB", "Total Vine"], undefined)).toEqual(["HEB", "Total Vine"]);
  });

  it("keeps a list's rows that carry the name as typed", () => {
    const scope = { states: [], chains: ["Total Wine & More"], renames };
    const event = { name: "Demo", retailer: null, request: { retailerName: "Total Vine" } };
    expect(matchesTerritoryEvent(event, scope)).toBe(true);
    expect(matchesTerritoryEvent(event, { ...scope, renames: undefined })).toBe(false);
    const active = { ...scope, active: true, mode: "territory" as const, summaryLabel: "" };
    expect(matchesTerritoryScope(active, { retailer: "Total Vine #12" })).toBe(true);
    expect(matchesTerritoryScope(active, { retailer: "Spec's" })).toBe(false);
  });

  it("asks once a minute, again after a change, and never mixes two brands", async () => {
    await load("1");
    const held = useRetailerRenamesStore.getState().renames;
    expect(held?.byName.get("total vine")).toBe("Total Wine & More");
    await load("1");
    expect(hoisted.fetchQueryMock).toHaveBeenCalledTimes(1);
    // The same answer again redraws nothing.
    await load("1", true);
    expect(hoisted.fetchQueryMock).toHaveBeenCalledTimes(2);
    expect(useRetailerRenamesStore.getState().renames).toBe(held);

    let late: (rows: unknown) => void = () => {};
    hoisted.fetchQueryMock.mockReturnValue({
      toPromise: () => new Promise((done) => (late = done)),
    });
    const first = load("1", true);
    hoisted.fetchQueryMock.mockReturnValue(answer({ retailerRenames: [] }));
    await load("2");
    late({ retailerRenames: rows });
    await first;
    expect(useRetailerRenamesStore.getState()).toMatchObject({
      tenantId: "2",
      renames: undefined,
    });
  });

  it("filters by the names as typed when the server cannot answer", async () => {
    hoisted.fetchQueryMock.mockReturnValue({
      toPromise: async () => {
        throw new Error("Cannot query field 'retailerRenames'");
      },
    });
    await expect(load("1")).resolves.toBeUndefined();
    expect(useRetailerRenamesStore.getState().renames).toBeUndefined();
  });

  it("sends the current name of a retailer saved before it was combined", async () => {
    localStorage.clear();
    useTerritoryStore.getState().resetForTests();
    useAuthStore.setState({ token: "jwt-1", tenantUuid: "tenant-uuid-1", tenantId: "1" });
    useTerritoryStore.getState().setTerritory({ states: [], chains: ["Total Vine"] });
    expect(readCurrentTerritoryFilterArgs(true)).toEqual({ chains: ["Total Vine"] });
    await load("1");
    expect(readCurrentTerritoryFilterArgs(true)).toEqual({ chains: ["Total Wine & More"] });
    // What was saved stays, so putting the names back puts the filter back.
    expect(useTerritoryStore.getState().territory.chains).toEqual(["Total Vine"]);
    await load("2");
    expect(readCurrentTerritoryFilterArgs(true)).toEqual({ chains: ["Total Vine"] });
  });
});

describe("R10 territoryStore persistence & isolation", () => {
  beforeEach(() => {
    localStorage.clear();
    useTerritoryStore.getState().resetForTests();
    hoisted.commitMutationMock.mockReset();
    hoisted.fetchQueryMock.mockReset();
    hoisted.isClient = true;
    useAuthStore.setState({
      user: {
        __typename: "CustomUserType",
        id: "user-1",
        uuid: "u-1",
        email: "rmm@brand.com",
        firstName: "Ava",
        lastName: "West",
        username: "ava",
        image: null,
        role: { __typename: "RoleType", id: "r-1", uuid: "ru-1", name: "client" },
      },
      token: "jwt-1",
      tenantUuid: "tenant-uuid-1",
      tenantId: "Tenant:1",
    });
  });

  afterEach(() => {
    useTerritoryStore.getState().resetForTests();
  });

  it("isolates storage keys by userId and tenantKey and snaps on workspace switch", () => {
    const store = useTerritoryStore.getState();
    store.syncContext("user-1", "tenant-uuid-1");
    store.setTerritory({ states: ["FL", "GA"], chains: ["Publix"] });

    expect(useTerritoryStore.getState().territory).toEqual({
      states: ["FL", "GA"],
      chains: ["Publix"],
      mode: "territory",
    });
    expect(
      localStorage.getItem(
        buildTerritoryStorageKey("user-1", "tenant-uuid-1"),
      ),
    ).toContain("Publix");

    // Switch tenant -> snaps cleanly without leaking FL/GA
    useAuthStore.setState({ tenantUuid: "tenant-uuid-2", tenantId: "Tenant:2" });
    useTerritoryStore.getState().syncContext("user-1", "tenant-uuid-2");
    expect(useTerritoryStore.getState().territory).toEqual({
      states: [],
      chains: [],
      mode: "national",
    });

    // Switch back -> restores saved FL/GA
    useAuthStore.setState({ tenantUuid: "tenant-uuid-1", tenantId: "Tenant:1" });
    useTerritoryStore.getState().syncContext("user-1", "tenant-uuid-1");
    expect(useTerritoryStore.getState().territory.states).toEqual(["FL", "GA"]);
  });

  it("handles unauthenticated or failed SetMyPreferencesMutation gracefully", () => {
    useAuthStore.setState({ token: null });
    useTerritoryStore.getState().syncContext("anon", "default");
    useTerritoryStore.getState().setTerritory({ states: ["TX"], chains: [] });
    expect(hoisted.commitMutationMock).not.toHaveBeenCalled();
    expect(useTerritoryStore.getState().territory.states).toEqual(["TX"]);

    // Authenticated but commitMutation throws
    useAuthStore.setState({ token: "jwt-1" });
    hoisted.commitMutationMock.mockImplementation(() => {
      throw new Error("Network offline");
    });
    expect(() =>
      useTerritoryStore.getState().setMode("national"),
    ).not.toThrow();
    expect(useTerritoryStore.getState().territory.mode).toBe("national");
  });

  it("hydrates from MyPreferencesQuery territoriesByTenant without clobbering dirty local edits", async () => {
    hoisted.fetchQueryMock.mockReturnValue({
      toPromise: async () => ({
        myPreferences: {
          prefs: {
            territoriesByTenant: {
              "tenant-uuid-1": {
                states: ["CA", "OR"],
                chains: ["Erewhon"],
                mode: "territory",
              },
            },
          },
        },
      }),
    });
    useTerritoryStore.getState().syncContext("user-1", "tenant-uuid-1");
    await useTerritoryStore
      .getState()
      .hydrateFromServer("user-1", "tenant-uuid-1");
    expect(useTerritoryStore.getState().territory).toEqual({
      states: ["CA", "OR"],
      chains: ["Erewhon"],
      mode: "territory",
    });

    // Clear removes storage and sends null to server
    useTerritoryStore.getState().clearTerritory();
    expect(useTerritoryStore.getState().territory.mode).toBe("national");
    expect(
      localStorage.getItem(
        buildTerritoryStorageKey("user-1", "tenant-uuid-1"),
      ),
    ).toBeNull();
    expect(resolveTenantTerritoryKey("uuid-a", "id-a")).toBe("uuid-a");
  });

  it("marks territory hydrated in finally even if MyPreferencesQuery fails and gates on token", async () => {
    const contextKey = buildTerritoryStorageKey("user-1", "tenant-uuid-1");
    expect(
      selectTerritoryHydrationReady(
        useTerritoryStore.getState().hydratedKeys,
        "jwt-1",
        "user-1",
        "tenant-uuid-1",
      ),
    ).toBe(false);
    expect(
      selectTerritoryHydrationReady({}, null, "user-1", "tenant-uuid-1"),
    ).toBe(true);

    hoisted.fetchQueryMock.mockReturnValue({
      toPromise: async () => {
        throw new Error("Offline");
      },
    });
    useTerritoryStore.getState().syncContext("user-1", "tenant-uuid-1");
    await useTerritoryStore
      .getState()
      .hydrateFromServer("user-1", "tenant-uuid-1");

    expect(useTerritoryStore.getState().hydratedKeys[contextKey]).toBe(true);
    expect(
      selectTerritoryHydrationReady(
        useTerritoryStore.getState().hydratedKeys,
        "jwt-1",
        "user-1",
        "tenant-uuid-1",
      ),
    ).toBe(true);
  });
});

describe("R10 SparkTopbar, Photos, Approvals, Calendar & Upcoming integrations", () => {
  beforeEach(() => {
    localStorage.clear();
    useTerritoryStore.getState().resetForTests();
    useAuthStore.setState({
      user: {
        __typename: "CustomUserType",
        id: "user-1",
        uuid: "u-1",
        email: "rmm@brand.com",
        firstName: "Ava",
        lastName: "West",
        username: "ava",
        image: null,
        role: { __typename: "RoleType", id: "r-1", uuid: "ru-1", name: "client" },
      },
      token: null,
      tenantUuid: "tenant-uuid-1",
      tenantId: "Tenant:1",
    });
  });

  it("renders Pin territory in SparkTopbar when isClient and empty, and segmented toggle when saved", () => {
    hoisted.isClient = true;
    // Note: React's renderToStaticMarkup calls Zustand's getInitialState() (user=null, tenant=default).
    useAuthStore.setState({ user: null, tenantUuid: null, tenantId: null });
    useTerritoryStore.getState().syncContext(null, "default");
    const emptyHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/client-dashboard"] },
        createElement(SparkTopbar),
      ),
    );
    expect(emptyHtml).toContain("Pin territory");

    useTerritoryStore
      .getState()
      .setTerritory({ states: ["FL", "GA"], chains: [] });

    const savedHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/client-dashboard"] },
        createElement(SparkTopbar),
      ),
    );
    expect(savedHtml).toContain("My Territory · FL, GA");
    expect(savedHtml).toContain("All National");
  });

  it("omits territory control from SparkTopbar when in Admin view", () => {
    hoisted.isClient = false;
    useAuthStore.setState({ user: null, tenantUuid: null, tenantId: null });
    useTerritoryStore.getState().syncContext(null, "default");
    useTerritoryStore
      .getState()
      .setTerritory({ states: ["FL", "GA"], chains: [] });

    const adminHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/"] },
        createElement(SparkTopbar),
      ),
    );
    expect(adminHtml).not.toContain("Pin territory");
    expect(adminHtml).not.toContain("My Territory · FL, GA");
  });

  it("passes territoryStates and territoryChains through photoLibrary toFilterInput", () => {
    const withTerritory = toFilterInput(EMPTY_LIBRARY_FILTERS, {
      approvedOnly: true,
      picksOnly: false,
      startDate: "2026-09-01",
      endDate: "2026-11-29",
      territoryStates: ["FL", "GA"],
      territoryChains: ["Publix"],
    });
    expect(withTerritory.states).toEqual(["FL", "GA"]);
    expect(withTerritory.chains).toEqual(["Publix"]);

    const explicitStateWins = toFilterInput(
      { ...EMPTY_LIBRARY_FILTERS, states: ["TX"] },
      {
        approvedOnly: true,
        picksOnly: false,
        startDate: null,
        endDate: null,
        territoryStates: ["FL", "GA"],
        territoryChains: ["Publix"],
      },
    );
    expect(explicitStateWins.states).toEqual(["TX"]);
    expect(explicitStateWins.chains).toEqual(["Publix"]);
  });

  it("wires R10 territory scoping across Approvals, SidebarCounts, Upcoming, Calendar, and Photos without hardcoded hexes or reload", () => {
    const files = [
      "../layout/TerritoryControl.tsx",
      "../layout/SparkTopbar.tsx",
      "../shared/TerritoryScopeBadge.tsx",
      "../hooks/useSidebarCounts.ts",
      "../components/pages/approvals/SparkClientApprovals.tsx",
      "../components/pages/upcoming/SparkUpcomingEvents.tsx",
      "../components/pages/calendar/SparkCalendar.tsx",
      "../components/pages/photos/SparkPhotoGallery.tsx",
    ];
    for (const rel of files) {
      const code = readSrc(rel);
      expect(code, rel).not.toContain("#c5f546");
      expect(code, rel).not.toContain("#fde047");
      expect(code, rel).not.toContain("#7dd3fc");
      expect(code, rel).not.toContain("window.location.reload");
    }

    expect(readSrc("../hooks/useSidebarCounts.ts")).toContain(
      "ApprovalsTerritoryCountQuery",
    );
    expect(readSrc("../hooks/useSidebarCounts.ts")).not.toContain(
      "first: 2000",
    );
    expect(
      readSrc("../components/pages/upcoming/SparkUpcomingEvents.tsx"),
    ).toContain("matchesTerritoryEvent");
    expect(
      readSrc("../components/pages/calendar/SparkCalendar.tsx"),
    ).toContain("matchesTerritoryEvent");
    expect(
      readSrc("../components/pages/photos/SparkPhotoGallery.tsx"),
    ).toContain("TerritoryPhotoGrid");
  });
});
