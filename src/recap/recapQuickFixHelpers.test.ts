import { describe, expect, it } from "vitest";
import {
  detectUnlistedRecapSelections,
  extractQuickEditableCountFields,
} from "./recapQuickFixHelpers";

describe("recapQuickFixHelpers", () => {
  it("detects and strips Cayman Jack unlisted choices and out-of-template sample rows", () => {
    const result = detectUnlistedRecapSelections({
      customRecapTemplate: {
        layout: { productsSampledProductTypes: ["The Finnish Long Drink"] },
      },
      customField: [
        {
          id: "f-products",
          name: "Products Sampled",
          value: JSON.stringify([
            "Cayman Jack — Grilled Pineapple Margarita",
            "Cayman Jack — Mango Margarita",
            "The Finnish Long Drink — Traditional Citrus",
            "The Finnish Long Drink — Pineapple",
          ]),
          options: [
            "The Finnish Long Drink — Cranberry",
            "The Finnish Long Drink — Pineapple",
            "The Finnish Long Drink — Traditional Citrus",
          ],
          customFieldType: { name: "multiselect" },
        },
        {
          id: "f-sampled",
          name: "Total number of consumers sampled",
          value: "42",
          options: [],
          customFieldType: { name: "number" },
        },
      ],
      customRecapProductSample: [
        { id: "s1", quantity: 10, product: { id: "p-cj", name: "Mango Margarita" } },
        { id: "s2", quantity: 25, product: { id: "p-ld", name: "Pineapple" } },
      ],
    });

    expect(result.unlistedLabels).toEqual([
      "Cayman Jack — Grilled Pineapple Margarita",
      "Cayman Jack — Mango Margarita",
    ]);
    expect(result.cleanedFieldEdits["f-products"]).toBe(
      JSON.stringify([
        "The Finnish Long Drink — Traditional Citrus",
        "The Finnish Long Drink — Pineapple",
      ]),
    );
    expect(result.cleanedSampleQuantities).toEqual([
      { productId: "p-ld", quantity: 25 },
    ]);
  });

  it("returns empty unlisted list when all selections match template options", () => {
    const result = detectUnlistedRecapSelections({
      customRecapTemplate: { layout: {} },
      customField: [
        {
          id: "f-products",
          name: "Products Sampled",
          value: JSON.stringify(["Mango", "Lime"]),
          options: ["Mango", "Lime", "Peach"],
          customFieldType: { name: "multiselect" },
        },
      ],
      customRecapProductSample: [],
    });

    expect(result.unlistedLabels).toEqual([]);
    expect(result.cleanedFieldEdits).toEqual({});
    expect(result.cleanedSampleQuantities).toBeNull();
  });

  it("extracts numeric KPI count fields and skips spend, mileage, and photo fields", () => {
    const picked = extractQuickEditableCountFields([
      {
        id: "1",
        name: "Total number of consumers sampled",
        value: "40",
        customFieldType: { name: "FormInputInteger" },
      },
      {
        id: "2",
        name: "Single cans sold",
        value: "55",
        customFieldType: { name: "number" },
      },
      {
        id: "3",
        name: "Product spend",
        value: "48.20",
        customFieldType: { name: "number" },
      },
      {
        id: "4",
        name: "Mileage",
        value: "14",
        customFieldType: { name: "number" },
      },
      {
        id: "5",
        name: "Consumer feedback",
        value: "Loved the citrus",
        customFieldType: { name: "longtext" },
      },
    ]);

    expect(picked.map((f) => f.id)).toEqual(["1", "2"]);
  });
});
