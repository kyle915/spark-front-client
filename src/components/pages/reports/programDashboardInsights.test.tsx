import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

const login = vi.hoisted(() => ({ viewOnly: false }));
vi.mock("@/hooks/useViewOnly", async (original) => ({
  ...(await original<typeof import("@/hooks/useViewOnly")>()),
  useViewOnly: () => login.viewOnly,
}));

import { toRetailerRenames } from "@/shared/chainNames";
import {
  buildReportsUrlParams,
  sectionForLens,
  parseReportsUrlParams,
} from "./reportsUrlState";
import {
  FunnelAndSkuQuadrantPanel,
  MsrpDispersionPanel,
  PosHaloLiftPanel,
  PriceElasticityPanel,
  ShelfBeforeAfterPanel,
  ShelfPlacementAndPromoLiftPanel,
  StoreActionMatrixPanel,
  VisionTelemetryPanel,
} from "./ProgramInsightsPanels";
import {
  alignWeeklyOverlayValues,
  formatDeckOpenStatus,
} from "./programReportHelpers";
import {
  filterFieldSignalLeads,
  formatBrokerReorderLeadNote,
} from "@/components/pages/client-dashboard/fieldReorderLeadsHelpers";
import {
  buildCardFilename,
  cardDimensionsFor,
  renderBrandedCardCanvas,
} from "@/shared/copyBrandedCard";

describe("reportsUrlState", () => {
  it("parses and round-trips Program Report URL filters cleanly", () => {
    const parsed = parseReportsUrlParams(
      "?range=30&compare=1&photos=all&lens=stores&chain=H-E-B&state=tx&export=csv",
    );
    expect(parsed).toEqual({
      range: "30",
      comparePrior: true,
      photos: "all",
      lens: "stores",
      chain: "H-E-B",
      state: "TX",
      exportCsv: true,
    });

    const rebuilt = buildReportsUrlParams({
      range: "30",
      from: "",
      to: "",
      comparePrior: true,
      photos: "all",
      chain: "H-E-B",
      stateCode: "tx",
    });
    expect(rebuilt.get("range")).toBe("30");
    expect(rebuilt.get("compare")).toBe("1");
    expect(rebuilt.get("photos")).toBe("all");
    expect(rebuilt.get("chain")).toBe("H-E-B");
    expect(rebuilt.get("state")).toBe("TX");
  });

  it("omits default values to keep clean shareable URLs", () => {
    const params = buildReportsUrlParams({
      range: "90",
      from: "",
      to: "",
      comparePrior: false,
      photos: "best",
      chain: "",
      stateCode: "",
    });
    expect(params.toString()).toBe("");
  });

  it("opens links saved with the old tabs at their section", () => {
    expect(sectionForLens(parseReportsUrlParams("?lens=stores").lens)).toBe("report-velocity");
    expect(sectionForLens(parseReportsUrlParams("?lens=shelf").lens)).toBe("report-themes");
    expect(sectionForLens(parseReportsUrlParams("?lens=photos").lens)).toBe("report-photos");
    for (const top of ["all", "overview", "nope", "toString"]) {
      expect(sectionForLens(parseReportsUrlParams(`?lens=${top}`).lens)).toBeNull();
    }
  });
});

