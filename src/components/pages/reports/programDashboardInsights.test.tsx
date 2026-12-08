import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import {
  buildReportsUrlParams,
  isBandVisibleInLens,
  parseReportsUrlParams,
} from "./reportsUrlState";
import {
  FunnelAndSkuQuadrantPanel,
  MsrpDispersionPanel,
  ShelfBeforeAfterPanel,
  StoreActionMatrixPanel,
} from "./ProgramInsightsPanels";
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
      lens: "stores",
      chain: "H-E-B",
      stateCode: "tx",
    });
    expect(rebuilt.get("range")).toBe("30");
    expect(rebuilt.get("compare")).toBe("1");
    expect(rebuilt.get("photos")).toBe("all");
    expect(rebuilt.get("lens")).toBe("stores");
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
      lens: "all",
      chain: "",
      stateCode: "",
    });
    expect(params.toString()).toBe("");
  });

  it("gates report bands by active focus lens", () => {
    expect(isBandVisibleInLens("stores", "all")).toBe(true);
    expect(isBandVisibleInLens("stores", "stores")).toBe(true);
    expect(isBandVisibleInLens("shelf", "stores")).toBe(false);
    expect(isBandVisibleInLens("photos", "photos")).toBe(true);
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
            conversionPct: 35.0,
            samplesPerConsumer: 1.17,
            brandSpend: 4200,
            costPerTrial: 5.83,
            costPerUnit: 16.67,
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
                  inStock: true,
                  price: 3.49,
                  photoUrl: "https://cdn.example/before.jpg",
                },
                {
                  recapId: "2",
                  visitDate: "2026-11-15",
                  facings: 5,
                  inStock: true,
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
    expect(html).toContain("Scale / Rebook");
    expect(html).toContain("Buyer pack");
    expect(html).toContain("+3 facings");
    expect(html).toContain("Before and after shelf photo comparison slider");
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
});
