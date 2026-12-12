import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseLazyLoadQuery } = vi.hoisted(() => ({
  mockUseLazyLoadQuery: vi.fn(),
}));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: mockUseLazyLoadQuery,
  useMutation: () => [vi.fn(), false],
  useRelayEnvironment: () => ({}),
}));

vi.mock("@/api/relay/environment", () => ({
  default: {},
  executeAuthenticatedGraphQL: vi.fn().mockResolvedValue({ data: {} }),
  useWorkspaceEpoch: () => 0,
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({ isClient: true, isAdmin: false, canToggleRole: false }),
}));

import {
  formatConversionBaseNote,
  ProgramPerformanceStage,
  resolveDistinctEventCount,
} from "@/components/charts/ProgramPerformanceStage";
import { computeSnapshotHorizon } from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import {
  computePerformanceDateWindow,
  mapHorizonToInsightsRange,
} from "@/components/pages/insights/SparkInsights";
import {
  buildReportsRange,
  mapHorizonToReportRangeKey,
} from "@/components/pages/reports/SparkReports";
import { computeInclusiveTrailingWindow } from "@/components/pages/reports/programReportHelpers";
import {
  programPerformanceStageVariables,
  programReportsConversionVariables,
  programReportsRollupVariables,
} from "@/lib/hotPrefetchVariables";
import { BrandOnboardingProgressView } from "@/components/pages/client-dashboard/BrandOnboardingProgressCard";
import { computeBrandOnboardingSummary } from "@/components/pages/help/brandOnboardingHelpers";
import WeeklySummaryCard, {
  extractExecutiveTakeawayPreview,
} from "@/components/ai/WeeklySummaryCard";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function fmtYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

