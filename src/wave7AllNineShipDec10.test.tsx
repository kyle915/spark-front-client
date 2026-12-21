import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computePurchaseIntentRatePct,
  normalizeDashboardRatePct,
} from "./components/pages/client-dashboard/clientSnapshotHelpers";
import { computeSkuTableFooter } from "./components/pages/reports/tableMagnitudeMath";
import { computeDeckWinners } from "./components/pages/reports/skuScorecardHelpers";
import {
  computeCostPerUnit,
  computeMedian,
  computePosHaloMultiple,
  computePosLiftPct,
  computeUnitsPerVisit,
  computeVsMedianPct,
} from "./pilot/pilotHelpers";
import {
  isNumericTableColumn,
  parseMarkdownWithTables,
  tableToCsv,
  tableToTsv,
} from "./components/ai/aiMarkdownTableParser";
import {
  buildPlanBriefText,
  buildPlanStopsCsv,
} from "./plans/planDetailBriefHelpers";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "./layout/whatsNewBadge";

const SRC = join(process.cwd(), "src");
const readSrc = (rel: string) => readFileSync(join(SRC, rel), "utf8");

describe("Wave 7 — All 9 OpenAI, Data & Design/Bundle Upgrades", () => {
  it("computes purchase intent rates and guards dashboard percentage metrics without double-division", () => {
    expect(computePurchaseIntentRatePct(45, 60)).toBe(75);
    expect(computePurchaseIntentRatePct(0, 0)).toBeNull();
    expect(computePurchaseIntentRatePct(null, 50)).toBeNull();

    // eventDashboard.metrics.purchaseIntent is already 0..100; normalizeDashboardRatePct keeps it intact
    expect(normalizeDashboardRatePct(72.4, 500)).toBe(72.4);
    expect(normalizeDashboardRatePct(72.4, 0)).toBeNull();
    expect(normalizeDashboardRatePct(null, 100)).toBeNull();

    const reportsSrc = readSrc("components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("normalizeDashboardRatePct");
    expect(reportsSrc).not.toContain("(pm.purchaseIntent ?? 0) / (pm.purchaseIntentBase ?? 1)");
    expect(reportsSrc).not.toContain("(m.purchaseIntent ?? 0) / (m.purchaseIntentBase ?? 1)");
  });

  it("preserves avgConversionPct while adding volume-weighted SKU footer rates and deck winner confidence guard", () => {
    const items = [
      {
        productId: "1",
        productName: "High-Vol Citrus",
        demosCount: 10,
        samplesCount: 400,
        unitsSold: 120,
        unitsPerDemo: 12,
        conversionPct: 30,
        firstTimePct: 50,
        category: "RTD",
        topRetailers: [],
        feedbackThemes: [],
        themesSource: "rules",
        sampleQuotes: [],
      },
      {
        productId: "2",
        productName: "Low-Vol Berry",
        demosCount: 1,
        samplesCount: 10,
        unitsSold: 9,
        unitsPerDemo: 9,
        conversionPct: 90,
        firstTimePct: 80,
        category: "RTD",
        topRetailers: [],
        feedbackThemes: [],
        themesSource: "rules",
        sampleQuotes: [],
      },
      {
        productId: "3",
        productName: "High-Vol Peach",
        demosCount: 8,
        samplesCount: 300,
        unitsSold: 60,
        unitsPerDemo: 7.5,
        conversionPct: 20,
        firstTimePct: 45,
        category: "RTD",
        topRetailers: [],
        feedbackThemes: [],
        themesSource: "rules",
        sampleQuotes: [],
      },
    ];

    const footer = computeSkuTableFooter(items);
    // Unweighted avg preserved for existing contract
    expect(footer.avgConversionPct).toBeCloseTo((30 + 90 + 20) / 3, 4);
    // Weighted rate uses totalUnitsSold / totalSamples = 189 / 710 = 26.6%
    expect(footer.weightedConversionPct).toBe(26.6);
    expect(footer.weightedUnitsPerDemo).toBe(9.9);

    // Low-sample 1-demo / 10-sample SKU (90% conv) must not beat >= 3-demo SKUs
    const winners = computeDeckWinners(items);
    expect(winners.conversionMaxId).toBe("1");

    // When fewer than 2 items meet threshold, falls back to all items
    const smallFallback = computeDeckWinners([items[1], { ...items[2], demosCount: 1, samplesCount: 12 }]);
    expect(smallFallback.conversionMaxId).toBe("2");
  });

  it("computes Buyer Report and Retailer POS velocity, median delta, honest cost/unit, halo multiple & lift %", () => {
    expect(computeUnitsPerVisit(36, 3)).toBe(12);
    expect(computeUnitsPerVisit(10, 0)).toBeNull();

    const med = computeMedian([6, 12, 18, 24]);
    expect(med).toBe(15);
    expect(computeVsMedianPct(18, med)).toBe(20);
    expect(computeVsMedianPct(12, med)).toBe(-20);

    expect(computeCostPerUnit("240.00", 60)).toBe("$4.00");
    expect(computeCostPerUnit("0.00", 60)).toBeNull();
    expect(computeCostPerUnit("240.00", 60, { incomplete: true })).toBeNull();

    expect(computePosHaloMultiple(84, 30)).toBe(2.8);
    expect(computePosHaloMultiple(84, 0)).toBeNull();

    // Adjusted 142 with +42 lift => baseline 100 => +42%
    expect(computePosLiftPct(142, 42)).toBe(42);
    expect(computePosLiftPct(42, 42)).toBeNull();
  });

  it("parses GFM pipe tables cleanly, preserves fenced code blocks, and exports TSV/CSV safely", () => {
    const md = [
      "Top doors this month:",
      "",
      "| Store | Sampled | Sold | Conv % |",
      "| --- | ---: | ---: | ---: |",
      "| Whole Foods Austin | 120 | 48 | 40.0% |",
      "| =SUM(A1:A2) Market | 80 | 24 | 30.0% |",
      "",
      "```",
      "| not | a | table |",
      "| --- | --- | --- |",
      "```",
    ].join("\n");

    const segments = parseMarkdownWithTables(md);
    expect(segments.map((s) => s.kind)).toEqual(["markdown", "table", "markdown"]);
    const tbl = segments[1];
    if (tbl.kind !== "table") throw new Error("Expected table segment");
    expect(tbl.headers).toEqual(["Store", "Sampled", "Sold", "Conv %"]);
    expect(tbl.rows).toHaveLength(2);
    expect(isNumericTableColumn(tbl.rows, 0)).toBe(false);
    expect(isNumericTableColumn(tbl.rows, 1)).toBe(true);
    expect(isNumericTableColumn(tbl.rows, 3)).toBe(true);

    expect(tableToTsv(tbl.headers, tbl.rows)).toContain("Whole Foods Austin\t120\t48\t40.0%");
    // Formula injection escaped in CSV
    expect(tableToCsv(tbl.headers, tbl.rows)).toContain("'=SUM(A1:A2) Market,80,24,30.0%");
  });

  it("formats Activation Plan brief text and RFC 4180 Slate CSV safely", () => {
    const rows = [
      {
        date: "2026-12-15",
        venue: "Total Wine #402",
        market: "Austin, TX",
        channel: "Retail",
        baCount: 2,
        cases: 4,
        status: "Approved",
        recaps: 1,
      },
      {
        date: "2026-12-16",
        venue: "+Formula Store",
        market: "Dallas, TX",
        channel: "Drop",
        baCount: 0,
        cases: 6,
        status: "Shipped",
        recaps: 0,
      },
    ];
    const brief = buildPlanBriefText({
      planName: "Q4 Holiday Blitz",
      windowLabel: "Dec 15 – Dec 31",
      stageLabel: "Active",
      rows,
    });
    expect(brief).toContain("Q4 Holiday Blitz · Dec 15 – Dec 31 · Active");
    expect(brief).toContain("Stops: 2 | BAs: 2 | Cases: 10 | Recaps filed: 1");
    expect(brief).toContain("Total Wine #402 (Austin, TX)");

    const csv = buildPlanStopsCsv(rows);
    expect(csv).toContain("Date,Venue,Market,Channel,BAs Requested,Cases,Status,Recaps Filed");
    expect(csv).toContain("'+Formula Store");
  });

  it("enforces zero stock Google InfoWindows, RecapPhotoImg on RecapCard, client .zip, Ask Spark stop button, lazy splits & What's New IDs", () => {
    expect(readSrc("shared/LocationMap.tsx")).not.toContain("<InfoWindow");
    expect(readSrc("events/TodayEventsMap.tsx")).not.toContain("<InfoWindow");
    expect(readSrc("shared/LocationMap.tsx")).toContain("SparkMapPopoverShell");
    expect(readSrc("events/TodayEventsMap.tsx")).toContain("SparkMapPopoverShell");

    expect(readSrc("recap/SparkRecapsList.tsx")).toContain("RecapPhotoImg");
    expect(readSrc("recap/RecapCustomView.tsx")).toContain("client-recap-photos-zip-btn");
    expect(readSrc("components/ai/BrandChatPanel.tsx")).toContain("ask-spark-stop-btn");
    expect(readSrc("components/ai/AskAiModal.tsx")).toContain("ask-spark-stop-btn");
    expect(readSrc("components/ai/AskAiModal.tsx")).toContain('lazy(() => import("./AiChartView"))');
    expect(readSrc("reports/CampaignReportAdminView.tsx")).toContain('lazy(() => import("@/components/ai/AiChartView"))');
    expect(readSrc("requests/SparkRequestView.tsx")).toContain('lazy(() => import("@shared/LocationMap"))');
    expect(readSrc("plans/PlansList.tsx")).toContain('lazy(() => import("@/plans/PlanFormSheet"))');
    expect(readSrc("pilot/FinanceQueuePage.tsx")).toContain('activePack.source === "model"');

    expect(readSrc("layout/whatsNewClientArchive.ts")).toContain('"2026-12-10s33"');
    expect(readSrc("layout/whatsNewStaffArchive.ts")).toContain('"2026-12-10s33o"');
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-10s33").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-10s33o").toBe(true);
  });
});
