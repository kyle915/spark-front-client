import { createElement } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    isClient: true,
    isAdmin: false,
    role: "client",
    canToggleRole: false,
    setRole: vi.fn(),
  }),
}));

import SparkHubTabs from "@/shared/SparkHubTabs";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { activeMobileDockKey } from "@/layout/mobileDockItems";
import {
  buildScorecardRange,
  buildSkuScorecardCsv,
  computeDeckWinners,
  csvCellSafe,
  filterSkuScorecardItems,
  pickDefaultComparisonIds,
  sortSkuScorecardItems,
  toggleComparisonSku,
  type SkuScorecardItemLike,
} from "./skuScorecardHelpers";

const readSrc = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

const SAMPLE_ITEMS: SkuScorecardItemLike[] = [
  {
    productId: "sku-1",
    productName: "Tropical Punch 12oz",
    category: "Functional",
    imageUrl: null,
    demosCount: 14,
    samplesCount: 1120,
    unitsSold: 310,
    unitsPerDemo: 22.1,
    conversionPct: 27.7,
    firstTimePct: 71.5,
    themesSource: "ai",
    topRetailers: [
      {
        retailerName: "Whole Foods",
        demosCount: 8,
        samplesCount: 640,
        unitsSold: 190,
        unitsPerDemo: 23.8,
      },
    ],
    feedbackThemes: [
      {
        category: "taste",
        label: "Balanced tropical sweetness",
        sentiment: "positive",
        mentionCount: 18,
        quote: "Great fruit balance.",
      },
    ],
    sampleQuotes: [
      {
        text: "Loved how crisp it tastes.",
        retailerName: "Whole Foods",
        state: "FL",
        eventDate: "2026-11-12",
      },
    ],
  },
  {
    productId: "sku-2",
    productName: "Classic Lime 12oz",
    category: "Functional",
    imageUrl: null,
    demosCount: 12,
    samplesCount: 900,
    unitsSold: 220,
    unitsPerDemo: 18.3,
    conversionPct: 24.4,
    firstTimePct: 74.0,
    themesSource: "keyword",
    topRetailers: [],
    feedbackThemes: [],
    sampleQuotes: [],
  },
  {
    productId: "sku-3",
    productName: "Ginger Yuzu 12oz",
    category: "Functional",
    imageUrl: null,
    demosCount: 6,
    samplesCount: 400,
    unitsSold: 95,
    unitsPerDemo: null,
    conversionPct: null,
    firstTimePct: null,
    themesSource: "none",
    topRetailers: [],
    feedbackThemes: [],
    sampleQuotes: [],
  },
];

