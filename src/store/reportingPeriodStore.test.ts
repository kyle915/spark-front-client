import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function memoryStorage(): Storage {
  const kept = new Map<string, string>();
  return {
    get length() {
      return kept.size;
    },
    clear: () => kept.clear(),
    getItem: (key) => kept.get(key) ?? null,
    key: (i) => [...kept.keys()][i] ?? null,
    removeItem: (key) => void kept.delete(key),
    setItem: (key, value) => void kept.set(key, value),
  };
}

const load = async () => {
  vi.resetModules();
  return (await import("./reportingPeriodStore")).useReportingPeriodStore;
};
const LAST_QUARTER = { startDate: "2026-07-01", endDate: "2026-09-30" };

describe("exact reporting dates", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      sessionStorage: memoryStorage(),
      localStorage: memoryStorage(),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("are kept for the visit", async () => {
    const store = await load();
    expect(store.getState().dates).toBeNull();
    store.getState().setPeriod("90d");
    store.getState().setDates(LAST_QUARTER);
    expect((await load()).getState()).toMatchObject({ period: "90d", dates: LAST_QUARTER });
  });

  it("are dropped when a period is picked anywhere", async () => {
    const store = await load();
    store.getState().setDates(LAST_QUARTER);
    store.getState().setPeriod("30d");
    expect(store.getState().dates).toBeNull();
    expect((await load()).getState().dates).toBeNull();
  });

  it("are ignored when what is saved is not two dates", async () => {
    window.sessionStorage.setItem("spark:reporting-dates:v1", "2026-07-01|soon");
    expect((await load()).getState().dates).toBeNull();
  });
});