describe("ProgramInsightsPanels SSR rendering", () => {
  it("renders MSRP dispersion, funnel + SKU quadrant, store action matrix, and before/after shelf progress", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <MsrpDispersionPanel
          periodLabel="Last 90 days"
          data={{
            targetMsrp: 3.99,
            overallMedianPrice: 3.79,
            totalObservations: 12,
            totalMissingPriceTags: 2,
            chains: [
              {
                chain: "H-E-B",
                observations: 8,
                shelfObservations: 5,
                receiptObservations: 3,
                minPrice: 3.49,
                medianPrice: 3.79,
                maxPrice: 3.99,
                avgPrice: 3.74,
                variancePct: -5.0,
                missingPriceTagCount: 2,
                auditedShelfPhotos: 5,
              },
            ],
          }}
        />
        <FunnelAndSkuQuadrantPanel
          periodLabel="Last 90 days"
          funnel={{
            visitsCount: 14,
            consumersSampled: 720,
            samplesPoured: 840,
            unitsSold: 252,
            conversionBase: 600,
            conversionPct: 42.0,
            brandSpend: 4200,
            costPerTrial: 5.83,
            costPerUnit: 16.67,
            firstTimeConsumers: 540,
            firstTimeBase: 720,
            ntbSharePct: 75.0,
            costPerNtbTrier: 7.78,
            topNtbRetailers: [
              {
                retailer: "H-E-B",
                visitsCount: 8,
                firstTimeConsumers: 340,
                sampledBase: 420,
                ntbSharePct: 81.0,
              },
            ],
          }}
          skuQuadrant={{
            medianSamples: 200,
            medianConversionPct: 30,
            items: [
              {
                productId: "1",
                productName: "Tropical Lime",
                category: "Energy",
                demosCount: 10,
                samplesCount: 400,
                unitsSold: 160,
                conversionPct: 40,
                firstTimePct: 78.5,
                quadrant: "workhorse_winner",
              },
            ],
          }}
        />
        <StoreActionMatrixPanel
          tenantId="1"
          data={{
            medianConversionPct: 28,
            totalStores: 1,
            scaleCount: 1,
            restockCount: 0,
            fixPlacementCount: 0,
            deprioritizeCount: 0,
            needsDataCount: 0,
            rows: [
              {
                storeKey: "heb-1",
                storeName: "H-E-B #1",
                chain: "H-E-B",
                state: "TX",
                visitsCount: 4,
                auditedVisits: 4,
                consumersSampled: 210,
                unitsSold: 90,
                conversionBase: 210,
                conversionPct: 42.9,
                inStockPct: 100,
                avgFacings: 4,
                oosCount: 0,
                missingPriceTagCount: 0,
                bucket: "scale_rebook",
                reason: "High conversion and consistent shelf stock.",
              },
            ],
          }}
        />
        <ShelfBeforeAfterPanel
          stores={[
            {
              storeKey: "heb-1",
              storeName: "H-E-B #1",
              chain: "H-E-B",
              state: "TX",
              visitCount: 2,
              firstDate: "2026-10-01",
              latestDate: "2026-11-15",
              firstFacings: 2,
              latestFacings: 5,
              facingsDelta: 3,
              beforePhotoUrl: "https://cdn.example/before.jpg",
              afterPhotoUrl: "https://cdn.example/after.jpg",
              beforePhotoDate: "2026-10-01",
              afterPhotoDate: "2026-11-15",
              timeline: [
                {
                  recapId: "1",
                  visitDate: "2026-10-01",
                  facings: 2,
                  inStock: false,
                  emptySpot: true,
                  price: 3.49,
                  photoUrl: "https://cdn.example/before.jpg",
                },
                {
                  recapId: "2",
                  visitDate: "2026-11-15",
                  facings: 5,
                  inStock: true,
                  emptySpot: false,
                  price: 3.49,
                  photoUrl: "https://cdn.example/after.jpg",
                },
              ],
            },
          ]}
        />
      </MemoryRouter>,
    );

    expect(html).toContain("Retailer price dispersion");
    expect(html).toContain("2 missing price tags");
    expect(html).toContain("Tropical Lime");
    expect(html).toContain("Rebook (1)");
    expect(html).toContain("Buyer pack");
    expect(html).toContain("+3 facings");
    expect(html).toContain("Before and after shelf photo comparison slider");
    // On the shelf with a gap in it is not the same as not on the shelf.
    expect(html).toContain("Empty spot");
    expect(html).not.toContain("Not on shelf");
    expect(html).not.toContain("OOS");
  });

  const funnelPanel = (firstTimePct: number | null) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <FunnelAndSkuQuadrantPanel
          periodLabel="Last 30 days"
          funnel={{
            visitsCount: 14,
            consumersSampled: 853,
            samplesPoured: 853,
            unitsSold: 181,
            conversionBase: 853,
            conversionPct: 21.2,
            brandSpend: null,
            costPerTrial: null,
            costPerUnit: null,
            firstTimeConsumers: 516,
            firstTimeBase: 853,
            ntbSharePct: 60.5,
            costPerNtbTrier: null,
            topNtbRetailers: [
              {
                retailer: "Pantry Row",
                visitsCount: 5,
                firstTimeConsumers: 192,
                sampledBase: 320,
                ntbSharePct: 60,
              },
            ],
          }}
          skuQuadrant={{
            medianSamples: 168,
            medianConversionPct: 22.6,
            items: [
              {
                productId: "1",
                productName: "Peach Basil",
                category: "Tea",
                demosCount: 14,
                samplesCount: 177,
                unitsSold: 46,
                conversionPct: 26,
                firstTimePct,
                quadrant: "workhorse_winner",
              },
            ],
          }}
        />
      </MemoryRouter>,
    ).replace(/<!-- -->/g, "");

  it("leaves a product's share of new consumers out when it is not known", () => {
    const html = funnelPanel(null);
    expect(html).toContain("Peach Basil");
    expect(html).not.toContain("% new to the brand");
    expect(html).not.toContain("Top new-to-brand SKUs");
    // The brand's own figure and the retailers' counts stay.
    expect(html).toContain("60.5%");
    expect(html).toContain("516 of 853 people sampled");
    expect(html).toContain("Top new-to-brand retailers");
    expect(funnelPanel(72)).toContain("Top new-to-brand SKUs");
  });

  it("explains only the product groups that are there", () => {
    expect(funnelPanel(null)).toContain(
      "Compared with the median SKU, top performers match or beat it on samples and conversion.",
    );
  });

  it("names the stores an average is about for a login without the rebook bar", () => {
    const store = (n: number, unitsSold: number) => ({
      storeKey: `s${n}`,
      storeName: `Pantry Row #${n}`,
      chain: "Pantry Row",
      state: "NC",
      visitsCount: 2,
      auditedVisits: 2,
      consumersSampled: 120,
      unitsSold,
      conversionBase: 120,
      conversionPct: 28,
      inStockPct: 100,
      avgFacings: 6,
      oosCount: 0,
      missingPriceTagCount: 0,
      bucket: "scale_rebook",
      reason: "High conversion and consistent shelf stock.",
    });
    const panel = () =>
      renderToStaticMarkup(
        <MemoryRouter>
          <StoreActionMatrixPanel
            tenantId="1"
            data={{
              medianConversionPct: 22,
              totalStores: 2,
              scaleCount: 2,
              restockCount: 0,
              fixPlacementCount: 0,
              deprioritizeCount: 0,
              needsDataCount: 0,
              rows: [store(7, 30), store(9, 34)],
            }}
          />
        </MemoryRouter>,
      )
        .replace(/<!-- -->/g, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ");
    login.viewOnly = true;
    const seen = panel();
    login.viewOnly = false;
    expect(seen).toContain(
      "Stores worth rebooking: Pantry Row #7, NC · Pantry Row #9, NC. These stores averaged 16.0 units sold per demo over 4 demos in this period.",
    );
    expect(seen).not.toContain("Re-book");
    // Everyone else reads the names in the bar just above the line.
    expect(panel()).not.toContain("Stores worth rebooking:");
    expect(panel()).toContain("Re-book top stores");
  });

  it("renders ShelfPlacementAndPromoLiftPanel, PriceElasticityPanel, and PosHaloLiftPanel", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ShelfPlacementAndPromoLiftPanel
          data={{
            auditedVisits: 12,
            aisleAvgUnits: 18.0,
            secondaryDisplayMultiplier: 2.15,
            placements: [
              {
                level: "cooler",
                label: "Chilled Cooler",
                visits: 5,
                unitsSold: 210,
                avgUnitsPerDemo: 42.0,
                conversionPct: 48.5,
                liftVsAislePct: 133.3,
              },
              {
                level: "mid",
                label: "Mid Aisle Shelf",
                visits: 7,
                unitsSold: 126,
                avgUnitsPerDemo: 18.0,
                conversionPct: 26.0,
                liftVsAislePct: 0,
              },
            ],
            promoTag: {
              promoVisits: 6,
              promoAvgUnits: 38.5,
              promoConversionPct: 45.0,
              regularVisits: 6,
              regularAvgUnits: 19.0,
              regularConversionPct: 25.5,
              unitsMultiplier: 2.03,
              conversionDeltaPts: 19.5,
            },
            adjacentCompetitors: [
              { brand: "Celsius", sightings: 8, sharePct: 66.7 },
            ],
          }}
        />
        <PriceElasticityPanel
          data={{
            referencePrice: 3.99,
            referenceSource: "target_msrp",
            totalPricedVisits: 14,
            optimalTierLabel: "Promo (< $3.67)",
            promoVsPremiumMultiplier: 2.5,
            tiers: [
              {
                tierKey: "promo",
                label: "Promo (< $3.67)",
                visits: 5,
                minPrice: 2.99,
                maxPrice: 3.49,
                avgPrice: 3.29,
                unitsSold: 200,
                avgUnitsPerDemo: 40.0,
                conversionPct: 46.0,
                volumeMultiplier: 2.5,
              },
              {
                tierKey: "premium",
                label: "Above MSRP (> $4.31)",
                visits: 4,
                minPrice: 4.49,
                maxPrice: 4.99,
                avgPrice: 4.69,
                unitsSold: 64,
                avgUnitsPerDemo: 16.0,
                conversionPct: 21.0,
                volumeMultiplier: 1.0,
              },
            ],
          }}
        />
        <PosHaloLiftPanel
          data={{
            matchedStores: 6,
            preDemoAvgUnits: 20.0,
            demoWeekAvgUnits: 52.0,
            postDemoAvgUnits: 29.0,
            duringDemoLiftPct: 160.0,
            postDemoHaloPct: 45.0,
            points: [
              {
                offsetWeeks: -1,
                label: "Wk -1",
                storeWeeks: 6,
                avgRegisterUnits: 20.0,
                avgBaselineUnits: 20.0,
                liftPct: 0,
              },
              {
                offsetWeeks: 0,
                label: "Demo wk",
                storeWeeks: 6,
                avgRegisterUnits: 52.0,
                avgBaselineUnits: 20.0,
                liftPct: 160.0,
              },
              {
                offsetWeeks: 1,
                label: "Wk +1",
                storeWeeks: 6,
                avgRegisterUnits: 29.0,
                avgBaselineUnits: 20.0,
                liftPct: 45.0,
              },
            ],
          }}
        />
      </MemoryRouter>,
    );

    expect(html).toContain("2.15x on cooler / endcap");
    expect(html).toContain("Chilled Cooler");
    expect(html).toContain("Celsius");
    // 5 and 4 visits are too few for a multiplier.
    expect(html).not.toContain("volume multiplier");
    expect(html).not.toContain("2.50x");
    expect(html).toContain("Post-demo halo: +45%");
    expect(html).toContain("Demo wk: +160%");
  });

  it("aligns dual-metric weekly overlays, formats reorder lead notes, and formats deck open status", () => {
    const weeks = [
      { weekStart: "2026-11-02", consumers: 200, recaps: 4 },
      { weekStart: "2026-11-09", consumers: 320, recaps: 5 },
    ];
    const weeklySales = [
      { weekStart: "2026-11-02", unitsSold: 74, conversionPct: 37.0 },
      { weekStart: "2026-11-09", unitsSold: 128, conversionPct: 40.0 },
    ];
    const soldOverlay = alignWeeklyOverlayValues(weeks, "sold", weeklySales);
    expect(soldOverlay).toEqual({
      label: "Units sold",
      isPercent: false,
      values: [74, 128],
    });
    const convOverlay = alignWeeklyOverlayValues(weeks, "conversion", weeklySales);
    expect(convOverlay).toEqual({
      label: "Conversion %",
      isPercent: true,
      values: [37.0, 40.0],
    });

    const lead = {
      recapUuid: "u-1",
      storeKey: "heb-12",
      storeName: "H-E-B #12",
      chain: "H-E-B",
      address: "100 Congress Ave",
      city: "Austin",
      stateCode: "TX",
      eventDate: "2026-11-20",
      stockoutRisk: "Only 2 cans of Lime left on shelf",
      reorderOpportunity: "Grocery manager requested 4 cases of Lime & Mango",
      managerContact: "Chris P.",
      managerNote: "Follow up Tuesday morning",
      competitorBrand: "Celsius",
      competitorPromo: "2 for $4 endcap tag",
      rmmEmail: "tx@brand.example",
      distributorName: "UNFI",
      photoUrl: "https://cdn.example/shelf.jpg",
    };
    expect(filterFieldSignalLeads([lead], "reorder")).toHaveLength(1);
    expect(filterFieldSignalLeads([lead], "stockout")).toHaveLength(1);
    expect(filterFieldSignalLeads([lead], "competitor")).toHaveLength(1);
    // A filter on the retailer staff moved this one under still finds the lead.
    const wine = { ...lead, chain: "", storeName: "Total Vine #12" };
    const territory = { states: [], chains: ["Total Wine & More"] };
    const renames = toRetailerRenames([
      { name: "total vine", retailer: "Total Wine & More", wholeChain: false },
    ]);
    expect(filterFieldSignalLeads([wine, lead], "all", territory)).toEqual([]);
    expect(filterFieldSignalLeads([wine, lead], "all", { ...territory, renames })).toEqual([wine]);
    const note = formatBrokerReorderLeadNote(lead, "Feel Free");
    expect(note).toContain("Feel Free — Field Store Action Note");
    expect(note).toContain("H-E-B #12 (Austin, TX)");
    expect(note).toContain("Reorder signal: Grocery manager requested 4 cases");
    expect(note).toContain("Distributor: UNFI");
    expect(note).toContain("https://cdn.example/shelf.jpg");

    const nowMs = Date.parse("2026-12-08T10:30:00Z");
    expect(formatDeckOpenStatus(0, null, nowMs)).toEqual({
      opened: false,
      label: "Awaiting first open",
    });
    expect(
      formatDeckOpenStatus(3, "2026-12-08T10:15:00Z", nowMs),
    ).toEqual({
      opened: true,
      label: "Opened · 3 views · 15m ago",
    });
  });
});

