import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildGoogleMapsStoreUrl,
  buildPortfolioCsv,
  computePortfolioRollup,
  computePortfolioVelocityBaseline,
  enrichPortfolioBrandRows,
  enrichPortfolioStoreRows,
  formatPortfolioQbrBrief,
  formatUsdFromCents,
  joinPortfolioBrandRows,
  portfolioPortalPath,
  sortPortfolioBrandRows,
  sortPortfolioStoreRows,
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

  it("normalizes per-demo velocity and portfolio-share bars so high-velocity emerging brands surface above high-volume flagships", () => {
    const flagshipAndEmerging = enrichPortfolioBrandRows(
      [
        {
          tenantPk: 1,
          name: "Flagship Brand",
          recaps: 120,
          retailRecaps: 120,
          otherRecaps: 0,
          coActivationRecaps: 10,
          consumersSampled: 4800,
          unitsSold: 1200,
          conversionPct: 25.0,
        },
        {
          tenantPk: 2,
          name: "Emerging Sister Brand",
          recaps: 15,
          retailRecaps: 15,
          otherRecaps: 0,
          coActivationRecaps: 10,
          consumersSampled: 750,
          unitsSold: 300,
          conversionPct: 40.0,
        },
      ],
      [
        {
          tenantPk: 3,
          name: "Pipeline Only Brand",
          openRequests: 4,
          upcomingEvents: 2,
          invoicedCents: 0,
          outstandingCents: 0,
          overdueCents: 0,
        },
      ],
    );

    const flagship = flagshipAndEmerging.find((r) => r.tenantPk === 1)!;
    const emerging = flagshipAndEmerging.find((r) => r.tenantPk === 2)!;
    const pipeline = flagshipAndEmerging.find((r) => r.tenantPk === 3)!;

    expect(flagship.unitsPerDemo).toBe(10);
    expect(flagship.sampledPerDemo).toBe(40);
    expect(flagship.unitsSharePct).toBe(80);
    expect(emerging.unitsPerDemo).toBe(20);
    expect(emerging.sampledPerDemo).toBe(50);
    expect(emerging.unitsSharePct).toBe(20);
    expect(pipeline.unitsPerDemo).toBeNull();
    expect(pipeline.sampledPerDemo).toBeNull();

    // Baseline weighted across 135 demos: 1500/135 = 11.1 u/demo, 5550/135 = 41.1 sampled/demo
    const baseline = computePortfolioVelocityBaseline([flagship, emerging]);
    expect(baseline.unitsPerDemo).toBe(11.1);
    expect(baseline.sampledPerDemo).toBe(41.1);

    // Sorting by unitsPerDemo puts Emerging Sister Brand #1 and keeps Pipeline Only Brand (null) last in BOTH asc and desc
    expect(
      sortPortfolioBrandRows(flagshipAndEmerging, "unitsPerDemo", "desc").map(
        (r) => r.tenantPk,
      ),
    ).toEqual([2, 1, 3]);
    expect(
      sortPortfolioBrandRows(flagshipAndEmerging, "unitsPerDemo", "asc").map(
        (r) => r.tenantPk,
      ),
    ).toEqual([1, 2, 3]);

    // Check all remaining brand columns sink nulls cleanly
    for (const key of [
      "sampledPerDemo",
      "conversionPct",
    ] as const) {
      const desc = sortPortfolioBrandRows(flagshipAndEmerging, key, "desc");
      const asc = sortPortfolioBrandRows(flagshipAndEmerging, key, "asc");
      expect(desc[desc.length - 1].tenantPk).toBe(3);
      expect(asc[asc.length - 1].tenantPk).toBe(3);
    }

    expect(
      sortPortfolioBrandRows(flagshipAndEmerging, "name", "asc").map(
        (r) => r.name,
      ),
    ).toEqual(["Emerging Sister Brand", "Flagship Brand", "Pipeline Only Brand"]);
    expect(
      sortPortfolioBrandRows(flagshipAndEmerging, "openRequests", "desc")[0]
        .tenantPk,
    ).toBe(3);
  });

  it("enriches and sorts portfolio store footprint rows across all 7 sortable columns", () => {
    const stores = enrichPortfolioStoreRows([
      {
        storeName: "Total Wine Austin",
        address: "100 Main",
        city: "Austin",
        state: "TX",
        latitude: 30.2,
        longitude: -97.7,
        brandNames: ["Solstice Tonic", "Cedar"],
        eventsCount: 4,
        unitsSold: 120,
        consumersSampled: 300,
        conversionPct: 40.0,
      },
      {
        storeName: "H-E-B Mueller",
        address: "200 Oak",
        city: "Austin",
        state: "TX",
        latitude: 30.3,
        longitude: -97.7,
        brandNames: ["Solstice Tonic"],
        eventsCount: 2,
        unitsSold: 100,
        consumersSampled: 200,
        conversionPct: 50.0,
      },
      {
        storeName: "New Door",
        address: "300 Elm",
        city: "Dallas",
        state: "TX",
        latitude: null,
        longitude: null,
        brandNames: ["Cedar"],
        eventsCount: 0,
        unitsSold: 0,
        consumersSampled: 0,
        conversionPct: null,
      },
    ]);

    expect(stores[0].unitsPerDemo).toBe(30);
    expect(stores[1].unitsPerDemo).toBe(50);
    expect(stores[2].unitsPerDemo).toBeNull();

    // Units / demo desc ranks H-E-B Mueller (50) above Total Wine (30), with New Door (null) last
    expect(
      sortPortfolioStoreRows(stores, "unitsPerDemo", "desc").map(
        (s) => s.storeName,
      ),
    ).toEqual(["H-E-B Mueller", "Total Wine Austin", "New Door"]);
    expect(
      sortPortfolioStoreRows(stores, "unitsPerDemo", "asc").map(
        (s) => s.storeName,
      ),
    ).toEqual(["Total Wine Austin", "H-E-B Mueller", "New Door"]);
    expect(
      sortPortfolioStoreRows(stores, "brandCount", "desc")[0].storeName,
    ).toBe("Total Wine Austin");
    expect(
      sortPortfolioStoreRows(stores, "storeName", "asc")[0].storeName,
    ).toBe("H-E-B Mueller");
    expect(
      sortPortfolioStoreRows(stores, "conversionPct", "asc")[2].storeName,
    ).toBe("New Door");
  });

  it("formats a Portfolio QBR Brief and verifies BrandCompare wiring", () => {
    const brief = formatPortfolioQbrBrief({
      ...SAMPLE_PORTFOLIO,
      mapStores: [
        {
          storeName: "H-E-B Mueller",
          address: "1801 E 51st St",
          city: "Austin",
          state: "TX",
          latitude: 30.3,
          longitude: -97.7,
          brandNames: ["Solstice Tonic", "Cedar, Cold Brew"],
          eventsCount: 5,
          unitsSold: 140,
          consumersSampled: 350,
          conversionPct: 40.0,
        },
      ],
    });
    expect(brief).toContain(
      'Apex Beverage, "North" Group — Portfolio QBR Brief (2026-09-01 to 2026-11-30)',
    );
    expect(brief).toContain("Brand Velocity Leaderboard (Normalized per Demo):");
    expect(brief).toContain("Solstice Tonic: 18.0 units/demo");
    expect(brief).toContain("Cedar, Cold Brew: 10.0 units/demo");
    expect(brief).toContain("Top Portfolio Doors:");
    expect(brief).toContain("H-E-B Mueller (Austin, TX)");

    const src = readFileSync(
      resolve(__dirname, "./BrandCompare.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="portfolio-copy-qbr-brief-btn"');
    expect(src).toContain('data-portfolio-share-bar="true"');
    expect(src).toContain('data-testid="portfolio-brand-totals-footer"');
    expect(src).toContain("aria-sort=");
  });
});
