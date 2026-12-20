import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  catalogSampleOptions,
  extractProductsSampledTypes,
  filterProductsByAllowedTypes,
  isProductsSampledMultiselect,
  matchProductForSampleOption,
  optionCategoryPrefix,
  sampleQtyLabels,
  optionSkuName,
  productSampleQtyHelper,
  productSampleQtyUnit,
  productSamplesFromSelections,
  sampleOptionSelected,
  splitChoiceOptionsWithUnlisted,
} from "./productsSampledQty";

describe("productSampleQtyHelper", () => {
  it("follows a template label that isn't counted in cans", () => {
    expect(productSampleQtyHelper("Products Sampled", "Samples distributed")).toBe(
      "Tap each SKU you handed out, then enter samples distributed for each.",
    );
    expect(productSampleQtyUnit("Products Sampled", "Samples distributed")).toBe("qty");
  });

  it("keeps cans and cases copy", () => {
    expect(productSampleQtyHelper("Products Sampled", "Cans sampled")).toContain("how many cans");
    expect(productSampleQtyHelper("Products Sampled")).toContain("how many cans");
    expect(productSampleQtyUnit("Products Sampled", "Cans sampled")).toBe("cans");
    expect(productSampleQtyHelper("Product Seeding", "Samples distributed")).toContain("cases");
  });
});

const products = [
  { id: "1", name: "Mt. Death", category: "Sparkling Water" },
  { id: "2", name: "Killer Cola", category: "Sparkling Water" },
  { id: "3", name: "Sparkling Water", category: "Mountain Water" },
  { id: "4", name: "Feastables Peanut Butter Cup", category: "Sparkling Water" },
];

describe("optionSkuName", () => {
  it("strips the LD category — name prefix", () => {
    expect(optionSkuName("Sparkling Water — Mt. Death")).toBe("Mt. Death");
  });

  it("accepts a spaced hyphen", () => {
    expect(optionSkuName("Sparkling Water - Killer Cola")).toBe("Killer Cola");
  });
});

describe("isProductsSampledMultiselect", () => {
  it("matches the LD field", () => {
    expect(
      isProductsSampledMultiselect({
        name: "Products Sampled",
        type: "multiselect",
      }),
    ).toBe(true);
  });

  it("matches Product Seeding Cases Dropped by SKU", () => {
    expect(
      isProductsSampledMultiselect({
        name: "Cases Dropped by SKU",
        type: "multiselect",
      }),
    ).toBe(true);
  });

  it("ignores other multiselects", () => {
    expect(
      isProductsSampledMultiselect({
        name: "Had tried flavor before",
        type: "multiselect",
      }),
    ).toBe(false);
  });
});

describe("matchProductForSampleOption", () => {
  it("matches Category — Name to the catalog row", () => {
    const hit = matchProductForSampleOption(
      "Sparkling Water — Mt. Death",
      products,
    );
    expect(hit?.id).toBe("1");
  });

  it("disambiguates Sparkling Water SKU via category", () => {
    const hit = matchProductForSampleOption(
      "Mountain Water — Sparkling Water",
      products,
    );
    expect(hit?.id).toBe("3");
  });

  it("finds Feastables by label", () => {
    const hit = matchProductForSampleOption(
      "Sparkling Water — Feastables Peanut Butter Cup",
      products,
    );
    expect(hit?.id).toBe("4");
  });
});

describe("productSamplesFromSelections", () => {
  it("emits productId + quantity for selected pills with qty", () => {
    const rows = productSamplesFromSelections(
      [
        "Sparkling Water — Mt. Death",
        "Sparkling Water — Killer Cola",
        "Sparkling Water — Doctor Death",
      ],
      { "1": "12", "2": "0", "9": "99" },
      products,
      (raw) => {
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
      },
    );
    expect(rows).toEqual([{ productId: "1", quantity: 12 }]);
  });
});

describe("catalogSampleOptions", () => {
  it("builds Type — Name labels from the product catalog", () => {
    expect(catalogSampleOptions(products)).toEqual([
      "Mountain Water — Sparkling Water",
      "Sparkling Water — Feastables Peanut Butter Cup",
      "Sparkling Water — Killer Cola",
      "Sparkling Water — Mt. Death",
    ]);
  });

  it("returns empty when the catalog is empty", () => {
    expect(catalogSampleOptions([])).toEqual([]);
  });
});

describe("sampleOptionSelected", () => {
  it("matches exact catalog labels", () => {
    expect(
      sampleOptionSelected("Sparkling Water — Mt. Death", [
        "Sparkling Water — Mt. Death",
      ]),
    ).toBe(true);
  });

  it("matches a legacy bare SKU name to the catalog pill", () => {
    expect(
      sampleOptionSelected("Sparkling Water — Mt. Death", ["Mt. Death"]),
    ).toBe(true);
  });

  it("never collides across different brand lines that share a flavor name", () => {
    expect(optionCategoryPrefix("White Claw — Pineapple")).toBe("White Claw");
    expect(optionCategoryPrefix("The Finnish Long Drink — Pineapple")).toBe(
      "The Finnish Long Drink",
    );
    expect(optionCategoryPrefix("Mt. Death")).toBeNull();
    expect(
      sampleOptionSelected("White Claw — Pineapple", [
        "The Finnish Long Drink — Pineapple",
      ]),
    ).toBe(false);
    expect(
      sampleOptionSelected("The Finnish Long Drink — Pineapple", [
        "The Finnish Long Drink — Pineapple",
      ]),
    ).toBe(true);
  });
});

