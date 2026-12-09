import { describe, expect, it } from "vitest";
import {
  buildGoogleMapsStoreUrl,
  buildPortfolioCsv,
  computePortfolioRollup,
  formatUsdFromCents,
  joinPortfolioBrandRows,
  portfolioPortalPath,
  type BrandGroupPortfolioData,
} from "./portfolioHelpers";

const SAMPLE_PORTFOLIO: BrandGroupPortfolioData = {
  groupPk: 7,
  groupName: 'Apex Beverage, "North" Group',
  startDate: "2026-09-01",
  endDate: "2026-11-30",
  compare: {
    groupPk: 7,
    groupName: 'Apex Beverage, "North" Group',
    startDate: "2026-09-01",
    endDate: "2026-11-30",
    coActivationsOnly: false,
    activations: 18,
    coActivations: 4,
    notes: ["Conversion reflects retail + on-premise recaps only."],
    brands: [
      {
        tenantPk: 101,
        name: "Solstice Tonic",
        recaps: 12,
        retailRecaps: 10,
        otherRecaps: 2,
        coActivationRecaps: 4,
        consumersSampled: 600,
        unitsSold: 180,
        conversionPct: 30.0,
      },
      {
        tenantPk: 102,
        name: "Cedar, Cold Brew",
        recaps: 10,
        retailRecaps: 8,
        otherRecaps: 2,
        coActivationRecaps: 4,
        consumersSampled: 400,
        unitsSold: 80,
        conversionPct: 20.0,
      },
    ],
  },
  brandFinancials: [
    {
      tenantPk: 101,
      name: "Solstice Tonic",
      openRequests: 3,
      upcomingEvents: 5,
      invoicedCents: 450000,
      outstandingCents: 125050,
      overdueCents: 25000,
    },
    {
      tenantPk: 102,
      name: "Cedar, Cold Brew",
      openRequests: 1,
      upcomingEvents: 2,
      invoicedCents: 200000,
      outstandingCents: 0,
      overdueCents: 0,
    },
    {
      tenantPk: 103,
      name: "New Launch Brand",
      openRequests: 2,
      upcomingEvents: 1,
      invoicedCents: 50000,
      outstandingCents: 50000,
      overdueCents: 0,
    },
  ],
  upcomingEvents: [],
  mapStores: [],
  recentPhotos: [],
  qbrHighlights: ["Solstice Tonic led conversion at 30.0% across 10 retail demos."],
};

describe("portfolioHelpers", () => {
  it("formats USD cents cleanly without trailing .00 for whole dollars", () => {
    expect(formatUsdFromCents(0)).toBe("$0");
    expect(formatUsdFromCents(450000)).toBe("$4,500");
    expect(formatUsdFromCents(125050)).toBe("$1,250.50");
  });

  it("joins compare rows and financial rows including brands with pipeline only", () => {
    const rows = joinPortfolioBrandRows(
      SAMPLE_PORTFOLIO.compare.brands,
      SAMPLE_PORTFOLIO.brandFinancials,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "Solstice Tonic",
      "Cedar, Cold Brew",
      "New Launch Brand",
    ]);
    expect(rows[0].overdueCents).toBe(25000);
    expect(rows[2].recaps).toBe(0);
    expect(rows[2].openRequests).toBe(2);
  });

  it("computes executive rollups and weighted portfolio conversion", () => {
    const rollup = computePortfolioRollup(SAMPLE_PORTFOLIO);
    expect(rollup).toEqual({
      totalActivations: 18,
      coActivations: 4,
      totalRecaps: 22,
      totalSampled: 1000,
      totalUnitsSold: 260,
      portfolioConversionPct: 26.0,
      totalOpenRequests: 6,
      totalUpcomingShifts: 8,
      totalInvoicedCents: 700000,
      totalOutstandingCents: 175050,
      totalOverdueCents: 25000,
    });
  });

  it("exports RFC-4180 CSV with escaped commas/quotes and totals row", () => {
    const csv = buildPortfolioCsv(SAMPLE_PORTFOLIO);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("Brand,Recaps,Retail Recaps");
    expect(lines[1]).toBe(
      "Solstice Tonic,12,10,2,4,600,180,30.0,3,5,4500.00,1250.50,250.00",
    );
    expect(lines[2]).toBe(
      '"Cedar, Cold Brew",10,8,2,4,400,80,20.0,1,2,2000.00,0.00,0.00',
    );
    expect(lines[4]).toContain('"TOTAL (Apex Beverage, ""North"" Group)"');
    expect(lines[4]).toContain(",26.0,6,8,7000.00,1750.50,250.00");
  });

  it("builds Google Maps store URLs from coordinates or address fallback", () => {
    expect(
      buildGoogleMapsStoreUrl({
        storeName: "Total Wine #401",
        address: "100 Main St",
        city: "Austin",
        state: "TX",
        latitude: 30.2672,
        longitude: -97.7431,
      }),
    ).toBe("https://www.google.com/maps/search/?api=1&query=30.2672,-97.7431");

    expect(
      buildGoogleMapsStoreUrl({
        storeName: "H-E-B Mueller",
        address: "1801 E 51st St",
        city: "Austin",
        state: "TX",
        latitude: null,
        longitude: null,
      }),
    ).toContain("H-E-B%20Mueller");
  });

  it("routes Portfolio Portal to client dashboard for clients and ops home for staff", () => {
    expect(portfolioPortalPath(true)).toBe("/client-dashboard#compare");
    expect(portfolioPortalPath(false)).toBe("/#compare");
  });
});
