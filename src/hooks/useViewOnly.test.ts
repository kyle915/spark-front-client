import { beforeEach, describe, expect, it, vi } from "vitest";
import { distributorScopeKey, rememberDistributorScope } from "./useViewOnly";

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});

describe("distributor scope memory", () => {
  beforeEach(() => saved.clear());

  it("keeps one answer per person and brand", () => {
    expect(distributorScopeKey({ uuid: "u1" }, "brand-a")).toBe("u1:brand-a");
    expect(distributorScopeKey({ uuid: "u1" }, "brand-b")).toBe("u1:brand-b");
    expect(distributorScopeKey(null, "brand-a")).toBeNull();
    expect(distributorScopeKey({ uuid: "u1" }, null)).toBeNull();
  });

  it("remembers only a yes, so a full login is asked again next time", () => {
    rememberDistributorScope("u1:brand-a", {
      isDistributorScoped: true,
      distributorNames: ["Northline Distributing"],
    });
    rememberDistributorScope("u1:brand-b", {
      isDistributorScoped: false,
      distributorNames: [],
    });
    expect(JSON.parse(saved.get("@spark.distributorScope") ?? "{}")).toEqual({
      "u1:brand-a": ["Northline Distributing"],
    });
  });

  it("forgets the yes once the server says no", () => {
    rememberDistributorScope("u1:brand-a", {
      isDistributorScoped: false,
      distributorNames: [],
    });
    expect(JSON.parse(saved.get("@spark.distributorScope") ?? "{}")).toEqual({});
  });
});
