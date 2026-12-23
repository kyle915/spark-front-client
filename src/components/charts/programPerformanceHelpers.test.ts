import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  aggregateSkuSalesBreakdown,
  DEFAULT_VISIBLE_BREAKDOWN_ROWS,
  PURCHASE_INTENT_BASE_NOTE,
  sliceBreakdownRowsWithToggle,
  UNATTRIBUTED_SOLD_ROW_KEY,
  UNATTRIBUTED_SOLD_ROW_LABEL,
  unattributedConversionNoteCopy,
  unattributedSoldNoteCopy,
  type SkuSalesSourceItem,
} from "./programPerformanceHelpers";
import { computeRankedBarItems } from "./rankedBarListMath";

function makeSku(
  idx: number,
  overrides: Partial<SkuSalesSourceItem> = {},
): SkuSalesSourceItem {
  return {
    productId: `sku-${idx}`,
    productName: `Flavor ${String(idx).padStart(2, "0")}`,
    unitsSold: Math.max(0, 30 - idx),
    samplesCount: 100 + idx * 5,
    conversionPct: null,
    demosCount: 3,
    topRetailers: [
      {
        retailerName: `Retailer ${idx}`,
        unitsSold: Math.max(0, 30 - idx),
        samplesCount: 100 + idx * 5,
        demosCount: 3,
      },
    ],
    ...overrides,
  };
}

