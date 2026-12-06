import { describe, expect, it } from "vitest";
import {
  buildAccountMapShareUrl,
  parseAccountMapSearchParams,
  writeAccountMapSearchParams,
  type AccountMapViewSnapshot,
} from "./accountMapViewUrl";

describe("accountMapViewUrl", () => {
  it("round-trips full account map filters and normalizes retailer + state + market", () => {
    const incoming = new URLSearchParams(
      "state=Texas&retailer=H-E-B&market=Austin%7Ctx&coverage=never-visited&overdue=1&overdueDays=45&signals=1&q=endcap",
    );
    const parsed = parseAccountMapSearchParams(incoming);
    expect(parsed).toEqual({
      q: "endcap",
      coverage: "never_visited",
      state: "TX",
      states: [],
      retailer: "h e b",
      market: "austin|TX",
      overdue: true,
      overdueDays: 45,
      signals: true,
    });

    const written = writeAccountMapSearchParams(new URLSearchParams(), parsed);
    expect(written.get("state")).toBe("TX");
    expect(written.get("retailer")).toBe("h e b");
    expect(written.get("market")).toBe("austin|TX");
    expect(written.get("coverage")).toBe("never_visited");
    expect(written.get("overdue")).toBe("1");
    expect(written.get("overdueDays")).toBe("45");
    expect(written.get("signals")).toBe("1");
    expect(written.get("q")).toBe("endcap");
  });

  it("supports multi-state AI views via states param", () => {
    const snap: AccountMapViewSnapshot = {
      q: "",
      coverage: "never_visited",
      state: "all",
      states: ["WI", "MN"],
      retailer: "all",
      market: "all",
      overdue: false,
      overdueDays: 60,
      signals: false,
    };
    const params = writeAccountMapSearchParams(new URLSearchParams(), snap);
    expect(params.get("states")).toBe("WI,MN");
    expect(params.get("state")).toBeNull();
    expect(parseAccountMapSearchParams(params).states).toEqual(["WI", "MN"]);
  });

  it("preserves transient wave params on write but strips them from shareable URLs", () => {
    const base = new URLSearchParams("planWave=1&planWaveCount=5&wave=1&waveStores=s1");
    const snap: AccountMapViewSnapshot = {
      q: "",
      coverage: "never_visited",
      state: "TX",
      states: [],
      retailer: "h e b",
      market: "all",
      overdue: false,
      overdueDays: 60,
      signals: false,
    };

    const synced = writeAccountMapSearchParams(base, snap);
    expect(synced.get("planWave")).toBe("1");
    expect(synced.get("wave")).toBe("1");
    expect(synced.get("state")).toBe("TX");

    const shared = buildAccountMapShareUrl(
      "https://admin.spark.igniteagency.com/account-map",
      base,
      snap,
    );
    const sharedParams = new URL(shared).searchParams;
    expect(sharedParams.get("planWave")).toBeNull();
    expect(sharedParams.get("wave")).toBeNull();
    expect(sharedParams.get("waveStores")).toBeNull();
    expect(sharedParams.get("state")).toBe("TX");
    expect(sharedParams.get("retailer")).toBe("h e b");
    expect(sharedParams.get("coverage")).toBe("never_visited");
  });
});
