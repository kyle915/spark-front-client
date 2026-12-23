import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { isLowSampleDemoCount } from "@/components/pages/reports/SkuScorecardPage";
import {
  PortfolioSkeleton,
  computePortfolioTakeaways,
  type PortfolioBrandRow,
} from "@/components/pages/portfolio/SparkPortfolio";
import { RetailerPosSkeleton } from "@/pilot/RetailerPosPage";

function readSrc(rel: string): string {
  return readFileSync(resolve(__dirname, "..", rel), "utf8");
}

describe("Wave 19: Data Credibility, Sub-Report Cohesion, Zero-Waterfall Speed & Grounded AI Briefs", () => {
  it("Item 1: guards low-sample SKU demos (n < 3) and Portfolio top-converting brand threshold", () => {
    expect(isLowSampleDemoCount(0)).toBe(false);
    expect(isLowSampleDemoCount(1)).toBe(true);
    expect(isLowSampleDemoCount(2)).toBe(true);
    expect(isLowSampleDemoCount(3)).toBe(false);

    const brands: PortfolioBrandRow[] = [
      {
        tenantId: "1",
        tenantUuid: "u-1",
        tenantName: "Tiny Outlier",
        recapsApproved: 1,
        eventsApproved: 1,
        consumersSampled: 10,
        unitsSold: 9,
        conversionPct: 90.0,
        conversionSold: 9,
        conversionBase: 10,
        spendAmount: 300,
        budgetTarget: 1000,
        pacingPct: 30,
        upcomingShifts: 1,
        pendingRecaps: 0,
        posActiveImports: 0,
      },
      {
        tenantId: "2",
        tenantUuid: "u-2",
        tenantName: "Mature Workhorse",
        recapsApproved: 12,
        eventsApproved: 12,
        consumersSampled: 450,
        unitsSold: 180,
        conversionPct: 40.0,
        conversionSold: 180,
        conversionBase: 450,
        spendAmount: 4200,
        budgetTarget: 5000,
        pacingPct: 84,
        upcomingShifts: 5,
        pendingRecaps: 1,
        posActiveImports: 2,
      },
    ];
    const takeaways = computePortfolioTakeaways(brands);
    expect(takeaways.topConverting?.tenantName).toBe("Mature Workhorse");
    expect(takeaways.topConvertingLowSample).toBe(false);

    // Fallback when zero brands meet n >= 3 && sampled >= 25
    const smallOnly = computePortfolioTakeaways([brands[0]]);
    expect(smallOnly.topConverting?.tenantName).toBe("Tiny Outlier");
    expect(smallOnly.topConvertingLowSample).toBe(true);

    const skuSrc = readSrc("src/components/pages/reports/SkuScorecardPage.tsx");
    expect(skuSrc).toContain('data-testid="sku-low-sample-badge"');
    expect(skuSrc).toContain("conversionSampledBase");
    expect(skuSrc).toContain("firstTimeBase");

    const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfSrc).toContain('data-testid="shelf-low-sample-badge"');
    expect(shelfSrc).toContain("knownVisits");
    expect(shelfSrc).toContain("${m.market} (n=${m.visitCount})");
  });

  it("Item 2: renders layout-matched POS & Portfolio skeletons, inline magnitude bars, sticky POS headers, and Portfolio prior-period deltas", () => {
    const posHtml = renderToStaticMarkup(<RetailerPosSkeleton />);
    expect(posHtml).toContain('data-testid="retailer-pos-skeleton"');

    const portHtml = renderToStaticMarkup(<PortfolioSkeleton />);
    expect(portHtml).toContain('data-testid="portfolio-loading-skeleton"');

    const posSrc = readSrc("src/pilot/RetailerPosPage.tsx");
    expect(posSrc).toContain("computeMicroBarPct");
    expect(posSrc).toContain("max-h-[68vh]");
    expect(posSrc).toContain("sticky top-0 z-[2]");
    expect(posSrc).toContain("sticky left-0 z-[1]");

    const buyerSrc = readSrc("src/pilot/BuyerReportPage.tsx");
    expect(buyerSrc).toContain("computeMicroBarPct");

    const portSrc = readSrc("src/components/pages/portfolio/SparkPortfolio.tsx");
    expect(portSrc).toContain("priorTotalConsumersSampled");
    expect(portSrc).toContain("priorTotalUnitsSold");
    expect(portSrc).toContain("conversionDeltaPp");

    const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfSrc).toContain("SparkEmptyState");
  });

  it("Item 3: cleans embedded Program Report chrome, syncs horizon 2-way, removes duplicate Copy card and 22px card radii", () => {
    expect(
      readSrc("src/components/pages/dashboard-event/useProgramPeriod.ts"),
    ).toContain("useReportingPeriodStore");
    const dashSrc = readSrc(
      "src/components/pages/dashboard-event/ProgramDashboard.tsx",
    );
    expect(dashSrc).toContain("fixedWindow={reportWindow}");

    const snapSrc = readSrc(
      "src/components/pages/client-dashboard/ClientProgramSnapshot.tsx",
    );
    expect(snapSrc).toContain("if (hideDuplicateKpis && embeddedInCard)");

    const execStripSrc = readSrc(
      "src/components/insights/ExecutiveInsightsStrip.tsx",
    );
    expect(execStripSrc).not.toContain("borderRadius: 22");
  });

  it("Item 4: tucks SavedViewsDigestBar behind lazy toggles across all 4 sub-reports and consolidates ShelfVoice exports", () => {
    for (const rel of [
      "src/components/pages/reports/SkuScorecardPage.tsx",
      "src/components/pages/reports/ShelfVoicePage.tsx",
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/BuyerReportPage.tsx",
    ]) {
      const src = readSrc(rel);
      expect(src, rel).toContain('data-testid="toggle-saved-views-btn"');
      expect(src, rel).toContain("savedViewsOpen &&");
      expect(src, rel).toContain("<SavedViewsDigestBar");
    }

    const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfSrc).toContain('data-testid="shelf-export-share-menu-btn"');
    expect(shelfSrc).toContain('data-testid="shelf-copy-fix-digest"');
    expect(shelfSrc).toContain('data-testid="shelf-build-buyer-deck-btn"');

    const buyerSrc = readSrc("src/pilot/BuyerReportPage.tsx");
    expect(buyerSrc).toContain("spark-sticky-horizon");
    expect(buyerSrc).toContain('data-testid="buyer-more-filters-badge"');
  });

  it("Item 5 & 6: adds Account Map triage chips/badges/Show all (N) and removes 3 sequential GraphQL waterfalls", () => {
    const mapSrc = readSrc("src/components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).toContain('data-testid="account-map-chip-overdue"');
    expect(mapSrc).toContain('data-testid="account-map-chip-signals"');
    expect(mapSrc).toContain('data-testid="store-row-signal-badge"');
    expect(mapSrc).toContain('data-testid="store-row-overdue-badge"');
    expect(mapSrc).toContain("prefetchAccountMapStoreSignals");

    const sigSrc = readSrc("src/components/pages/map/StoreSignalsCard.tsx");
    expect(sigSrc).toContain('data-testid="store-signals-show-all-btn"');

    const weeklySrc = readSrc("src/components/ai/WeeklySummaryCard.tsx");
    expect(weeklySrc).toContain("loadArchive");
    expect(weeklySrc).toContain("Previous week summary");

    const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("ConsumerBreakdownQuery");
    expect(reportsSrc).toContain('fetchPolicy: "store-or-network"');
  });

  it("Item 8: wires grounded Executive & Shelf Merchandising AI Briefs with zero Sparkles icon usage", () => {
    const briefSrc = readSrc("src/components/pages/reports/ProgramBriefCard.tsx");
    expect(briefSrc).toContain('data-testid="program-ai-executive-brief-card"');
    expect(briefSrc).toContain('data-testid="program-generate-ai-brief-btn"');
    expect(briefSrc).toContain("TenantProgramAiBriefQuery");
    expect(briefSrc).not.toMatch(/\bSparkles\b/);

    const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfSrc).toContain('data-testid="shelf-ai-merchandising-brief-card"');
    expect(shelfSrc).toContain('data-testid="shelf-generate-ai-brief-btn"');
    expect(shelfSrc).toContain("ShelfVoiceAiBriefQuery");
    expect(shelfSrc).not.toMatch(/\bSparkles\b/);
  });
});