describe("R12 SKU Scorecard helpers", () => {
  it("builds preset and custom date ranges with invalid fallback to 90d", () => {
    const now = new Date(2026, 10, 29); // Nov 29, 2026
    expect(buildScorecardRange("30", "", "", now)).toEqual({
      startDate: "2026-10-31",
      endDate: "2026-11-29",
      label: "Last 30 days",
    });
    expect(buildScorecardRange("ytd", "", "", now)).toEqual({
      startDate: "2026-01-01",
      endDate: "2026-11-29",
      label: "Year to date",
    });
    expect(
      buildScorecardRange("custom", "2026-09-01", "2026-09-30", now),
    ).toEqual({
      startDate: "2026-09-01",
      endDate: "2026-09-30",
      label: "2026-09-01 to 2026-09-30",
    });
    expect(buildScorecardRange("custom", "bad", "2026-09-30", now).label).toBe(
      "Last 90 days",
    );
  });

  it("selects default comparison SKUs and enforces 2-4 bounds", () => {
    expect(pickDefaultComparisonIds(SAMPLE_ITEMS, 3)).toEqual([
      "sku-1",
      "sku-2",
      "sku-3",
    ]);
    expect(pickDefaultComparisonIds(SAMPLE_ITEMS.slice(0, 1), 3)).toEqual([
      "sku-1",
    ]);
    expect(pickDefaultComparisonIds([], 3)).toEqual([]);

    // Removing down to 2 is allowed, below 2 is refused
    expect(toggleComparisonSku(["sku-1", "sku-2", "sku-3"], "sku-3")).toEqual([
      "sku-1",
      "sku-2",
    ]);
    expect(toggleComparisonSku(["sku-1", "sku-2"], "sku-2")).toEqual([
      "sku-1",
      "sku-2",
    ]);

    // Adding beyond 4 drops oldest
    expect(
      toggleComparisonSku(["sku-1", "sku-2", "sku-3", "sku-4"], "sku-5"),
    ).toEqual(["sku-2", "sku-3", "sku-4", "sku-5"]);
  });

  it("computes unique deck winners and leaves ties null", () => {
    const winners = computeDeckWinners(SAMPLE_ITEMS.slice(0, 2));
    expect(winners).toEqual({
      unitsPerDemoMaxId: "sku-1",
      conversionMaxId: "sku-1",
      firstTimeMaxId: "sku-2",
      unitsSoldMaxId: "sku-1",
    });

    const tied = computeDeckWinners([
      SAMPLE_ITEMS[0],
      { ...SAMPLE_ITEMS[1], unitsPerDemo: 22.1 },
    ]);
    expect(tied.unitsPerDemoMaxId).toBeNull();
  });

  it("sorts SKU rows with nulls always last", () => {
    const byConvAsc = sortSkuScorecardItems(
      SAMPLE_ITEMS,
      "conversionPct",
      "asc",
    );
    expect(byConvAsc.map((i) => i.productId)).toEqual([
      "sku-2",
      "sku-1",
      "sku-3",
    ]);

    const byConvDesc = sortSkuScorecardItems(
      SAMPLE_ITEMS,
      "conversionPct",
      "desc",
    );
    expect(byConvDesc.map((i) => i.productId)).toEqual([
      "sku-1",
      "sku-2",
      "sku-3",
    ]);

    const byNameAsc = sortSkuScorecardItems(SAMPLE_ITEMS, "productName", "asc");
    expect(byNameAsc.map((i) => i.productId)).toEqual([
      "sku-2",
      "sku-3",
      "sku-1",
    ]);
  });

  it("builds formula-safe RFC-4180 CSV exports", () => {
    expect(csvCellSafe('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(csvCellSafe("Whole Foods, TX")).toBe('"Whole Foods, TX"');

    const csv = buildSkuScorecardCsv(
      {
        totalSkus: 2,
        totalDemos: 26,
        totalSamples: 2020,
        totalUnitsSold: 530,
      },
      SAMPLE_ITEMS.slice(0, 2),
      {
        brandName: "Spark Demo",
        rangeLabel: "Last 90 days",
        startDate: "2026-08-31",
        endDate: "2026-11-29",
        territoryLabel: "FL, GA",
      },
    );
    expect(csv).toContain("Flavor & SKU Scorecard,Spark Demo");
    expect(csv).toContain("Territory,\"FL, GA\"");
    expect(csv).toContain("Tropical Punch 12oz");
    expect(csv).toContain("22.1,27.7%,71.5%");
  });

  it("leaves the new consumer column out of the file when no product has a share", () => {
    const file = (items: SkuScorecardItemLike[]) =>
      buildSkuScorecardCsv(
        { totalSkus: 2, totalDemos: 26, totalSamples: 2020, totalUnitsSold: 530 },
        items,
        { brandName: "Spark Demo", rangeLabel: "Last 90 days", startDate: "2026-08-31", endDate: "2026-11-29" },
      );
    expect(file(SAMPLE_ITEMS)).toContain("Conversion %,First-Time Buyer %,Top Retailers");
    const without = file(SAMPLE_ITEMS.map((i) => ({ ...i, firstTimePct: null })));
    expect(without).toContain("Conversion %,Top Retailers");
    expect(without).not.toContain("First-Time");
  });
});

describe("R12 SparkHubTabs longest-match fix & route wiring", () => {
  it("highlights SKU Scorecard (not Program) on /reports/sku-scorecard", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/reports/sku-scorecard"] },
        createElement(SparkHubTabs, {
          tabs: REPORTS_HUB_TABS,
          ariaLabel: "Analytics views",
        }),
      ),
    );

    expect(html).toContain(
      'aria-current="page" class="pill-btn whitespace-nowrap no-underline on" href="/reports/sku-scorecard"',
    );
    expect(html).toContain(
      'class="spark-hub-tab whitespace-nowrap no-underline " href="/reports"',
    );
    expect(activeMobileDockKey("/reports/sku-scorecard")).toBe("reports");
  });

  it("still highlights Program when visiting /reports exactly", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/reports"] },
        createElement(SparkHubTabs, {
          tabs: REPORTS_HUB_TABS,
          ariaLabel: "Analytics views",
        }),
      ),
    );

    expect(html).toContain(
      'aria-current="page" class="pill-btn whitespace-nowrap no-underline on" href="/reports"',
    );
    expect(html).toContain(
      'class="spark-hub-tab whitespace-nowrap no-underline " href="/reports/sku-scorecard"',
    );
  });

  it("wires /reports/sku-scorecard cleanly and avoids hardcoded hexes", () => {
    expect(readSrc("../../../routes/AppRoutes.tsx")).toContain(
      'path: "/reports/sku-scorecard"',
    );
    expect(readSrc("../../../layout/routeTitles.ts")).toContain(
      '"/reports/sku-scorecard"',
    );
    expect(readSrc("../../../routes/routeChunkPrefetch.ts")).toContain(
      '"/reports/sku-scorecard"',
    );
    expect(readSrc("../../../layout/CommandPalette.tsx")).toContain(
      '"/reports/sku-scorecard"',
    );
    expect(readSrc("../../../layout/commandPaletteActions.ts")).toContain(
      '"/reports/sku-scorecard"',
    );
    expect(readSrc("../../ai/routeAskSparkPrompts.ts")).toContain(
      '"/reports/sku-scorecard"',
    );

    for (const rel of ["./skuScorecardHelpers.ts", "./SkuScorecardPage.tsx"]) {
      const code = readSrc(rel);
      expect(code, rel).not.toContain("#c5f546");
      expect(code, rel).not.toContain("#fde047");
      expect(code, rel).not.toContain("#7dd3fc");
    }

    const pageCode = readSrc("./SkuScorecardPage.tsx");
    expect(pageCode).toContain("max-w-[1600px]");
    expect(pageCode).toContain("Top Theme");
    expect(pageCode).toContain("SKU-Attributed Sold");
    expect(pageCode).toContain('aria-label="Filter SKUs"');

    expect(filterSkuScorecardItems(SAMPLE_ITEMS, "tropical whole")).toHaveLength(1);
    expect(filterSkuScorecardItems(SAMPLE_ITEMS, "nonexistent-xyz")).toEqual([]);
  });
});
