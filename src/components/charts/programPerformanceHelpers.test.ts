import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  aggregateSkuSalesBreakdown,
  DEFAULT_VISIBLE_BREAKDOWN_ROWS,
  sliceBreakdownRowsWithToggle,
  UNATTRIBUTED_SOLD_ROW_KEY,
  UNATTRIBUTED_SOLD_ROW_LABEL,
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
        sublabel: "combined-total recaps",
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
    expect(note).toContain("611 of 616 units sold (99.2%)");
    expect(note).toContain("5 were logged per SKU");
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
    ).toContain("All 420 units sold came from multi-SKU demos");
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

  it("wires limit 200, unattributed reconciliation, Show all toggle, and sampled companion into ProgramPerformanceStage", () => {
    const stageSrc = readFileSync(
      resolve(__dirname, "ProgramPerformanceStage.tsx"),
      "utf8",
    );
    expect(stageSrc).toContain("limit: 200");
    expect(stageSrc).toContain("unattributedUnitsSold");
    expect(stageSrc).toContain("sliceBreakdownRowsWithToggle");
    expect(stageSrc).toContain("data-unattributed-sold-note");
    expect(stageSrc).toContain("data-sampled-skus-companion");
    expect(stageSrc).toContain("View Samples by Product");
    expect(stageSrc).toContain('to="/reports/sku-scorecard"');
    expect(stageSrc).not.toContain('to="/reports/skus"');
  });
});
