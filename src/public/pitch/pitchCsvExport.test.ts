import { describe, expect, it } from "vitest";
import {
  buildPitchExecutiveBrief,
  buildPitchStoreCsv,
  buildProgramSummaryCsv,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "./pitchCsvExport";
import { pitchSkuTotalPct, type PitchPayload } from "./pitchDeckTypes";

describe("pitchCsvExport", () => {
  it("escapes quotes, commas, newlines, and neutralizes spreadsheet formulas", () => {
    expect(escapeCsvCell('Hello, "Buyer"')).toBe('"Hello, ""Buyer"""');
    expect(escapeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(escapeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell("-1+2")).toBe("'-1+2");
    expect(escapeCsvCell("@HYPERLINK")).toBe("'@HYPERLINK");
    expect(escapeCsvCell(-42)).toBe("-42");
    expect(escapeCsvCell(null)).toBe("");
  });

  it("builds a Buyer Pitch Deck CSV with store wins, retailer summary, and winning SKUs", () => {
    const csv = buildPitchStoreCsv({
      title: "Whole Foods Q4 Line Review",
      brand: { name: "Liquid Death" },
      periodStart: "2026-10-01",
      periodEnd: "2026-12-01",
      retailerFilter: "Whole Foods",
      includeCosts: true,
      topStoreWins: [
        {
          storeLabel: "Whole Foods #104, Austin",
          retailerBanner: "Whole Foods",
          market: "Austin, TX",
          visits: 4,
          samplesDistributed: 640,
          repObservedUnits: 128,
          adjustedRegisterUnits: 152,
          posCoverageLabel: "4/4 POS matched",
          supportedCost: "$880",
          costPerUnitSold: "$5.79",
          highlight: "=Top conversion door",
        },
      ],
      retailerBreakdown: [
        {
          retailerBanner: "Whole Foods",
          storesCount: 12,
          visits: 24,
          samplesDistributed: 3200,
          repObservedUnits: 610,
          adjustedRegisterUnits: 720,
          supportedCost: "$5,400",
          costPerUnitSold: "$7.50",
        },
      ],
      winningSkus: [
        {
          skuName: "Mango Chainsaw",
          category: "Sparkling",
          demosCount: 18,
          samplesCount: 2100,
          unitsSold: 420,
          unitsPerDemo: 23.3,
          conversionPct: 20,
          sharePct: 58.4,
          conversionBase: 2100,
        },
      ],
    });

    expect(csv).toContain("Store-Level Performance");
    expect(csv).toContain('"Whole Foods #104, Austin"');
    expect(csv).toContain("'=Top conversion door");
    expect(csv).toContain("Supported Cost,Cost / Unit Sold");
    expect(csv).toContain("Retailer Banner Summary");
    expect(csv).toContain("Winning SKUs");
    expect(csv).toContain("Mango Chainsaw,Sparkling,18,2100,420,23.3,20,58.4,2100");
  });

  it("copies the pack's own conversion rate, and none when it is blank", () => {
    const brief = (conversionPct: number | null) =>
      buildPitchExecutiveBrief({
        title: "Line review",
        brand: { name: "Meadow Test" },
        kpis: {
          totalVisits: 10,
          totalSamplesDistributed: 600,
          repObservedUnits: 200,
          conversionPct,
          conversionBase: conversionPct == null ? null : 400,
        },
      });
    expect(brief(25)).toContain("25% conversion of 400 counted for conversion");
    // 200 over 600 would read 33.3%.
    expect(brief(null)).toContain("200 units sold");
    expect(brief(null)).not.toMatch(/conversion|33\.3/);
  });

  it("keeps the SKU total a saved pack has always shown its buyer", () => {
    const sku = (skuName: string, figures: object) => ({
      skuName,
      demosCount: 4,
      samplesCount: 100,
      unitsSold: 40,
      conversionPct: 40,
      conversionBase: 100,
      ...figures,
    });
    // 60 sold beside 40% of 100, so 20 of them are left out of the product's rate.
    const skus = [sku("Lime", {}), sku("Mint", { unitsSold: 60 })];
    const total = (kpis: object, rows = skus) => pitchSkuTotalPct({ kpis } as PitchPayload, rows);
    expect(total({ conversionPct: 40 })).toBe(50);
    expect(total({ conversionPct: 40, conversionBase: 200 })).toBeNull();
    expect(total({ conversionPct: null, conversionBase: null })).toBeNull();
    // 80 over the 200 samples then, over the 210 its rates divide by now.
    const close = [sku("Lime", {}), sku("Mint", { conversionPct: 36.4, conversionBase: 110 })];
    expect(total({ conversionPct: 40 }, close)).toBe(40);
    expect(total({ conversionPct: 40, conversionBase: 210 }, close)).toBe(38.1);
    // 46 sold where 40 were sampled has no rate, so the total has none either.
    const blank = [sku("Lime", { unitsSold: 46, samplesCount: 40, conversionPct: null })];
    expect(total({ conversionPct: 40 }, blank)).toBeNull();
  });

  it("builds a Public Program Summary CSV with totals and market shares", () => {
    const csv = buildProgramSummaryCsv({
      brand: "Liquid Death",
      generatedAt: "2026-12-07T12:00:00Z",
      totals: {
        activations: 20,
        events: 18,
        consumersReached: 4500,
        samplesDistributed: 4200,
        productsSold: 620,
        states: 2,
      },
      markets: [
        { state: "TX", activations: 15, events: 12 },
        { state: "CA", activations: 5, events: 6 },
      ],
      photos: [],
    });

    expect(csv).toContain("Live Field Program Summary,Liquid Death");
    expect(csv).toContain("Products Sold,620");
    expect(csv).toContain("Approved recaps,20");
    expect(csv).toContain("Events,18");
    expect(csv).toContain("State,Events,Share %,Approved recaps");
    expect(csv).toContain("TX,12,66.7,15");
    expect(csv).toContain("CA,6,33.3,5");
  });

  it("sanitizes filenames cleanly", () => {
    expect(sanitizeCsvFilename("Q4 Whole Foods / Review!", "store-data")).toBe(
      "q4-whole-foods-review-store-data.csv",
    );
  });
});
