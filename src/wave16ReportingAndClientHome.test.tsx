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
  ProgramPerformanceStage,
  resolveDistinctEventCount,
} from "@/components/charts/ProgramPerformanceStage";
import { conversionBasePhrase } from "@/components/charts/programPerformanceHelpers";
import { computeSnapshotHorizon } from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import {
  computeProgramWindow,
  periodFromKey,
} from "@/components/pages/dashboard-event/programPeriod";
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

  describe("1. Distinct events with an approved recap in ProgramPerformanceStage", () => {
    it("queries both event counts on this period and the prior one", () => {
      const querySrc = readSrc("src/api/queries/ProgramPerformanceStageQuery.ts");
      const currentIdx = querySrc.indexOf("currentBreakdown:");
      const priorIdx = querySrc.indexOf("priorBreakdown:");
      const convIdx = querySrc.indexOf("tenantConversionKpis(");
      expect(currentIdx).toBeGreaterThan(0);
      expect(priorIdx).toBeGreaterThan(currentIdx);
      expect(convIdx).toBeGreaterThan(priorIdx);

      const currentBlock = querySrc.slice(currentIdx, priorIdx);
      const priorBlock = querySrc.slice(priorIdx, convIdx);
      for (const block of [currentBlock, priorBlock]) {
        expect(block).toMatch(/\bevents\b/);
        expect(block).toMatch(/\bapprovedEvents\b/);
        expect(block).toMatch(/\bapprovedRecaps\b/);
      }
    });

    it("resolves distinct event counts without letting multiple recaps inflate Events run", () => {
      expect(resolveDistinctEventCount({ approvedEvents: 12 })).toBe(12);
      expect(resolveDistinctEventCount({ approvedEvents: 0 })).toBe(0);
      // Never falls back to recaps: those are a different count.
      expect(resolveDistinctEventCount({ approvedEvents: null })).toBe(0);
      expect(resolveDistinctEventCount(null)).toBe(0);
    });

    it("prints events with an approved recap, and divides by the ones with a count", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentBreakdown: {
          total: 835,
          recaps: 12,
          events: 9,
          approvedRecaps: 13,
          approvedEvents: 10,
          storeCount: 8,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-11-02", consumers: 410, recaps: 6, events: 6, approvedRecaps: 6, approvedEvents: 6 },
            { weekStart: "2026-11-09", consumers: 425, recaps: 6, events: 6, approvedRecaps: 6, approvedEvents: 6 },
          ],
          byStore: [{ label: "H-E-B #12", kind: "named", consumers: 320, recaps: 4, events: 3, approvedRecaps: 4, approvedEvents: 3 }],
          byRetailer: [],
          byState: [{ label: "TX", kind: "named", consumers: 835, recaps: 12, events: 9, approvedRecaps: 13, approvedEvents: 10 }],
        },
        priorBreakdown: {
          total: 600,
          recaps: 10,
          events: 7,
          approvedRecaps: 11,
          approvedEvents: 8,
          storeCount: 6,
          stateCount: 2,
          byWeek: [
            { weekStart: "2026-10-05", consumers: 300, recaps: 5, events: 5, approvedRecaps: 5, approvedEvents: 5 },
            { weekStart: "2026-10-12", consumers: 300, recaps: 5, events: 5, approvedRecaps: 5, approvedEvents: 5 },
          ],
          byStore: [],
          byRetailer: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: 674,
          events: 9,
          byWeek: [],
          previousByWeek: [],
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
              asked: "of 1,000 people sampled where an answer was recorded",
              priorText: "from 76%",
            }}
          />
        </MemoryRouter>,
      );

      // Events run is the 10 events with an approved recap, not the 9 with a sampled count
      expect(html).toContain("across 13 approved recaps");
      expect(html).toContain("from 12 of 13 approved recaps");
      // 10 against 8 is +25%; the sampled base (9 against 7) would say +29%
      expect(html).toContain("+25%");
      expect(html).not.toContain("+29%");
      // Units per demo divides by the 9 events counted for sales: 674 / 9
      expect(html).toContain("75 per demo");
      expect(html).not.toContain("Avg / event");
      // The percent stands beside the two counts it is made from
      expect(html).toContain('data-testid="conversion-eligible-base-note"');
      expect(html).toContain("674 sold of 785 counted for conversion");
      // Purchase Intent surfaced cleanly in the top header strip without altering the 4 KPI tabs
      expect(html).toContain('data-testid="stage-purchase-intent-badge"');
      expect(html).toContain("Purchase intent");
      expect(html).toContain("82%");
      expect(html).toContain("of 1,000 people sampled where an answer was recorded");
      expect(html).not.toContain("asked");
      expect(html.match(/data-testid="fused-kpi-explainer-slot"/g)?.length).toBe(4);
      expect(html.match(/data-testid="fused-kpi-info-trigger"/g)?.length).toBe(1);
    });
  });

  describe("2. Inclusive calendar-day date math across Home, Performance, Program Report & Prefetch", () => {
    it("aligns 30d (exact 30 dates) and 90d (exact 90 dates) identically everywhere", () => {
      const ref = new Date(2026, 10, 28, 15, 30, 0); // Nov 28, 2026

      // 30d -> 2026-10-30 through 2026-11-28 (30 inclusive dates)
      const home30 = computeSnapshotHorizon("30d", ref);
      const perf30 = computeProgramWindow(periodFromKey("30d"), ref);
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
      const perf90 = computeProgramWindow(periodFromKey("90d"), ref);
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
      const perf7 = computeProgramWindow(periodFromKey("7d"), ref);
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
    it("maps shared Client Home horizons cleanly to ProgramReportBody ranges", () => {
      expect(mapHorizonToReportRangeKey("30d")).toBe("30");
      expect(mapHorizonToReportRangeKey("90d")).toBe("90");
      expect(mapHorizonToReportRangeKey("ytd")).toBe("ytd");
      expect(mapHorizonToReportRangeKey(undefined)).toBeNull();
    });

    it("passes the picked dates from the shared page into ProgramReportBody", () => {
      const dash = readSrc(
        "src/components/pages/dashboard-event/ProgramDashboard.tsx",
      );
      expect(dash).not.toContain('label: "Performance"');
      expect(dash).toMatch(
        /<ProgramReportBody\s+embedded\s+initialRange=\{period\.horizon\}\s+fixedWindow=\{reportWindow\}/,
      );

      const reports = readSrc("src/components/pages/reports/SparkReports.tsx");
      expect(reports).toContain("initialRange?: SharedReportHorizon");
      expect(reports).toContain("mapHorizonToReportRangeKey(initialRange)");
      expect(reports).toContain("explicitUrlRange");
    });
  });

  describe("4. Eligible conversion population clarity beside Conversion %", () => {
    it("says what the percent is made from, in one phrase", () => {
      expect(conversionBasePhrase(701, 3393)).toBe("701 sold of 3,393 counted for conversion");
    });

    it("keeps the base beside the percent on the stage, and in SparkReports", () => {
      const stageSrc = readSrc("src/components/charts/ProgramPerformanceStage.tsx");
      expect(stageSrc).toContain('data-testid="conversion-eligible-base-note"');

      const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
      expect(reportsSrc).toContain("soldOfCounted(sold, sampled)");
      expect(reportsSrc).toContain("infoTip={CONVERSION_TIP}");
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

    it("runs one page in one order: dates, needs you, today, summary, chart, goal, repeat visits, photos, coming up, report, staff only", () => {
      const dash = readSrc(
        "src/components/pages/dashboard-event/ProgramDashboard.tsx",
      );
      const results = dash.slice(
        dash.indexOf("const stage = ("),
        dash.indexOf("const presentRange = ("),
      );
      const page = dash.slice(dash.lastIndexOf("return ("));
      const inOrder = (src: string, marks: string[]) => {
        const at = marks.map((mark) => src.indexOf(mark));
        expect(at.every((i) => i > 0), marks[at.indexOf(-1)]).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
      };

      inOrder(results, [
        'data-testid="client-home-plain-summary"',
        "<ProgramPerformanceStage",
        "<ClientFieldProofStrip",
        "<PaceToGoalHero",
        "<RepeatVisitLine",
        "{nothingYet ? null : comingUp}",
      ]);
      // With no approved event in the dates, what is booked leads instead.
      inOrder(results, ["{nothingYet ? comingUp : null}", 'data-testid="client-home-plain-summary"']);
      inOrder(page, [
        'aria-label="Overview date horizon"',
        "{needsYou(context)}",
        "{today?.(context)}",
        "{stage}",
        'id="client-program-report"',
        "staffOnly(context)",
      ]);

      const client = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );
      expect(client).toContain('data-testid="client-home-needs-decision"');
      for (const src of [dash, client]) {
        expect(src).not.toContain("ClientRecommendedActionsWorkbench");
        expect(src).not.toContain("BrandOnboardingProgressCard");
        expect(src).not.toContain("<WeeklySummaryCard");
        expect(src).not.toContain("ProgramPacingBar");
        expect(src).not.toContain("HappeningTodayBanner");
      }
      expect(client).not.toContain("counts.recapsDue");
    });
  });
});
