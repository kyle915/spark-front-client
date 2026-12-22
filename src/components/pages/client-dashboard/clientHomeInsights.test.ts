import { describe, expect, it } from "vitest";
import {
  canCreateRequests,
  pickRebookStores,
  repeatVisitSentence,
  type StoreActionRow,
  type VisitOrdinalRow,
} from "./clientHomeInsights";

const visit = (key: string, over: Partial<VisitOrdinalRow> = {}): VisitOrdinalRow => ({
  key,
  visits: 20,
  uniqueStores: 8,
  unitsSold: 128,
  avgUnitsSold: 6.4,
  ...over,
});

describe("repeatVisitSentence", () => {
  it("states both server averages in the same words whichever is higher", () => {
    expect(
      repeatVisitSentence([visit("visit_1"), visit("visit_2", { unitsSold: 182, avgUnitsSold: 9.1 })]),
    ).toBe("Stores sold 9.1 units per demo on their second visit, against 6.4 on the first.");
    expect(
      repeatVisitSentence([visit("visit_1"), visit("visit_2", { unitsSold: 80, avgUnitsSold: 4 })]),
    ).toBe("Stores sold 4.0 units per demo on their second visit, against 6.4 on the first.");
  });

  it("says nothing when either group is small or has no real sales", () => {
    const ok = visit("visit_1");
    for (const second of [
      visit("visit_2", { uniqueStores: 4 }),
      visit("visit_2", { visits: 9 }),
      visit("visit_2", { unitsSold: 0, avgUnitsSold: 0 }),
      visit("visit_2", { avgUnitsSold: null }),
      // 20 visits, but the average rests on 3 of them
      visit("visit_2", { unitsSold: 30, avgUnitsSold: 10 }),
    ]) {
      expect(repeatVisitSentence([ok, second])).toBeNull();
    }
    expect(repeatVisitSentence([ok])).toBeNull();
  });
});

describe("pickRebookStores", () => {
  const row = (over: Partial<StoreActionRow> = {}): StoreActionRow => ({
    storeKey: "s1",
    storeName: "Total Wine",
    state: "TX",
    visitsCount: 2,
    unitsSold: 42,
    conversionPct: 31.4,
    bucket: "scale_rebook",
    ...over,
  });

  it("takes three recommended stores the map can find, with their results", () => {
    const picked = pickRebookStores([
      row(),
      row({ storeKey: "s2", bucket: "restock_first" }),
      row({ storeKey: "total wine|TX" }),
      row({ storeKey: "s3", unitsSold: 0 }),
      row({ storeKey: "s4", visitsCount: 1 }),
      row({ storeKey: "s5" }),
      row({ storeKey: "s6" }),
    ]);
    expect(picked.map((s) => s.storeKey)).toEqual(["s1", "s4", "s5"]);
    expect(picked[0]).toMatchObject({
      label: "Total Wine, TX",
      result: "42 units · 31% conversion · 2 demos",
    });
  });
});

describe("canCreateRequests", () => {
  it("matches the roles the server accepts", () => {
    expect(canCreateRequests({ role: { name: "Client" } })).toBe(true);
    expect(canCreateRequests({ email: "a@igniteproductions.co" })).toBe(true);
    expect(canCreateRequests({ role: { name: "Spark Admin" } })).toBe(true);
    expect(canCreateRequests({ role: { name: "Ambassador" } })).toBe(false);
    expect(canCreateRequests(null)).toBe(false);
  });
});
