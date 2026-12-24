import { describe, expect, it } from "vitest";
import { defaultSkuSort, nextSkuSort, skuTableTotals, skuTotalNote, sortSkuRows, type SkuTableRow } from "./skuTableRows";

const row = (
  productName: string,
  samplesCount: number,
  unitsSold: number,
  conversionPct: number | null,
): SkuTableRow => ({
  productId: productName,
  productName,
  samplesCount,
  unitsSold,
  conversionPct,
  quadrant: "slow_mover",
});

/** A rate but no count: its recaps gave one sales total for several products. */
const shared = row("Shared", 300, 0, 19.3);
const strong = row("Strong", 100, 46, 46);
const weak = row("Weak", 200, 5, 2.5);
const none = row("None", 40, 0, null);
const names = (rows: ReadonlyArray<SkuTableRow>) => rows.map((r) => r.productName);

describe("the product table", () => {
  it("ranks by units sold when each product has its own count", () => {
    expect(defaultSkuSort([weak, strong, none])).toEqual({ key: "sold", direction: "desc" });
  });

  it("ranks by samples when a product only has a shared total, or nothing sold", () => {
    expect(defaultSkuSort([shared, strong]).key).toBe("samples");
    expect(defaultSkuSort([none]).key).toBe("samples");
  });

  it("puts a product with no figure last in either direction", () => {
    const rows = [shared, weak, strong];
    expect(names(sortSkuRows(rows, { key: "sold", direction: "desc" }))).toEqual(["Strong", "Weak", "Shared"]);
    expect(names(sortSkuRows(rows, { key: "sold", direction: "asc" }))).toEqual(["Weak", "Strong", "Shared"]);
  });

  it("turns a column round on a second press, and starts names at A", () => {
    const first = nextSkuSort({ key: "sold", direction: "desc" }, "samples");
    expect(first).toEqual({ key: "samples", direction: "desc" });
    expect(nextSkuSort(first, "samples").direction).toBe("asc");
    expect(nextSkuSort(first, "name")).toEqual({ key: "name", direction: "asc" });
  });

  it("adds up samples and the units recorded by product, and leaves the rows alone", () => {
    const rows = [weak, shared, strong];
    expect(skuTableTotals(rows)).toEqual({ samples: 600, sold: 51 });
    sortSkuRows(rows, { key: "samples", direction: "desc" });
    expect(names(rows)).toEqual(["Weak", "Shared", "Strong"]);
  });

  it("says which units the total leaves out", () => {
    const rows: SkuTableRow[] = [
      { productId: "a", productName: "A", samplesCount: 40, unitsSold: 52, conversionPct: 20, quadrant: "slow_mover" },
      { productId: "b", productName: "B", samplesCount: 30, unitsSold: 0, conversionPct: 18, quadrant: "slow_mover" },
    ];
    expect(skuTotalNote(rows, skuTableTotals(rows))).toBe(
      "Units sold for 1 product are not in this total, because their recaps gave one sales figure for several products.",
    );
  });

  it("says why the total is not the figure above it, and nothing when the two agree", () => {
    const rows: SkuTableRow[] = [
      { productId: "a", productName: "A", samplesCount: 40, unitsSold: 52, conversionPct: 20, quadrant: "slow_mover" },
    ];
    const totals = skuTableTotals(rows);
    expect(skuTotalNote(rows, totals, { samples: 40, sold: 52 })).toBeNull();
    expect(skuTotalNote(rows, totals, { samples: 40, sold: 936 })).toBe(
      "The total adds up what recaps recorded for each product listed here. The 936 units above are counted separately, so the two can differ.",
    );
    expect(skuTotalNote(rows, totals, { samples: 3410, sold: 936 })).toContain(
      "The 3,410 samples and 936 units above",
    );
  });
});
