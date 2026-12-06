import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Store } from "./accountStores";
import type { StoreSignalRow } from "./storeSignals";
import {
  isPlanWaveAsyncReady,
  parsePlanWaveParams,
  pickRecommendedWaveDoors,
  stripPlanWaveSearchParams,
} from "./planWavePrefill";
import { useAccountList } from "./useAccountList";

function makeStore(overrides: Partial<Store>): Store {
  return {
    key: "s-1",
    name: "Store 1",
    market: "Austin, TX",
    state: "TX",
    address: "100 Main St, Austin, TX 78701",
    coverage: "sampled",
    visitCount: 1,
    planned: false,
    position: { lat: 30.27, lng: -97.74 },
    lastRequestDate: null,
    lastVisitDate: "2026-10-01",
    city: "Austin",
    source: "requests",
    onList: false,
    positionStatus: null,
    ...overrides,
  };
}

describe("planWavePrefill (R8 /account-map?planWave=1&count=Z)", () => {
  it("parses and strips planWave + count URL parameters", () => {
    const params = new URLSearchParams("planWave=1&count=8&state=TX");
    expect(parsePlanWaveParams(params)).toEqual({ count: 8 });

    const stripped = stripPlanWaveSearchParams(params);
    expect(stripped.get("planWave")).toBeNull();
    expect(stripped.get("count")).toBeNull();
    expect(stripped.get("state")).toBe("TX");

    expect(parsePlanWaveParams(new URLSearchParams("planWave=0&count=5"))).toBeNull();
    expect(parsePlanWaveParams(new URLSearchParams("planWave=1&count=0"))).toBeNull();
  });

  it("parses and strips optional planId when launched from a campaign plan", () => {
    const params = new URLSearchParams(
      "planWave=1&count=12&planId=plan-42&state=CA",
    );
    expect(parsePlanWaveParams(params)).toEqual({
      count: 12,
      activationPlanId: "plan-42",
    });

    const stripped = stripPlanWaveSearchParams(params);
    expect(stripped.get("planWave")).toBeNull();
    expect(stripped.get("count")).toBeNull();
    expect(stripped.get("planId")).toBeNull();
    expect(stripped.get("state")).toBe("CA");
  });

  it("ranks OOS/reorder signals > never_visited onList > never_visited > overdue repeat/sampled and skips planned/addressless doors", () => {
    const stores: Store[] = [
      makeStore({ key: "planned", name: "Planned Door", planned: true, coverage: "never_visited", onList: true }),
      makeStore({ key: "no-addr", name: "No Address", address: "   ", coverage: "never_visited" }),
      makeStore({ key: "sampled-new", name: "Sampled Recent", coverage: "sampled", lastVisitDate: "2026-11-20" }),
      makeStore({ key: "repeat-old", name: "Repeat Old", coverage: "repeat", visitCount: 4, lastVisitDate: "2026-08-01" }),
      makeStore({ key: "never-other", name: "Never Other", coverage: "never_visited", onList: false }),
      makeStore({ key: "never-list", name: "Never On List", coverage: "never_visited", onList: true }),
      makeStore({ key: "oos-door", name: "OOS Door", coverage: "sampled", lastVisitDate: "2026-11-25" }),
    ];
    const signals: StoreSignalRow[] = [
      {
        recapUuid: "r-1",
        storeKey: "oos-door",
        storeName: "OOS Door",
        address: "100 Main St",
        city: "Austin",
        stateCode: "TX",
        eventDate: "2026-11-25",
        stockoutRisk: "Out of stock",
        reorderOpportunity: "",
        managerContact: "",
        managerNote: "",
        competitorBrand: "",
        competitorPromo: "",
        rmmEmail: "",
        distributorName: "",
      },
    ];

    const picked = pickRecommendedWaveDoors(stores, signals, 4);
    expect(picked.map((s) => s.key)).toEqual([
      "oos-door",
      "never-list",
      "never-other",
      "repeat-old",
    ]);
  });

  it("gates planWave until useAccountList, AccountMapStoreSignalsQuery, and territoryStore hydration all settle", () => {
    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "loading",
        signalsSettledForTenant: "Tenant:1",
        tenantId: "Tenant:1",
        territoryHydrated: true,
      }),
    ).toBe(false);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "ready",
        signalsSettledForTenant: null,
        tenantId: "Tenant:1",
        territoryHydrated: true,
      }),
    ).toBe(false);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "ready",
        signalsSettledForTenant: "Tenant:1",
        tenantId: "Tenant:2",
        territoryHydrated: true,
      }),
    ).toBe(false);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "ready",
        signalsSettledForTenant: "Tenant:1",
        tenantId: "Tenant:1",
        territoryHydrated: false,
      }),
    ).toBe(false);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "ready",
        signalsSettledForTenant: "Tenant:1",
        tenantId: "Tenant:1",
        territoryHydrated: true,
      }),
    ).toBe(true);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "error",
        signalsSettledForTenant: "",
        tenantId: null,
        territoryHydrated: true,
      }),
    ).toBe(true);

    expect(
      isPlanWaveAsyncReady({
        accountListStatus: "off",
        signalsSettledForTenant: "",
        tenantId: undefined,
        territoryHydrated: true,
      }),
    ).toBe(true);
  });

  it("initializes useAccountList as loading on first render when tenantId is present (never off)", () => {
    let firstStatusForTenant: string | null = null;
    let firstStatusWithoutTenant: string | null = null;

    function Probe({ tenantId, onStatus }: { tenantId: string | null; onStatus: (s: string) => void }) {
      const list = useAccountList(tenantId);
      onStatus(list.status);
      return null;
    }

    renderToStaticMarkup(
      createElement(Probe, {
        tenantId: "Tenant:1",
        onStatus: (s) => {
          firstStatusForTenant = s;
        },
      }),
    );
    renderToStaticMarkup(
      createElement(Probe, {
        tenantId: null,
        onStatus: (s) => {
          firstStatusWithoutTenant = s;
        },
      }),
    );

    expect(firstStatusForTenant).toBe("loading");
    expect(firstStatusWithoutTenant).toBe("off");
  });
});
