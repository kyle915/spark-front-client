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

import { FunnelAndSkuQuadrantPanel } from "@/components/pages/reports/ProgramInsightsPanels";
import {
  SkuComparisonMatrix,
  SkuScorecardTable,
} from "@/components/pages/reports/SkuScorecardPage";
import {
  buildSkuScorecardCsv,
  computeDeckWinners,
  formatSkuLineReviewBrief,
  type SkuScorecardItemLike,
} from "@/components/pages/reports/skuScorecardHelpers";
import { computeSkuTableFooter } from "@/components/pages/reports/tableMagnitudeMath";
import { buildInstantBuyerQaItems } from "@/public/pitch/PublicPitch";
import { buildPitchExecutiveBrief, buildPitchStoreCsv } from "@/public/pitch/pitchCsvExport";
import { allSoldBySku, pitchSkus, type PitchPayload } from "@/public/pitch/pitchDeckTypes";
import { SOLD_NOT_BY_PRODUCT_TIP, soldNotByProduct, soldPartlyByProduct } from "./resultLabels";

/** Its demos gave one sales total for several products: a rate, but no count. */
const shared = { samplesCount: 109, unitsSold: 0, conversionPct: 19.3 };
const own = { samplesCount: 177, unitsSold: 46, conversionPct: 26 };
const none = { samplesCount: 40, unitsSold: 0, conversionPct: null };
/**
 * What the server gives two products that each sold 5 of 50 at one demo and
 * shared a total of 60 of 100 at another.
 */
const partly = { samplesCount: 100, unitsSold: 5, conversionPct: 35, conversionSampledBase: 100 };

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/[\s\u00a0]+/g, " ");

const scorecardItem = (
  productName: string,
  figures: { samplesCount: number; unitsSold: number; conversionPct: number | null },
): SkuScorecardItemLike & { conversionSampledBase: number } => ({
  productId: productName,
  productName,
  category: "Tea",
  demosCount: 4,
  unitsPerDemo: figures.unitsSold / 4,
  themesSource: "keywords",
  conversionSampledBase: 212,
  priorDemosCount: 4,
  priorUnitsSold: 30,
  weeklyTrend: [
    { weekStart: "2026-11-02", demos: 2, samples: 50, unitsSold: 0 },
    { weekStart: "2026-11-09", demos: 2, samples: 59, unitsSold: 0 },
  ],
  topRetailers: [
    { retailerName: "Pantry Row", demosCount: 4, samplesCount: 109, unitsSold: 0, unitsPerDemo: 0 },
  ],
  feedbackThemes: [],
  sampleQuotes: [],
  ...figures,
});

const meta = {
  brandName: "Meadow Test",
  rangeLabel: "Last 90 days",
  startDate: "2026-09-10",
  endDate: "2026-12-10",
};

