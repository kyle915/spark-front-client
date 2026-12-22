import { describe, expect, it } from "vitest";
import { pageUsesTerritory } from "./territoryPages";

describe("pageUsesTerritory", () => {
  it("is true only for pages that filter by the pinned territory", () => {
    for (const path of ["/client-dashboard", "/reports", "/reports/", "/plans"]) {
      expect(pageUsesTerritory(path), path).toBe(true);
    }
    for (const path of [
      "/requests/create",
      "/plans/abc-123",
      "/reports/client-recap",
      "/recap/view/abc-123",
      "/brand-kit",
      "/help",
      "/",
    ]) {
      expect(pageUsesTerritory(path), path).toBe(false);
    }
  });
});
