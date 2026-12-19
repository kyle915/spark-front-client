import { describe, expect, it } from "vitest";
import {
  countCatalogCsv,
  deriveCodePrefix,
  parseLaunchFieldMarkets,
  slugifyBrand,
  validateLabelSwaps,
  validateSlug,
} from "./launchWizard";

describe("launch wizard validation", () => {
  it("derives a plain exact slug, never an ighn- prefix", () => {
    expect(slugifyBrand("Drink Lyft")).toBe("drink-lyft");
    expect(slugifyBrand("LYT")).toBe("lyt");
  });

  it("rejects loose or malformed slugs", () => {
    expect(validateSlug("drink-lyft")).toBeNull();
    expect(validateSlug("Drink Lyft")).not.toBeNull();
    expect(validateSlug("drink--lyft")).not.toBeNull();
    expect(validateSlug("")).not.toBeNull();
  });

  it("counts catalog rows and validates swaps", () => {
    expect(countCatalogCsv("name,sku\nA,1\nB,2\n")).toBe(2);
    expect(countCatalogCsv("")).toBe(0);
    expect(validateLabelSwaps("Liquid Death=Acme")).toBeNull();
    expect(validateLabelSwaps("Liquid Death")).not.toBeNull();
  });

  it("derives a readable code prefix", () => {
    expect(deriveCodePrefix("drink-lyft", "Drink Lyft")).toBe("DL");
    expect(deriveCodePrefix("acme", "Acme")).toBe("AC");
  });

  it("parses newline-separated Field Marketing markets preserving commas and deduplicating", () => {
    expect(
      parseLaunchFieldMarkets("Denver, CO\n\nAustin, TX\ndenver, co\nLos Angeles, CA"),
    ).toEqual([
      {
        key: "denver-co",
        label: "Denver, CO",
        managerName: "",
        managerEmail: "",
        managerPhone: "",
      },
      {
        key: "austin-tx",
        label: "Austin, TX",
        managerName: "",
        managerEmail: "",
        managerPhone: "",
      },
      {
        key: "los-angeles-ca",
        label: "Los Angeles, CA",
        managerName: "",
        managerEmail: "",
        managerPhone: "",
      },
    ]);
  });

  it("caps parsed launch markets at 50 entries", () => {
    const text = Array.from({ length: 65 }, (_, i) => `Market ${i + 1}`).join("\n");
    expect(parseLaunchFieldMarkets(text)).toHaveLength(50);
  });
});
