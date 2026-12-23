import { describe, expect, it } from "vitest";
import {
  buildPitchStoreCsv,
  buildProgramSummaryCsv,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "./pitchCsvExport";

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