describe("extractProductsSampledTypes, filterProductsByAllowedTypes & splitChoiceOptionsWithUnlisted", () => {
  it("extracts productsSampledProductTypes from template layout objects and JSON strings", () => {
    expect(
      extractProductsSampledTypes({
        productsSampledProductTypes: ["The Finnish Long Drink"],
      }),
    ).toEqual(["The Finnish Long Drink"]);
    expect(
      extractProductsSampledTypes(
        JSON.stringify({ productsSampledProductTypes: ["  The Finnish Long Drink  ", ""] }),
      ),
    ).toEqual(["The Finnish Long Drink"]);
    expect(extractProductsSampledTypes({})).toBeNull();
    expect(extractProductsSampledTypes(null)).toBeNull();
  });

  it("scopes multi-brand tenant catalogs to allowedTypes with safe fallback when empty", () => {
    const mabProducts = [
      { id: "1", name: "Grilled Pineapple Margarita", category: "Cayman Jack" },
      { id: "2", name: "Traditional Citrus", category: "The Finnish Long Drink" },
      { id: "3", name: "Pineapple", category: "The Finnish Long Drink" },
    ];
    expect(
      filterProductsByAllowedTypes(mabProducts, ["The Finnish Long Drink"]).map(
        (p) => p.id,
      ),
    ).toEqual(["2", "3"]);
    // Unset allowedTypes returns all products (e.g. On-Premise full MAB catalog)
    expect(filterProductsByAllowedTypes(mabProducts, null)).toHaveLength(3);
    // Stale filter matching zero products falls back safely
    expect(filterProductsByAllowedTypes(mabProducts, ["Unknown Line"])).toHaveLength(3);
  });

  it("surfaces stored out-of-template selections so admins can unmark Cayman Jack on Long Drink recaps", () => {
    const templateOptions = [
      "The Finnish Long Drink — Cranberry",
      "The Finnish Long Drink — Pineapple",
      "The Finnish Long Drink — Traditional Citrus",
    ];
    const storedSelected = [
      "Cayman Jack — Grilled Pineapple Margarita",
      "Cayman Jack — Mango Margarita",
      "Cayman Jack — Mexican Sunrise",
      "The Finnish Long Drink — Traditional Citrus",
      "The Finnish Long Drink — Pineapple",
    ];
    expect(
      splitChoiceOptionsWithUnlisted(templateOptions, storedSelected),
    ).toEqual({
      listedOptions: templateOptions,
      unlistedSelected: [
        "Cayman Jack — Grilled Pineapple Margarita",
        "Cayman Jack — Mango Margarita",
        "Cayman Jack — Mexican Sunrise",
      ],
    });
  });

  it("wires unlisted choice removal and template product-line scoping across RecapCustomView, SparkRecapCreate, and RecapForm", () => {
    const customView =
      readFileSync(resolve(__dirname, "./RecapCustomView.tsx"), "utf8") +
      "\n" +
      readFileSync(resolve(__dirname, "./RecapCustomPrimitives.tsx"), "utf8");
    expect(customView).toContain('data-testid="recap-unlisted-choices-box"');
    expect(customView).toContain('data-testid="recap-remove-unlisted-choices-btn"');
    expect(customView).toContain('data-testid="recap-clear-unlisted-samples-btn"');
    expect(customView).toContain("extractProductsSampledTypes");

    const createView = readFileSync(
      resolve(__dirname, "./SparkRecapCreate.tsx"),
      "utf8",
    );
    expect(createView).toContain("filterProductsByAllowedTypes");
    expect(createView).toContain("splitChoiceOptionsWithUnlisted");

    const checkinForm = readFileSync(
      resolve(__dirname, "../components/pages/checkin/RecapForm.tsx"),
      "utf8",
    );
    expect(checkinForm).toContain("unlistedSelected");
  });
});

describe("sampleQtyLabels", () => {
  it("reads the template layout copy (object or JSON string)", () => {
    const layout = { sampleQtyLabel: "Cans sampled", sampleQtyTotalLabel: "Total cans sampled" };
    expect(sampleQtyLabels(layout)).toEqual({
      perSku: "Cans sampled",
      total: "Total cans sampled",
    });
    expect(sampleQtyLabels(JSON.stringify(layout)).perSku).toBe("Cans sampled");
    expect(sampleQtyLabels({ sampleQtyLabel: "Cans sampled" }).total).toBe("Total cans sampled");
  });

  it("is empty for templates without it", () => {
    expect(sampleQtyLabels({})).toEqual({ perSku: "", total: "" });
    expect(sampleQtyLabels(null)).toEqual({ perSku: "", total: "" });
    expect(sampleQtyLabels("not json")).toEqual({ perSku: "", total: "" });
  });
});