describe("copyBrandedCard new visualization slide card kinds", () => {
  const makeMockCanvas = () => {
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      clip: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 80 })),
      drawImage: vi.fn(),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textBaseline: "top",
    } as unknown as CanvasRenderingContext2D;
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    return { canvas, ctx };
  };

  it("renders daypart-heatmap, msrp-strip, and sku-quadrant cards cleanly", async () => {
    const specs = [
      {
        kind: "daypart-heatmap" as const,
        brandName: "FAMUS",
        periodLabel: "Last 90 days",
        cells: [
          { weekday: 4, daypart: "Afternoon", recaps: 5, conversionPct: 44.2, unitsPerHour: 11.4 },
        ],
      },
      {
        kind: "msrp-strip" as const,
        brandName: "FAMUS",
        periodLabel: "Last 90 days",
        targetMsrp: 3.99,
        overallMedian: 3.79,
        rows: [
          { chain: "H-E-B", minPrice: 3.49, medianPrice: 3.79, maxPrice: 3.99, observations: 8 },
        ],
      },
      {
        kind: "sku-quadrant" as const,
        brandName: "FAMUS",
        periodLabel: "Last 90 days",
        medianSamples: 200,
        medianConversionPct: 30,
        items: [
          { productName: "Lime", samplesCount: 300, unitsSold: 120, conversionPct: 40, quadrant: "workhorse_winner" },
        ],
      },
    ];

    for (const spec of specs) {
      expect(cardDimensionsFor(spec)).toEqual({ width: 1200, height: 720 });
      expect(buildCardFilename(spec)).toContain("spark-card.png");
      const { canvas, ctx } = makeMockCanvas();
      await renderBrandedCardCanvas(spec, {
        dpr: 2,
        allowExternalImages: false,
        createCanvas: () => canvas,
        loadImage: async () => null,
        waitForFonts: async () => {},
      });
      expect(canvas.width).toBe(2400);
      expect(canvas.height).toBe(1440);
      expect((ctx.fillText as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(5);
    }
  });

  it("renders VisionTelemetryPanel with setting lift, crowd breakdown, and SKU match rate", () => {
    const html = renderToStaticMarkup(
      <VisionTelemetryPanel
        data={{
          taggedPhotoCount: 42,
          avgQualityScore: 86,
          issueCounts: {
            blurry: 2,
            dark: 1,
            overexposed: 0,
            obstructed: 0,
            lowResolution: 0,
          },
          settingLift: [
            {
              setting: "endcap",
              label: "Endcap",
              photoCount: 18,
              demosCount: 9,
              unitsSold: 270,
              avgUnitsPerDemo: 30.0,
              conversionPct: 41.2,
            },
          ],
          crowdSizeBreakdown: [
            {
              bucket: "large",
              label: "Large crowd",
              photoCount: 14,
              demosCount: 7,
              avgUnitsPerDemo: 34.5,
              conversionPct: 44.0,
            },
          ],
          skuVisualMatchRatePct: 91,
          skuMatchedRecaps: 20,
          skuEvaluatedRecaps: 22,
        }}
      />,
    );
    expect(html).toContain("Setup placement, crowd energy");
    expect(html).toContain("86/100 avg photo quality");
    expect(html).toContain("91% SKU visual table match");
    expect(html).toContain("Endcap");
    expect(html).toContain("Large crowd");
  });
});