describe("Wave 16 — Track F1: Reporting Accuracy & Client Home Redesign", () => {
  beforeEach(() => {
    mockUseLazyLoadQuery.mockReset();
  });

  describe("1. Distinct events (`breakdown.events`) in ProgramPerformanceStage", () => {
    it("queries events on both currentBreakdown and priorBreakdown in ProgramPerformanceStageQuery", () => {
      const querySrc = readSrc("src/api/queries/ProgramPerformanceStageQuery.ts");
      const currentIdx = querySrc.indexOf("currentBreakdown:");
      const priorIdx = querySrc.indexOf("priorBreakdown:");
      const convIdx = querySrc.indexOf("tenantConversionKpis(");
      expect(currentIdx).toBeGreaterThan(0);
      expect(priorIdx).toBeGreaterThan(currentIdx);
      expect(convIdx).toBeGreaterThan(priorIdx);

      const currentBlock = querySrc.slice(currentIdx, priorIdx);
      const priorBlock = querySrc.slice(priorIdx, convIdx);
      expect(currentBlock).toContain("events");
      expect(priorBlock).toContain("events");
    });

    it("resolves distinct event counts without letting multiple recaps inflate Events run", () => {
      expect(resolveDistinctEventCount({ events: 10, recaps: 12 })).toBe(10);
      expect(resolveDistinctEventCount({ events: 0, recaps: 0 })).toBe(0);
      expect(resolveDistinctEventCount({ events: null, recaps: 14 })).toBe(14);
      expect(resolveDistinctEventCount({ recaps: 9 })).toBe(9);
      expect(resolveDistinctEventCount(null)).toBe(0);
    });

    it("renders distinct Events run, across-recaps sub-note, distinct Avg / event, and Purchase Intent badge", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentBreakdown: {
          total: 835,
          recaps: 12,
          events: 10,
          storeCount: 8,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-11-02", consumers: 410, recaps: 6 },
            { weekStart: "2026-11-09", consumers: 425, recaps: 6 },
          ],
          byStore: [{ label: "H-E-B #12", kind: "named", consumers: 320, recaps: 4 }],
          byState: [{ label: "TX", kind: "named", consumers: 835, recaps: 12 }],
        },
        priorBreakdown: {
          total: 600,
          recaps: 10,
          events: 8,
          storeCount: 6,
          stateCount: 2,
          byWeek: [
            { weekStart: "2026-10-05", consumers: 300, recaps: 5 },
            { weekStart: "2026-10-12", consumers: 300, recaps: 5 },
          ],
          byStore: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: 674,
          engagements: 785,
          pct: 85.9,
          previousSold: 500,
          previousEngagements: 600,
          previousPct: 83.3,
          drySold: 0,
          dryEngagements: 50,
          dryRecaps: 1,
          unpairedDryRecaps: 0,
          recaps: 11,
          previousRecaps: 10,
          sparseNote: null,
          currentLabel: "Nov 2026",
          previousLabel: "Oct 2026",
        },
      });

      const html = renderToStaticMarkup(
        <MemoryRouter>
          <ProgramPerformanceStage
            tenantId="tenant-1"
            startDate="2026-10-30"
            endDate="2026-11-28"
            range="30d"
            rangeLabel="Last 30 days"
            sectionTitle="Program performance"
            purchaseIntent={{
              rate: "82%",
              asked: "1,000",
              priorText: "prior 76% prior 30d",
            }}
          />
        </MemoryRouter>,
      );

      // Events run uses distinct events (10), not recaps (12), and clarifies across 12 recaps
      expect(html).toContain("across 12 recaps");
      expect(html).toContain("12 approved recaps");
      // Events run delta: 10 vs 8 = +25% (would be +20% if using recaps 12 vs 10)
      expect(html).toContain("+25%");
      // Avg / event: round(835 / 10) = 84 vs round(600 / 8) = 75 -> +12%
      expect(html).toContain("84");
      expect(html).toContain("+12%");
      // Eligible conversion denominator note beside Conversion %
      expect(html).toContain('data-testid="conversion-eligible-base-note"');
      expect(html).toContain("674 sold / 785 eligible tastings");
      expect(html).toContain("Excludes 50 dry/non-retail samples");
      // Purchase Intent surfaced cleanly in the top header strip without altering the 5 KPI tabs
      expect(html).toContain('data-testid="stage-purchase-intent-badge"');
      expect(html).toContain("Purchase intent");
      expect(html).toContain("82%");
      expect(html).toContain("1,000 asked");
      expect(html.match(/data-testid="fused-kpi-explainer-slot"/g)?.length).toBe(5);
      expect(html.match(/data-testid="fused-kpi-info-trigger"/g)?.length).toBe(2);
    });
  });

  describe("2. Inclusive calendar-day date math across Home, Performance, Program Report & Prefetch", () => {
    it("aligns 30d (exact 30 dates) and 90d (exact 90 dates) identically everywhere", () => {
      const ref = new Date(2026, 10, 28, 15, 30, 0); // Nov 28, 2026

      // 30d -> 2026-10-30 through 2026-11-28 (30 inclusive dates)
      const home30 = computeSnapshotHorizon("30d", ref);
      const perf30 = computePerformanceDateWindow("30d", ref);
      const report30 = buildReportsRange("30", "", "", ref);
      const helper30 = computeInclusiveTrailingWindow(30, ref);
      const prefetchStage30 = programPerformanceStageVariables("t-1", 30, undefined, ref);

      expect(home30.startDate).toBe("2026-10-30");
      expect(home30.endDate).toBe("2026-11-28");
      expect(home30.spanDays).toBe(30);
      expect(home30.priorStart).toBe("2026-09-30");
      expect(home30.priorEnd).toBe("2026-10-29");

      expect(perf30.startDate).toBe(home30.startDate);
      expect(perf30.endDate).toBe(home30.endDate);
      expect(fmtYmd(report30.start)).toBe(home30.startDate);
      expect(fmtYmd(report30.end)).toBe(home30.endDate);
      expect(helper30).toEqual({
        startDate: "2026-10-30",
        endDate: "2026-11-28",
        spanDays: 30,
      });
      expect(prefetchStage30.startDate).toBe(home30.startDate);
      expect(prefetchStage30.endDate).toBe(home30.endDate);

      // 90d -> 2026-08-31 through 2026-11-28 (90 inclusive dates)
      const home90 = computeSnapshotHorizon("90d", ref);
      const perf90 = computePerformanceDateWindow("qtd", ref);
      const report90 = buildReportsRange("90", "", "", ref);
      const helper90 = computeInclusiveTrailingWindow(90, ref);
      const prefetchStage90 = programPerformanceStageVariables("t-1", 90, undefined, ref);
      const prefetchRollup90 = programReportsRollupVariables("t-1", ref);
      const prefetchConv90 = programReportsConversionVariables("t-1", ref);

      expect(home90.startDate).toBe("2026-08-31");
      expect(home90.endDate).toBe("2026-11-28");
      expect(home90.spanDays).toBe(90);

      expect(perf90.startDate).toBe(home90.startDate);
      expect(perf90.endDate).toBe(home90.endDate);
      expect(fmtYmd(report90.start)).toBe(home90.startDate);
      expect(fmtYmd(report90.end)).toBe(home90.endDate);
      expect(helper90).toEqual({
        startDate: "2026-08-31",
        endDate: "2026-11-28",
        spanDays: 90,
      });
      expect(prefetchStage90.startDate).toBe(home90.startDate);
      expect(prefetchStage90.endDate).toBe(home90.endDate);
      expect(prefetchRollup90.startDate).toBe(home90.startDate);
      expect(prefetchRollup90.endDate).toBe(home90.endDate);
      expect(prefetchConv90.startDate).toBe(home90.startDate);
      expect(prefetchConv90.endDate).toBe(home90.endDate);

      // 7d inclusive = 7 calendar dates (Nov 22..Nov 28)
      const perf7 = computePerformanceDateWindow("7d", ref);
      expect(perf7.startDate).toBe("2026-11-22");
      expect(perf7.endDate).toBe("2026-11-28");
    });

    it("handles year boundaries cleanly with exact inclusive calendar-day counts", () => {
      const jan10 = new Date(2026, 0, 10, 12, 0, 0); // Jan 10, 2026
      const w30 = computeSnapshotHorizon("30d", jan10);
      expect(w30.startDate).toBe("2025-12-12"); // Dec 12..31 (20d) + Jan 1..10 (10d) = 30d
      expect(w30.endDate).toBe("2026-01-10");
      expect(w30.spanDays).toBe(30);
    });
  });

  describe("3. Preserve selected reporting period across Overview → Performance & Program Report", () => {
    it("maps shared Client Home horizons cleanly to InsightsBody and ProgramReportBody ranges", () => {
      expect(mapHorizonToInsightsRange("30d")).toBe("30d");
      expect(mapHorizonToInsightsRange("90d")).toBe("qtd");
      expect(mapHorizonToInsightsRange("ytd")).toBe("ytd");
      expect(mapHorizonToInsightsRange(undefined)).toBe("30d");

      expect(mapHorizonToReportRangeKey("30d")).toBe("30");
      expect(mapHorizonToReportRangeKey("90d")).toBe("90");
      expect(mapHorizonToReportRangeKey("ytd")).toBe("ytd");
      expect(mapHorizonToReportRangeKey(undefined)).toBeNull();
    });

    it("passes initialRange={horizon} from SparkClientDashboard into both InsightsBody and ProgramReportBody", () => {
      const dash = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );
      expect(dash).toContain("<InsightsBody");
      expect(dash).toContain("omitStage");
      expect(dash).toContain("initialRange={horizon}");
      expect(dash).not.toContain('label: "Performance"');
      expect(dash).toContain(
        "<ProgramReportBody embedded initialRange={horizon} />",
      );

      const insights = readSrc("src/components/pages/insights/SparkInsights.tsx");
      expect(insights).toContain("initialRange?: SharedInsightsHorizon");
      expect(insights).toContain("mapHorizonToInsightsRange(initialRange)");

      const reports = readSrc("src/components/pages/reports/SparkReports.tsx");
      expect(reports).toContain("initialRange?: SharedReportHorizon");
      expect(reports).toContain("mapHorizonToReportRangeKey(initialRange)");
      expect(reports).toContain("explicitUrlRange");
    });
  });

  describe("4. Eligible conversion population clarity beside Conversion %", () => {
    it("explains eligible tastings denominator and excluded dry/non-retail samples", () => {
      expect(
        formatConversionBaseNote({
          sold: 674,
          convEngagements: 785,
          totalSampled: 835,
        }),
      ).toEqual({
        tileNote: "674 sold / 785 eligible tastings",
        exclusionNote: "Excludes 50 dry/non-retail samples",
      });

      expect(
        formatConversionBaseNote({
          sold: 100,
          convEngagements: 200,
          totalSampled: 201,
        }),
      ).toEqual({
        tileNote: "100 sold / 200 eligible tastings",
        exclusionNote: "Excludes 1 dry/non-retail sample",
      });

      expect(
        formatConversionBaseNote({
          sold: 674,
          convEngagements: 785,
          totalSampled: 785,
        }),
      ).toEqual({
        tileNote: "674 ÷ 785",
        exclusionNote: null,
      });

      expect(
        formatConversionBaseNote({
          sold: 0,
          convEngagements: 0,
          totalSampled: 500,
        }),
      ).toEqual({
        tileNote: "retail & on-premise",
        exclusionNote: null,
      });
    });

    it("wires eligible tastings population banner in ProgramPerformanceStage and PeriodConversionSupport in SparkReports", () => {
      const stageSrc = readSrc("src/components/charts/ProgramPerformanceStage.tsx");
      expect(stageSrc).toContain('data-testid="conversion-eligible-population-banner"');
      expect(stageSrc).toContain('data-testid="conversion-eligible-base-note"');

      const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
      expect(reportsSrc).toContain("eligible tastings");
      expect(reportsSrc).toContain("dry/non-retail");
    });
  });

  describe("5. Client Home Overview hierarchy, auto-collapsed onboarding & expandable weekly takeaway", () => {
    const partialSummary = computeBrandOnboardingSummary({
      tenantName: "Brew Dr. Kombucha",
      logoUrl: "https://cdn.example/logo.png",
      primaryColor: "#225533",
      darkCssVariables: {},
      lightCssVariables: {},
      skuCount: 6,
      skuNames: ["Classic"],
      faqCount: 0,
      hasTalkingPoints: false,
      talkingPoints: "",
      existingFaqs: [],
      memberCount: 1,
      pendingInviteCount: 0,
      isBrandAdmin: true,
      canInviteTeam: true,
    });

    it("auto-collapses BrandOnboardingProgressView into a compact single-line bar when hasLiveProgram is true", () => {
      const compactHtml = renderToStaticMarkup(
        <MemoryRouter>
          <BrandOnboardingProgressView
            brandName="Brew Dr. Kombucha"
            summary={partialSummary}
            hasLiveProgram
            expanded={false}
            onToggleExpanded={() => {}}
            onDismiss={() => {}}
          />
        </MemoryRouter>,
      );

      expect(compactHtml).toContain('data-testid="brand-onboarding-compact-bar"');
      expect(compactHtml).toContain("Workspace setup");
      expect(compactHtml).toContain("2 of 4 complete");
      expect(compactHtml).toContain("Next: Shopper FAQs &amp; Talking Points");
      expect(compactHtml).toContain('data-testid="brand-onboarding-expand-btn"');
      expect(compactHtml).toContain('aria-label="Dismiss setup progress card"');
      expect(compactHtml).not.toContain('role="progressbar"');

      const expandedLiveHtml = renderToStaticMarkup(
        <MemoryRouter>
          <BrandOnboardingProgressView
            brandName="Brew Dr. Kombucha"
            summary={partialSummary}
            hasLiveProgram
            expanded
            onToggleExpanded={() => {}}
            onDismiss={() => {}}
          />
        </MemoryRouter>,
      );
      expect(expandedLiveHtml).toContain('data-testid="brand-onboarding-expanded-card"');
      expect(expandedLiveHtml).toContain('data-testid="brand-onboarding-collapse-btn"');
      expect(expandedLiveHtml).toContain("Finish Setup");

      const newBrandHtml = renderToStaticMarkup(
        <MemoryRouter>
          <BrandOnboardingProgressView
            brandName="Brew Dr. Kombucha"
            summary={partialSummary}
            hasLiveProgram={false}
            expanded={false}
            onToggleExpanded={() => {}}
            onDismiss={() => {}}
          />
        </MemoryRouter>,
      );
      expect(newBrandHtml).toContain('data-testid="brand-onboarding-expanded-card"');
      expect(newBrandHtml).not.toContain('data-testid="brand-onboarding-collapse-btn"');
      expect(newBrandHtml).toContain('role="progressbar"');
    });

    it("shortens long client weekly summaries to a 2-3 sentence Executive Takeaway with expand toggle", () => {
      const longSummary = [
        "Brew Dr. Kombucha ran 14 retail demos across Texas with 24.5% conversion. Shoppers sampled 1,240 cups and purchased 304 bottles across Whole Foods and H-E-B doors.",
        "Superberry and Island Mango led repeat tasting requests across Austin and Houston stores. Two doors flagged low endcap stock that warrants restock follow-up before next weekend.",
        "Next week adds 8 scheduled demos across Denver and Dallas with fresh endcap signage.",
      ].join("\n\n");

      const preview = extractExecutiveTakeawayPreview(longSummary);
      expect(preview.isTruncated).toBe(true);
      expect(preview.previewText).toContain("Brew Dr. Kombucha ran 14 retail demos across Texas with 24.5% conversion.");
      expect(preview.previewText).toContain("Shoppers sampled 1,240 cups");
      expect(preview.previewText).not.toContain("Next week adds 8 scheduled demos");

      const shortSummary =
        "Ran 4 demos across Austin this week. Conversion reached 28.4% across 320 shoppers.";
      const shortPreview = extractExecutiveTakeawayPreview(shortSummary);
      expect(shortPreview.isTruncated).toBe(false);
      expect(shortPreview.previewText).toBe(shortSummary);

      // Render WeeklySummaryCard in Client Home embedded mode -> collapsed takeaway + toggle
      mockUseLazyLoadQuery.mockReturnValue({
        tenantWeeklySummary: {
          weekStart: "2026-11-16",
          weekEnd: "2026-11-22",
          text: longSummary,
          isDraft: false,
          reviewedAt: "2026-11-23T12:00:00Z",
        },
      });

      const clientEmbeddedHtml = renderToStaticMarkup(
        <MemoryRouter>
          <WeeklySummaryCard tenantId="t-1" forClient embeddedInCard />
        </MemoryRouter>,
      );
      expect(clientEmbeddedHtml).toContain('data-testid="weekly-summary-preview"');
      expect(clientEmbeddedHtml).toContain('data-testid="weekly-summary-expand-toggle"');
      expect(clientEmbeddedHtml).toContain("Read full weekly summary");
      expect(clientEmbeddedHtml).not.toContain("Next week adds 8 scheduled demos");

      // Non-embedded staff/standalone mode renders full multi-paragraph summary without collapsing
      const fullHtml = renderToStaticMarkup(
        <MemoryRouter>
          <WeeklySummaryCard tenantId="t-1" forClient={false} />
        </MemoryRouter>,
      );
      expect(fullHtml).not.toContain('data-testid="weekly-summary-expand-toggle"');
      expect(fullHtml).toContain("Next week adds 8 scheduled demos");
    });

    it("orders Client Home Overview in the exact 6-section executive hierarchy", () => {
      const dash = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );

      const overviewStart = dash.indexOf('activeTab === "overview"');
      const reportTabStart = dash.indexOf('activeTab === "program-report"');
      expect(overviewStart).toBeGreaterThan(0);
      expect(reportTabStart).toBeGreaterThan(overviewStart);

      const overviewBlock = dash.slice(overviewStart, reportTabStart);

      const idxTopBar = overviewBlock.indexOf('aria-label="Overview date horizon"');
      const idxAttention = overviewBlock.indexOf('aria-label="Items needing your attention"');
      const idxStage = overviewBlock.indexOf("<ProgramPerformanceStage");
      const idxTakeaway = overviewBlock.indexOf('data-testid="client-home-executive-takeaway-band"');
      const idxSnapshot = overviewBlock.indexOf("<ClientProgramSnapshot");
      const idxWeekly = overviewBlock.indexOf("<WeeklySummaryCard");
      const idxProof = overviewBlock.indexOf("<ClientFieldProofStrip");
      const idxActions = overviewBlock.indexOf('data-testid="client-home-recommended-actions"');
      const idxHappening = overviewBlock.indexOf("<HappeningTodayBanner");
      const idxSignals = overviewBlock.indexOf("<ClientFieldSignalsLedger");
      const idxStoreInsights = overviewBlock.indexOf("<StoreInsightsCards");
      const idxUpcoming = overviewBlock.indexOf('data-testid="client-home-upcoming-and-pacing"');
      const idxWeekAhead = overviewBlock.indexOf("<WeekAheadPanel");
      const idxPacing = overviewBlock.indexOf("<ProgramPacingBar");
      const idxCompactOnboarding = overviewBlock.indexOf("<BrandOnboardingProgressCard");

      expect(idxTopBar).toBeGreaterThan(0);
      expect(idxAttention).toBeGreaterThan(idxTopBar);
      // 2. ProgramPerformanceStage right after Top Bar (before Executive Takeaway)
      expect(idxStage).toBeGreaterThan(idxAttention);
      // 3. Executive Takeaway + Weekly Summary beside Recent Field Photography
      expect(idxTakeaway).toBeGreaterThan(idxStage);
      expect(idxSnapshot).toBeGreaterThan(idxTakeaway);
      expect(idxWeekly).toBeGreaterThan(idxSnapshot);
      expect(idxProof).toBeGreaterThan(idxWeekly);
      // 4. Recommended Actions (HappeningToday + SignalsLedger + StoreInsights)
      expect(idxActions).toBeGreaterThan(idxProof);
      expect(idxHappening).toBeGreaterThan(idxActions);
      expect(idxSignals).toBeGreaterThan(idxHappening);
      expect(idxStoreInsights).toBeGreaterThan(idxSignals);
      // 5. Upcoming Activations & Program Pacing
      expect(idxUpcoming).toBeGreaterThan(idxStoreInsights);
      expect(idxWeekAhead).toBeGreaterThan(idxUpcoming);
      expect(idxPacing).toBeGreaterThan(idxWeekAhead);
      // 6. Compact Onboarding Strip at the bottom once brand has live reporting
      expect(idxCompactOnboarding).toBeGreaterThan(idxPacing);
      expect(overviewBlock.slice(idxCompactOnboarding)).toContain(
        "hasLiveProgram={hasLiveProgram}",
      );

      // And for brand-new workspaces (!hasLiveProgram), onboarding sits prominently before Overview
      const beforeOverview = dash.slice(0, overviewStart);
      expect(beforeOverview).toContain("!hasLiveProgram ?");
      expect(beforeOverview).toContain("<BrandOnboardingProgressCard");
      expect(beforeOverview).toContain("hasLiveProgram={false}");
    });
  });
});