describe("sales recorded for several products together", () => {
  it("knows the count is missing only when there is a rate without units", () => {
    expect(soldNotByProduct(shared)).toBe(true);
    expect(soldNotByProduct(own)).toBe(false);
    expect(soldNotByProduct(none)).toBe(false);
  });

  it("knows when a product's own units do not make its rate, past rounding", () => {
    expect(soldPartlyByProduct(partly)).toBe(true);
    expect(soldPartlyByProduct({ unitsSold: 46, conversionPct: 26, conversionSampledBase: 177 })).toBe(false);
    expect(soldPartlyByProduct({ unitsSold: 1, conversionPct: 33.3, conversionSampledBase: 3 })).toBe(false);
    expect(soldPartlyByProduct({ unitsSold: 3333, conversionPct: 33.3, conversionSampledBase: 10000 })).toBe(false);
    expect(soldPartlyByProduct({ ...shared, conversionSampledBase: 212 })).toBe(false);
    expect(soldPartlyByProduct(own)).toBe(false);
  });

  const panel = (skus: Array<typeof shared | typeof none>, unitsSold = 46) =>
    text(
      renderToStaticMarkup(
        <MemoryRouter>
          <FunnelAndSkuQuadrantPanel
            periodLabel="Last 30 days"
            funnel={{
              visitsCount: 14,
              consumersSampled: 853,
              samplesPoured: 853,
              unitsSold,
              conversionBase: 853,
              conversionPct: 21.2,
              brandSpend: 2231.13,
              costPerTrial: 2.62,
              costPerUnit: 12.33,
              firstTimeConsumers: 0,
              firstTimeBase: 0,
              ntbSharePct: null,
              costPerNtbTrier: null,
              topNtbRetailers: [],
            }}
            skuQuadrant={{
              medianSamples: 109,
              medianConversionPct: 22.6,
              items: skus.map((figures, i) => ({
                productId: String(i),
                productName: `Product ${i}`,
                category: "Tea",
                demosCount: 4,
                firstTimePct: null,
                quadrant: "traffic_driver",
                ...figures,
              })),
            }}
          />
        </MemoryRouter>,
      ),
    );

  it("leaves the sold count off the dashboard card and says whose rate it is", () => {
    const html = panel([shared, own]);
    expect(html).toContain("109 samples · 19.3% conversion from shared sales totals");
    expect(html).toContain("177 samples · 46 sold · 26.0% conversion");
    expect(html).not.toContain(" 0 sold");
    expect(html).toContain("conversion takes a share of it");
  });

  it("says when no sales were recorded, and explains nothing that is not there", () => {
    const html = panel([none, own]);
    expect(html).toContain("40 samples · no sales recorded for this product");
    expect(html).not.toContain("conversion takes a share of it");
  });

  it("explains a rate that also counts units given for several products", () => {
    const html = panel([partly, partly], 70);
    expect(html).toContain("100 samples · 5 sold · 35.0% conversion");
    expect(html).toContain("conversion takes a share of it, based on the product’s samples");
  });

  it("prints program spend with a thousands comma", () => {
    expect(panel([own])).toContain("$2,231.13");
  });

  it("puts a dash, not 0, in the scorecard's sold figures", () => {
    const items = [scorecardItem("Peach Basil", shared)];
    const winners = computeDeckWinners(items);
    const table = renderToStaticMarkup(
      <MemoryRouter>
        <SkuScorecardTable
          items={items}
          totalCount={1}
          activeComparisonIds={[]}
          winners={winners}
          sortKey="unitsSold"
          sortDir="desc"
          onSort={vi.fn()}
          onToggleSku={vi.fn()}
          showRateColors
          onToggleRateColors={vi.fn()}
          skuSearch=""
          onSkuSearchChange={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(table).toContain(SOLD_NOT_BY_PRODUCT_TIP);
    expect(text(table)).toContain("of 212 counted for conversion");
    expect(text(table)).toContain("No units sold recorded by SKU");
    expect(text(table)).not.toMatch(/\b0 sold|wtd 0/);
    expect(table).not.toContain("Weekly units trend");

    const matrix = text(
      renderToStaticMarkup(
        <MemoryRouter>
          <SkuComparisonMatrix items={items} winners={winners} showRateColors />
        </MemoryRouter>,
      ),
    );
    expect(matrix).toContain("Pantry Row 4d");
    expect(matrix).not.toContain("0u");
  });

  it("gives no overall rate that leaves those sales out", () => {
    const footer = computeSkuTableFooter([
      scorecardItem("Peach Basil", shared),
      scorecardItem("Lime", own),
    ]);
    expect(footer.totalUnitsSold).toBe(46);
    expect(footer.weightedConversionPct).toBeNull();
    expect(footer.weightedUnitsPerDemo).toBeNull();
  });

  it("says so in the scorecard file and the line-review text", () => {
    const items = [scorecardItem("Peach Basil", shared)];
    expect(
      buildSkuScorecardCsv(
        { totalSkus: 1, totalDemos: 4, totalSamples: 109, totalUnitsSold: 0 },
        items,
        meta,
      ),
    ).toContain("Peach Basil,Tea,4,109,Not recorded by product,,19.3%,Pantry Row (4d)");
    const brief = formatSkuLineReviewBrief(items, meta);
    expect(brief).toContain("Selected SKUs (1): 4 demos (109 samples).");
    expect(brief).toContain(
      "Peach Basil (Tea): 19.3% conv from shared sales totals · 4 demos, units sold not recorded by product",
    );
    expect(brief).not.toMatch(/\b0(\.0)? u/);
    expect(
      formatSkuLineReviewBrief([...items, scorecardItem("Lime", own)], meta),
    ).toContain("Selected SKUs (2): 46 units recorded by SKU across 8 demos (286 samples).");
  });

  it("treats a product with some units of its own the same way", () => {
    const row = (name: string) => ({
      ...scorecardItem(name, partly),
      conversionSampledBase: 100,
      demosCount: 12,
      priorDemosCount: 12,
      priorUnitsSold: 40,
      priorConversionPct: 36,
      topRetailers: [
        { retailerName: "Store Two", demosCount: 3, samplesCount: 50, unitsSold: 0, unitsPerDemo: 0, conversionPct: 60 },
        { retailerName: "Store One", demosCount: 3, samplesCount: 50, unitsSold: 5, unitsPerDemo: 1.7, conversionPct: 10 },
      ],
    });
    const items = [row("Lime"), row("Mint")];
    const winners = computeDeckWinners(items);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SkuScorecardTable
          items={items}
          totalCount={2}
          activeComparisonIds={[]}
          winners={winners}
          sortKey="unitsSold"
          sortDir="desc"
          onSort={vi.fn()}
          onToggleSku={vi.fn()}
          showRateColors
          onToggleRateColors={vi.fn()}
          skuSearch=""
          onSkuSearchChange={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(text(html)).toContain("Lime · 35.0% of 100 counted for conversion");
    expect(text(html)).not.toMatch(/5 sold of 100|wtd/);
    // 40 before and 5 of its own now is not a drop: the rest is in the totals.
    expect(text(html)).not.toMatch(/-88%|units\)/);

    const matrix = text(
      renderToStaticMarkup(
        <MemoryRouter>
          <SkuComparisonMatrix items={items} winners={winners} showRateColors />
        </MemoryRouter>,
      ),
    );
    expect(matrix).toContain("Store Two 3d");
    expect(matrix).toContain("Store One 5u · 1.7/d");
    expect(
      buildSkuScorecardCsv(
        { totalSkus: 2, totalDemos: 24, totalSamples: 200, totalUnitsSold: 10 },
        items,
        meta,
      ),
    ).toContain("Store Two (3d); Store One (5u / 3d)");
    expect(formatSkuLineReviewBrief(items, meta)).toContain("Top banner: Store Two (3 demos)");
  });

  it("never calls people engaged at a dry demo sampled", () => {
    // Nobody tasted: the rate divides by 100 people engaged, and samples are 0.
    const items = [
      { ...scorecardItem("Lime", { samplesCount: 0, unitsSold: 20, conversionPct: 20 }), conversionSampledBase: 100 },
    ];
    const winners = computeDeckWinners(items);
    const html = text(
      renderToStaticMarkup(
        <MemoryRouter>
          <SkuComparisonMatrix items={items} winners={winners} showRateColors />
          <SkuScorecardTable
            items={items}
            totalCount={1}
            activeComparisonIds={[]}
            winners={winners}
            sortKey="unitsSold"
            sortDir="desc"
            onSort={vi.fn()}
            onToggleSku={vi.fn()}
            showRateColors
            onToggleRateColors={vi.fn()}
            skuSearch=""
            onSkuSearchChange={vi.fn()}
          />
        </MemoryRouter>,
      ),
    );
    expect(html).not.toContain("of 100 sampled");
    expect(html.match(/20\.0% of 100 counted/g)).toHaveLength(2);
  });

  it("names no leader on units while one count is not known", () => {
    const known = [scorecardItem("Lime", own), scorecardItem("Mint", { ...own, unitsSold: 20 })];
    expect(computeDeckWinners(known).unitsSoldMaxId).toBe("Lime");
    const winners = computeDeckWinners([...known, scorecardItem("Peach Basil", shared)]);
    expect(winners.unitsSoldMaxId).toBeNull();
    expect(winners.unitsPerDemoMaxId).toBeNull();
  });

  it("carries the same into the buyer deck", () => {
    const deck = {
      title: "Line review",
      brand: { name: "Meadow Test" },
      winningSkus: [
        {
          skuName: "Peach Basil",
          category: "Tea",
          demosCount: 4,
          unitsPerDemo: 0,
          sharePct: 73.2,
          conversionBase: 212,
          ...shared,
        },
      ],
    } as PitchPayload;
    expect(buildInstantBuyerQaItems(deck)[0].answer).toBe(
      "Peach Basil led the scorecard with 19.3% sample-to-purchase conversion, 4 demos.",
    );
    expect(buildPitchStoreCsv(deck)).toContain(
      "Peach Basil,Tea,4,109,Not recorded by product,,19.3,,212",
    );
    expect(buildPitchExecutiveBrief(deck)).toContain(
      "- Peach Basil: 19.3% conversion of 212 counted for conversion",
    );
  });

  it("gives no share of sales in the deck while some units are in no SKU's count", () => {
    const sku = (skuName: string, figures: object) => ({
      skuName,
      category: "Tea",
      demosCount: 4,
      unitsPerDemo: 1,
      sharePct: 100,
      conversionBase: 100,
      samplesCount: 100,
      unitsSold: 40,
      conversionPct: 40,
      ...figures,
    });
    const shares = (...winningSkus: Array<ReturnType<typeof sku>>) => {
      const skus = pitchSkus({ winningSkus } as PitchPayload);
      return { shares: skus.map((s) => s.sharePct), complete: allSoldBySku(skus) };
    };
    expect(shares(sku("Lime", {}))).toEqual({ shares: [100], complete: true });
    expect(shares(sku("Lime", {}), sku("Mint", shared))).toEqual({
      shares: [null, null],
      complete: false,
    });
    expect(shares(sku("Lime", partly))).toEqual({ shares: [null], complete: false });
  });
});
