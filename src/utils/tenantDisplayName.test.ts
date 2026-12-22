import { describe, expect, it } from "vitest";
import { tenantDisplayName, workspaceBrandName } from "./tenantDisplayName";

describe("tenantDisplayName", () => {
  it("prefers the tenant slug", () => {
    expect(tenantDisplayName("gfkv-pivot-energy-drink", "pivot-energy-drink")).toBe("Pivot Energy Drink");
  });
  it("strips the 4-char code prefix from a request-form slug", () => {
    expect(tenantDisplayName("gfkv-pivot-energy-drink")).toBe("Pivot Energy Drink");
  });
  it("upper-cases known short tokens", () => {
    expect(tenantDisplayName(null, "torch-thc")).toBe("Torch THC");
  });
  it("returns empty for nothing", () => {
    expect(tenantDisplayName(null, null)).toBe("");
  });
});

describe("workspaceBrandName", () => {
  it("uses the saved name when it is a real name", () => {
    expect(workspaceBrandName("Brew Dr. Kombucha", "brew-dr-kombucha", "brew-dr-kombucha")).toBe(
      "Brew Dr. Kombucha",
    );
  });
  it("never shows a slug saved as the name", () => {
    const slug = "botx-mark-anthony-brands";
    expect(workspaceBrandName(slug, slug, slug)).toBe("Mark Anthony Brands");
    expect(workspaceBrandName(slug, slug, "mark-anthony-brands")).toBe("Mark Anthony Brands");
    expect(workspaceBrandName(slug)).toBe("Mark Anthony Brands");
  });
});
