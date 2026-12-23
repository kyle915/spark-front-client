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
}));

vi.mock("@/components/explain/WhatChangedLine", () => ({
  default: () => <div data-testid="mock-what-changed">Calm brief change line</div>,
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({ isClient: true, isAdmin: false, canToggleRole: false }),
}));

import {
  ProgramPerformanceStage,
  STAGE_KPI_INFO_TIPS,
} from "@/components/charts/ProgramPerformanceStage";
import { buildSalesRowDrilldownHref } from "@/components/charts/programPerformanceHelpers";
import { ClientProgramSnapshot } from "@/components/pages/client-dashboard/ClientProgramSnapshot";
import {
  formatForecastHitDate,
  formatGoalForecastSummary,
  PaceToGoalHeroView,
  resolveGoalPaceStatusMeta,
} from "@/components/insights/PaceToGoalHero";
import { PaceRow } from "@/components/ai/TenantGoalsPanel";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 14 Phase 2 — Track F3: Client Home Waterfalls, Stage Controls & Annual Goal Forecasting", () => {
  beforeEach(() => {
    mockUseLazyLoadQuery.mockReset();
  });

  describe("1. ProgramPerformanceStage waterfall elimination, drill-downs, vs prior toggle & plain-English explainers", () => {
    it("queries byWeek, byState, byStore (with recaps), storeCount & stateCount on both currentBreakdown and priorBreakdown in one round-trip", () => {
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
        expect(block).toContain("storeCount");
        expect(block).toContain("stateCount");
        expect(block).toContain("byWeek");
        expect(block).toContain("weekStart");
        expect(block).toContain("consumers");
        expect(block).toContain("recaps");
        expect(block).toContain("byStore");
        expect(block).toContain("byState");
      }
    });

    it("wires preloaded WeeklyPlot, RankedBarList onRowSelect drill-downs, vs prior toggle, and all 5 infoTips + 3 KpiExplainTriggers", () => {
      const stageSrc = readSrc("src/components/charts/ProgramPerformanceStage.tsx");

      // Eliminates 2nd Relay waterfall on velocity view for non-7d ranges
      expect(stageSrc).toContain("default: m.WeeklyPlot");
      expect(stageSrc).toContain("<WeeklyPlot");
      expect(stageSrc).toContain("breakdown={breakdown ? { byWeek: trend.current } : null}");
      expect(stageSrc).toContain("priorBreakdown={comparePrior && priorBreakdown ? { byWeek: trend.prior } : null}");

      // Rows in the ranked lists open the store, the retailer or the product
      const listsSrc = readSrc("src/components/charts/StageRankedLists.tsx");
      expect(listsSrc).toContain("onRowSelect={(row) =>");
      expect(listsSrc).toContain("buildSalesRowDrilldownHref");

      // Comparing with the prior period sits in the chart's menu, on except for 7 days
      expect(stageSrc).toContain('testId: "stage-compare-prior-toggle"');
      expect(stageSrc).toContain('range !== "7d"');

      // One plain formula per number
      expect(Object.keys(STAGE_KPI_INFO_TIPS)).toEqual([
        "sampled",
        "sold",
        "conversion",
        "activations",
        "avg",
      ]);
      expect(STAGE_KPI_INFO_TIPS.conversion).toBe(
        "Units sold ÷ people or samples counted for conversion on retail and on-premise recaps. Each recap uses the count it recorded. Field events are left out.",
      );

      // KpiExplainTrigger wired for Consumers sampled, Units sold, and Events run
      expect(stageSrc).toContain("KpiExplainTrigger");
      expect(stageSrc).toContain('source("consumers_reached"');
      expect(stageSrc).toContain('source("products_sold"');
      expect(stageSrc).toContain('source("total_engagements"');
    });

    it("builds clean drill-down hrefs for product and retailer bar rows", () => {
      expect(
        buildSalesRowDrilldownHref(
          "products",
          "Severed Lime 12pk",
          "2026-11-01",
          "2026-11-30",
        ),
      ).toBe("/reports/sku-scorecard?sku=Severed%20Lime%2012pk");

      expect(
        buildSalesRowDrilldownHref(
          "retailers",
          "H-E-B",
          "2026-11-01",
          "2026-11-30",
        ),
      ).toBe("/reports?chain=H-E-B&from=2026-11-01&to=2026-11-30");

      expect(
        buildSalesRowDrilldownHref(
          "retailers",
          "Total Wine & More",
          "2026-11-01",
          "2026-11-30",
        ),
      ).toBe("/reports?chain=Total%20Wine%20%26%20More&from=2026-11-01&to=2026-11-30");

      expect(
        buildSalesRowDrilldownHref("products", "   ", "2026-11-01", "2026-11-30"),
      ).toBeNull();
    });

    it("explains every number, and draws six weeks and this one when the page covers 7 days", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentBreakdown: {
          total: 2400,
          recaps: 16,
          events: 15,
          approvedRecaps: 16,
          approvedEvents: 15,
          storeCount: 8,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-11-02", consumers: 1100, recaps: 7, events: 7, approvedRecaps: 7, approvedEvents: 7 },
            { weekStart: "2026-11-09", consumers: 1300, recaps: 9, events: 9, approvedRecaps: 9, approvedEvents: 9 },
          ],
          byStore: [{ label: "H-E-B #12", kind: "named", consumers: 600, recaps: 4, events: 4, approvedRecaps: 4, approvedEvents: 4 }],
          byRetailer: [],
          byState: [{ label: "TX", kind: "named", consumers: 1800, recaps: 12, events: 12, approvedRecaps: 12, approvedEvents: 12 }],
        },
        priorBreakdown: {
          total: 2000,
          recaps: 14,
          events: 13,
          approvedRecaps: 14,
          approvedEvents: 13,
          storeCount: 7,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-10-05", consumers: 950, recaps: 6, events: 6, approvedRecaps: 6, approvedEvents: 6 },
            { weekStart: "2026-10-12", consumers: 1050, recaps: 8, events: 8, approvedRecaps: 8, approvedEvents: 8 },
          ],
          byStore: [],
          byRetailer: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: 520,
          events: 13,
          byWeek: [],
          previousByWeek: [],
          engagements: 2200,
          pct: 23.6,
          previousSold: 410,
          previousEngagements: 1900,
          previousPct: 21.6,
          drySold: 0,
          dryEngagements: 200,
          dryRecaps: 2,
          unpairedDryRecaps: 0,
          recaps: 14,
          previousRecaps: 12,
          sparseNote: null,
          currentLabel: "Nov 2026",
          previousLabel: "Oct 2026",
        },
      });

      const html30d = renderToStaticMarkup(
        <MemoryRouter>
          <ProgramPerformanceStage
            tenantId="tenant-1"
            startDate="2026-11-01"
            endDate="2026-11-30"
            range="30d"
            rangeLabel="Last 30 days"
          />
        </MemoryRouter>,
      );

      expect(html30d).toContain("Consumers sampled per week");
      expect(html30d).toContain('aria-label="Chart values"');
      // One explainer per tile: 3 KpiExplainTriggers and 1 info popover
      expect(html30d.match(/data-testid="fused-kpi-explainer-slot"/g)?.length).toBe(4);
      expect(html30d.match(/data-testid="fused-kpi-info-trigger"/g)?.length).toBe(1);
      // 3 KpiExplainTrigger buttons for Consumers sampled, Units sold, Events run
      expect(html30d).toContain('aria-label="How consumers sampled is counted"');
      expect(html30d).toContain('aria-label="How units sold is counted"');
      expect(html30d).toContain('aria-label="How events run is counted"');

      const html7d = renderToStaticMarkup(
        <MemoryRouter>
          <ProgramPerformanceStage
            tenantId="tenant-1"
            startDate="2026-11-24"
            endDate="2026-11-30"
            range="7d"
            rangeLabel="Last 7 days"
          />
        </MemoryRouter>,
      );
      expect(html7d).toContain("Last 6 weeks and this week");
    });
  });

  describe("2. ClientProgramSnapshot eliminates duplicate queries on Client Home Overview", () => {
    it("guards tenantConversionKpis and tenantRequestsRollup behind @include(if: $includeKpiSnapshot)", () => {
      const querySrc = readSrc("src/api/queries/ClientProgramSnapshotQuery.ts");
      expect(querySrc).toContain("$includeKpiSnapshot: Boolean!");
      const convIdx = querySrc.indexOf("tenantConversionKpis(");
      const rollupIdx = querySrc.indexOf("tenantRequestsRollup(");
      expect(convIdx).toBeGreaterThan(0);
      expect(rollupIdx).toBeGreaterThan(convIdx);
      expect(querySrc.slice(convIdx, rollupIdx)).toContain(
        "@include(if: $includeKpiSnapshot)",
      );
      expect(querySrc.slice(rollupIdx)).toContain(
        "@include(if: $includeKpiSnapshot)",
      );
    });

    it("passes includeKpiSnapshot: false when hideDuplicateKpis is true and keeps Wave 12 calm brief intact", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentDashboard: {
          metrics: {
            totalEvents: 18,
            consumersSampled: 2450,
            purchaseIntent: 82,
            purchaseIntentBase: 1000,
          },
        },
        priorDashboard: {
          metrics: {
            totalEvents: 14,
            consumersSampled: 1900,
            purchaseIntent: 76,
            purchaseIntentBase: 1000,
          },
        },
      });

      const calmHtml = renderToStaticMarkup(
        <MemoryRouter>
          <ClientProgramSnapshot
            tenantId="tenant-1"
            horizon="30d"
            embeddedInCard
            hideDuplicateKpis
          />
        </MemoryRouter>,
      );

      expect(mockUseLazyLoadQuery).toHaveBeenCalledTimes(1);
      expect(mockUseLazyLoadQuery.mock.calls[0]?.[1]).toMatchObject({
        tenantId: "tenant-1",
        includeKpiSnapshot: false,
      });
      expect(calmHtml).toContain('data-testid="client-snapshot-calm-brief"');
      expect(calmHtml).toContain("Purchase intent");
      expect(calmHtml).toContain("82%");
      expect(calmHtml).not.toContain("<dl");
    });

    it("passes includeKpiSnapshot: true and renders full 5-tile KPI strip when standalone", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentDashboard: {
          metrics: {
            totalEvents: 18,
            consumersSampled: 2450,
            purchaseIntent: 82,
            purchaseIntentBase: 1000,
          },
        },
        priorDashboard: {
          metrics: {
            totalEvents: 14,
            consumersSampled: 1900,
            purchaseIntent: 76,
            purchaseIntentBase: 1000,
          },
        },
        tenantConversionKpis: {
          sold: 480,
          engagements: 2000,
          pct: 24.0,
          previousSold: 380,
          previousEngagements: 1800,
          previousPct: 21.1,
          recaps: 16,
          previousRecaps: 12,
        },
        tenantRequestsRollup: {
          byDay: [],
          topRetailers: [],
        },
      });

      const fullHtml = renderToStaticMarkup(
        <MemoryRouter>
          <ClientProgramSnapshot tenantId="tenant-1" />
        </MemoryRouter>,
      );

      expect(mockUseLazyLoadQuery).toHaveBeenCalledTimes(1);
      expect(mockUseLazyLoadQuery.mock.calls[0]?.[1]).toMatchObject({
        tenantId: "tenant-1",
        includeKpiSnapshot: true,
      });
      expect(fullHtml).toContain("<dl");
      expect(fullHtml).toContain("Units sold");
      expect(fullHtml).toContain("480");
      expect(fullHtml).toContain("24.0%");
    });
  });

  describe("3. Annual Goal Forecasting UI (TenantGoalsQuery, TenantGoalsPanel, PaceToGoalHero)", () => {
    it("queries all 10 forecast fields and optional territory variables on TenantGoalsQuery", () => {
      const querySrc = readSrc("src/api/queries/TenantGoalsQuery.ts");
      for (const field of [
        "$states: [String!]",
        "$chains: [String!]",
        "expectedPacePct",
        "paceGapPts",
        "paceStatus",
        "projectedYearEnd",
        "projectedHitDate",
        "remainingNeeded",
        "requiredMonthlyRate",
        "avgPerDemo",
        "estimatedDemosNeeded",
        "scheduledDemosRemaining",
      ]) {
        expect(querySrc).toContain(field);
      }
    });

    it("formats calm status badges, forecast hit dates, and plain-English forecast summaries", () => {
      expect(resolveGoalPaceStatusMeta("met").label).toBe("Met");
      expect(resolveGoalPaceStatusMeta("ahead").label).toBe("Ahead");
      expect(resolveGoalPaceStatusMeta("on_track").label).toBe("On track");
      expect(resolveGoalPaceStatusMeta("at_risk").label).toBe("At risk");
      expect(resolveGoalPaceStatusMeta("behind").label).toBe("Behind");

      expect(formatForecastHitDate("2026-11-18", 2026)).toBe("Nov 18");
      expect(formatForecastHitDate("2027-02-04", 2026)).toBe("Feb 4, 2027");
      expect(formatForecastHitDate(null, 2026)).toBeNull();

      expect(
        formatGoalForecastSummary({
          year: 2026,
          target: 18000,
          current: 12000,
          pacePct: 66.7,
          paceStatus: "on_track",
          projectedYearEnd: 18400,
          projectedHitDate: "2026-11-18",
          requiredMonthlyRate: 1600,
          scheduledDemosRemaining: 0,
        }),
      ).toBe("On track to hit target by Nov 18");

      expect(
        formatGoalForecastSummary({
          year: 2026,
          target: 18000,
          current: 9200,
          pacePct: 51.1,
          paceStatus: "behind",
          projectedYearEnd: 13800,
          projectedHitDate: null,
          requiredMonthlyRate: 2200,
          avgPerDemo: 148.2,
          estimatedDemosNeeded: 14,
          scheduledDemosRemaining: 9,
        }),
      ).toBe("At 148/demo, need ~14 demos to hit target · 9 events scheduled through Dec 31");
    });

    it("renders expected-pace tick mark, calm status badge, forecast summary & compact pills in TenantGoalsPanel PaceRow", () => {
      const onTrackHtml = renderToStaticMarkup(
        <PaceRow
          year={2026}
          item={{
            metric: "consumers_reached",
            label: "Consumers reached",
            target: 18000,
            current: 12000,
            pacePct: 66.7,
            expectedPacePct: 64.0,
            paceGapPts: 2.7,
            paceStatus: "on_track",
            projectedYearEnd: 18400,
            projectedHitDate: "2026-11-18",
            remainingNeeded: 6000,
            requiredMonthlyRate: 1600,
            avgPerDemo: 150,
            estimatedDemosNeeded: 40,
            scheduledDemosRemaining: 12,
          }}
        />,
      );

      expect(onTrackHtml).toContain('data-testid="goal-pace-status-badge"');
      expect(onTrackHtml).toContain("On track");
      expect(onTrackHtml).toContain('data-testid="goal-expected-pace-marker"');
      expect(onTrackHtml).toContain("left:64%");
      expect(onTrackHtml).toContain('data-testid="goal-forecast-summary"');
      expect(onTrackHtml).toContain("On track to hit target by Nov 18 · 12 events scheduled through Dec 31");
      expect(onTrackHtml).toContain('data-testid="goal-projected-pill"');
      expect(onTrackHtml).toContain("Projected: 18,400");
      expect(onTrackHtml).toContain('data-testid="goal-monthly-rate-pill"');
      expect(onTrackHtml).toContain("Need: 1,600/mo");
      // No neon glow box-shadow
      expect(onTrackHtml).not.toContain("0 0 10px");

      const behindHtml = renderToStaticMarkup(
        <PaceRow
          year={2026}
          item={{
            metric: "products_sold",
            label: "Products sold",
            target: 5000,
            current: 2200,
            pacePct: 44.0,
            expectedPacePct: 64.0,
            paceGapPts: -20.0,
            paceStatus: "behind",
            projectedYearEnd: 3400,
            projectedHitDate: null,
            remainingNeeded: 2800,
            requiredMonthlyRate: 700,
            avgPerDemo: 148,
            estimatedDemosNeeded: 19,
            scheduledDemosRemaining: 9,
          }}
        />,
      );

      expect(behindHtml).toContain("Behind");
      expect(behindHtml).toContain(
        "At 148/demo, need ~19 demos to hit target · 9 events scheduled through Dec 31",
      );
      expect(behindHtml).toContain("Projected: 3,400");
      expect(behindHtml).toContain("Need: 700/mo");
    });

    it("renders expected-pace marker, calm status badge, hit-date ETA, required monthly rate & demos needed in PaceToGoalHeroView", () => {
      const heroHtml = renderToStaticMarkup(
        <PaceToGoalHeroView
          year={2026}
          label="Consumers reached"
          current={12000}
          target={18000}
          last7={540}
          expectedPacePct={62.0}
          paceGapPts={4.7}
          paceStatus="on_track"
          projectedYearEnd={18400}
          projectedHitDate="2026-11-18"
          remainingNeeded={6000}
          requiredMonthlyRate={1600}
          avgPerDemo={148}
          estimatedDemosNeeded={41}
          scheduledDemosRemaining={9}
        />,
      );

      expect(heroHtml).toContain('data-pace-bullet-hero="true"');
      expect(heroHtml).toContain('data-year-elapsed-marker="true"');
      expect(heroHtml).toContain('data-testid="goal-expected-pace-marker"');
      expect(heroHtml).toContain("Year elapsed · 62%");
      expect(heroHtml).toContain('data-testid="goal-pace-status-badge"');
      expect(heroHtml).toContain("On track");
      expect(heroHtml).toContain('data-testid="goal-forecast-summary"');
      expect(heroHtml).toContain("On track to hit target by Nov 18 · 9 events scheduled through Dec 31");
      expect(heroHtml).toContain("Projected: 18,400");
      expect(heroHtml).toContain("Need: 1,600/mo");

      const riskHeroHtml = renderToStaticMarkup(
        <PaceToGoalHeroView
          year={2026}
          label="Consumers reached"
          current={8400}
          target={18000}
          expectedPacePct={62.0}
          paceGapPts={-15.3}
          paceStatus="at_risk"
          projectedYearEnd={13500}
          projectedHitDate={null}
          remainingNeeded={9600}
          requiredMonthlyRate={2400}
          avgPerDemo={148}
          estimatedDemosNeeded={65}
          scheduledDemosRemaining={9}
        />,
      );

      expect(riskHeroHtml).toContain("At risk");
      expect(riskHeroHtml).toContain(
        "At 148/demo, need ~65 demos to hit target · 9 events scheduled through Dec 31",
      );
      expect(riskHeroHtml).toContain("Projected: 13,500");
      expect(riskHeroHtml).toContain("Need: 2,400/mo");
    });
  });
});