describe("aggregateSkuSalesBreakdown reconciliation & full-catalog support", () => {
  it("reconciles unattributed multi-SKU demo sales so a single attributed SKU never shows 100.0%", () => {
    const items: SkuSalesSourceItem[] = [
      makeSku(1, { productName: "Peach 10mg", unitsSold: 5, samplesCount: 40, demosCount: 1 }),
      makeSku(2, { productName: "Black Cherry 10mg", unitsSold: 0, samplesCount: 320, demosCount: 14 }),
      makeSku(3, { productName: "Mango Chill 10mg", unitsSold: 0, samplesCount: 280, demosCount: 12 }),
    ];

    const agg = aggregateSkuSalesBreakdown(items, {
      unattributedUnitsSold: 611,
      totalReportedSold: 616,
    });

    expect(agg.attributedSold).toBe(5);
    expect(agg.unattributedSold).toBe(611);
    expect(agg.productSoldTotal).toBe(616);
    expect(agg.mostlyUnattributed).toBe(true);
    expect(agg.byProductSold).toEqual([
      {
        key: "sku-sold-sku-1",
        label: "Peach 10mg",
        value: 5,
        secondary: 40,
      },
      {
        key: UNATTRIBUTED_SOLD_ROW_KEY,
        label: UNATTRIBUTED_SOLD_ROW_LABEL,
        value: 611,
        quiet: true,
      },
    ]);

    const ranked = computeRankedBarItems(agg.byProductSold, {
      total: agg.productSoldTotal,
      mode: "absolute",
    });
    expect(ranked[0]).toMatchObject({
      label: "Peach 10mg",
      shareText: "0.8%",
      isLeader: true,
    });
    expect(ranked[1]).toMatchObject({
      label: UNATTRIBUTED_SOLD_ROW_LABEL,
      shareText: "99.2%",
      isLeader: false,
      quiet: true,
    });

    expect(agg.byProductSampled.map((r) => [r.label, r.value])).toEqual([
      ["Black Cherry 10mg", 320],
      ["Mango Chill 10mg", 280],
      ["Peach 10mg", 40],
    ]);
    expect(agg.productSampledTotal).toBe(640);

    const note = unattributedSoldNoteCopy({
      attributedSold: agg.attributedSold,
      unattributedSold: agg.unattributedSold,
      productSoldTotal: agg.productSoldTotal,
    });
    expect(note).toBe("611 of 616 units sold were recorded as one total, not by product.");
  });

  it("keeps an honest reconciliation row even when zero units were logged per SKU", () => {
    const items: SkuSalesSourceItem[] = [
      makeSku(1, { productName: "Cherry Lime", unitsSold: 0, samplesCount: 150, demosCount: 5 }),
      makeSku(2, { productName: "Blood Orange", unitsSold: 0, samplesCount: 95, demosCount: 4 }),
    ];

    const agg = aggregateSkuSalesBreakdown(items, {
      unattributedUnitsSold: 420,
      totalReportedSold: 420,
    });

    expect(agg.attributedSold).toBe(0);
    expect(agg.unattributedSold).toBe(420);
    expect(agg.mostlyUnattributed).toBe(true);
    expect(agg.byProductSold).toHaveLength(1);
    expect(agg.byProductSold[0]).toMatchObject({
      key: UNATTRIBUTED_SOLD_ROW_KEY,
      value: 420,
      quiet: true,
    });
    expect(agg.byProductSampled).toHaveLength(2);
    expect(
      unattributedSoldNoteCopy({
        attributedSold: agg.attributedSold,
        unattributedSold: agg.unattributedSold,
        productSoldTotal: agg.productSoldTotal,
      }),
    ).toBe("All 420 units sold were recorded as one total, not by product.");
  });

  it("removes the silent 12-SKU cutoff and preserves accurate shares + reconciliation row across toggle", () => {
    const items = Array.from({ length: 20 }, (_, i) => makeSku(i + 1));
    const agg = aggregateSkuSalesBreakdown(items, {
      unattributedUnitsSold: 50,
    });

    // All 20 named SKUs + 1 quiet reconciliation row are preserved.
    expect(agg.byProductSold).toHaveLength(21);
    expect(agg.byProductSampled).toHaveLength(20);
    expect(agg.byRetailerSold).toHaveLength(20);
    expect(agg.byProductConversion).toHaveLength(20);
    expect(agg.byRetailerConversion).toHaveLength(20);

    const collapsed = sliceBreakdownRowsWithToggle(agg.byProductSold, false);
    expect(collapsed.totalNamedCount).toBe(20);
    expect(collapsed.hiddenCount).toBe(20 - DEFAULT_VISIBLE_BREAKDOWN_ROWS);
    // 12 named SKUs + trailing quiet reconciliation row (never hidden behind fold).
    expect(collapsed.visibleRows).toHaveLength(
      DEFAULT_VISIBLE_BREAKDOWN_ROWS + 1,
    );
    expect(collapsed.visibleRows.at(-1)?.key).toBe(UNATTRIBUTED_SOLD_ROW_KEY);

    const expanded = sliceBreakdownRowsWithToggle(agg.byProductSold, true);
    expect(expanded.hiddenCount).toBe(0);
    expect(expanded.visibleRows).toHaveLength(21);

    // Top SKU % share stays identical whether collapsed or expanded when passing full total.
    const topCollapsed = computeRankedBarItems(collapsed.visibleRows, {
      total: agg.productSoldTotal,
      mode: "absolute",
    })[0];
    const topExpanded = computeRankedBarItems(expanded.visibleRows, {
      total: agg.productSoldTotal,
      mode: "absolute",
    })[0];
    expect(topCollapsed.shareText).toBe(topExpanded.shareText);
  });

  it("wires limit 200, unattributed reconciliation, the missing-units notes and the sampled companion into the ranked lists", () => {
    const src = readFileSync(resolve(__dirname, "StageRankedLists.tsx"), "utf8");
    expect(src).toContain("limit: 200");
    expect(src).toContain("unattributedUnitsSold");
    expect(src).toContain("data-unattributed-sold-note");
    expect(src).toContain("data-unattributed-conversion-note");
    expect(src).toContain("data-sampled-skus-companion");
    expect(src).toContain("View samples by product");
    expect(src).toContain('to="/reports/sku-scorecard"');
    expect(src).not.toContain('to="/reports/skus"');
  });

  it("pulls all active SKUs into conversionPct even on multi-SKU combined-total demos and guards >100% shelf-can fallbacks", () => {
    const items: SkuSalesSourceItem[] = [
      makeSku(1, {
        productName: "Peach",
        unitsSold: 5,
        samplesCount: 147,
        demosCount: 16,
        conversionPct: 38.3,
      }),
      makeSku(2, {
        productName: "Black Cherry",
        unitsSold: 0,
        samplesCount: 320,
        demosCount: 14,
        conversionPct: 41.2,
      }),
      makeSku(3, {
        productName: "Mango Chill",
        unitsSold: 0,
        samplesCount: 280,
        demosCount: 12,
        conversionPct: 39.6,
      }),
      // Choice-only SKU with valid backend conversionPct even if samplesCount is 0.
      makeSku(4, {
        productName: "Severed Lime",
        unitsSold: 0,
        samplesCount: 0,
        demosCount: 3,
        conversionPct: 35.0,
      }),
      // Shelf-can outlier: backend returned conversionPct: null because sold > samplesCount.
      makeSku(5, {
        productName: "Over-100 Shelf Can",
        unitsSold: 5,
        samplesCount: 2,
        demosCount: 1,
        conversionPct: null,
      }),
    ];

    const agg = aggregateSkuSalesBreakdown(items, {
      unattributedUnitsSold: 669,
      totalReportedSold: 674,
      retailers: [
        {
          retailerName: "Kroger",
          demosCount: 18,
          samplesCount: 620,
          unitsSold: 248,
          conversionPct: 40.0,
        },
        {
          retailerName: "Total Wine & More",
          demosCount: 15,
          samplesCount: 540,
          unitsSold: 216,
          conversionPct: 40.0,
        },
        {
          retailerName: "Sprouts",
          demosCount: 15,
          samplesCount: 555,
          unitsSold: 210,
          conversionPct: 37.8,
        },
      ],
    });

    // All 4 valid SKUs appear in Conversion % (ranked highest first); shelf-can >100% is blocked.
    expect(agg.byProductConversion.map((r) => [r.label, r.value])).toEqual([
      ["Black Cherry", 41.2],
      ["Mango Chill", 39.6],
      ["Peach", 38.3],
      ["Severed Lime", 35.0],
    ]);
    expect(agg.byProductConversion[0]?.sublabel).toBe("14 demos");
    expect(agg.byProductConversion[2]?.sublabel).toBeUndefined();

    // Window-level retailers power both Top Retailers Sold and Top Retailers Conversion %.
    expect(agg.byRetailerSold.map((r) => [r.label, r.value])).toEqual([
      ["Kroger", 248],
      ["Total Wine & More", 216],
      ["Sprouts", 210],
    ]);
    expect(agg.byRetailerConversion.map((r) => [r.label, r.value])).toEqual([
      ["Kroger", 40.0],
      ["Total Wine & More", 40.0],
      ["Sprouts", 37.8],
    ]);

    const convNote = unattributedConversionNoteCopy({
      attributedSold: agg.attributedSold,
      unattributedSold: agg.unattributedSold,
      productSoldTotal: agg.productSoldTotal,
    });
    expect(convNote).toContain("669 of 679 units sold were recorded as one total");
    expect(convNote).toContain("based on its samples");

    const allCombinedNote = unattributedConversionNoteCopy({
      attributedSold: 0,
      unattributedSold: 420,
      productSoldTotal: 420,
    });
    expect(allCombinedNote).toContain("All 420 units sold were recorded as one total");
  });
});

describe("purchase intent note", () => {
  it("describes the base the server uses: approved recaps only, for everyone", () => {
    expect(PURCHASE_INTENT_BASE_NOTE).toBe(
      "The percent is of people sampled on approved recaps where a purchase intent answer was recorded.",
    );
  });
});
