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
  buildSalesRowDrilldownHref,
  ProgramPerformanceStage,
  STAGE_KPI_INFO_TIPS,
} from "@/components/charts/ProgramPerformanceStage";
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
      expect(stageSrc).toContain("breakdown={breakdown}");
      expect(stageSrc).toContain("priorBreakdown={comparePrior ? priorBreakdown : null}");

      // Bar drill-downs on RankedBarList in SalesAndConversionStageBody
      expect(stageSrc).toContain("onRowSelect={(row) =>");
      expect(stageSrc).toContain("buildSalesRowDrilldownHref");
      expect(stageSrc).toContain("/reports/sku-scorecard?sku=");
      expect(stageSrc).toContain("/reports?chain=");

      // Explicit vs prior toggle pill defaulting to range !== "7d"
      expect(stageSrc).toContain('data-testid="stage-compare-prior-toggle"');
      expect(stageSrc).toContain('range !== "7d"');

      // Plain-English formula infoTips on all 5 KPI tabs + dry/festival note on Conversion %
      expect(Object.keys(STAGE_KPI_INFO_TIPS)).toEqual([
        "sampled",
        "sold",
        "conversion",
        "activations",
        "avg",
      ]);
      expect(STAGE_KPI_INFO_TIPS.conversion.toLowerCase()).toContain("dry");
      expect(STAGE_KPI_INFO_TIPS.conversion.toLowerCase()).toContain("festival");

      // KpiExplainTrigger wired for Consumers sampled, Units sold, and Events run
      expect(stageSrc).toContain("KpiExplainTrigger");
      expect(stageSrc).toContain('metric="consumers_reached"');
      expect(stageSrc).toContain('metric="products_sold"');
      expect(stageSrc).toContain('metric="total_engagements"');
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
          "H-E-B — South Congress",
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

    it("renders vs prior toggle (pressed for 30d, unpressed for 7d), all 5 info triggers, and 3 KpiExplainTriggers", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentBreakdown: {
          total: 2400,
          recaps: 16,
          storeCount: 8,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-11-02", consumers: 1100, recaps: 7 },
            { weekStart: "2026-11-09", consumers: 1300, recaps: 9 },
          ],
          byStore: [{ label: "H-E-B #12", kind: "named", consumers: 600, recaps: 4 }],
          byState: [{ label: "TX", kind: "named", consumers: 1800, recaps: 12 }],
        },
        priorBreakdown: {
          total: 2000,
          recaps: 14,
          storeCount: 7,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-10-05", consumers: 950, recaps: 6 },
            { weekStart: "2026-10-12", consumers: 1050, recaps: 8 },
          ],
          byStore: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: 520,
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

      expect(html30d).toContain('data-testid="stage-compare-prior-toggle"');
      expect(html30d).toContain('aria-pressed="true"');
      expect(html30d).toContain("vs prior");
      // 5 KPI explainer slots (1 clean icon per tile: 3 KpiExplainTriggers + 2 info popovers)
      expect(html30d.match(/data-testid="fused-kpi-explainer-slot"/g)?.length).toBe(5);
      expect(html30d.match(/data-testid="fused-kpi-info-trigger"/g)?.length).toBe(2);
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
      expect(html7d).toContain('data-testid="stage-compare-prior-toggle"');
      expect(html7d).toContain('aria-pressed="false"');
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
      expect(fullHtml).toContain("24%");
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
      ).toBe("On track for 100% by Nov 18");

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
      ).toBe("At 148/demo, need ~14 demos to hit target · 9 scheduled");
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
      expect(onTrackHtml).toContain("On track for 100% by Nov 18 · 12 scheduled");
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
        "At 148/demo, need ~19 demos to hit target · 9 scheduled",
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
      expect(heroHtml).toContain("On track for 100% by Nov 18 · 9 scheduled");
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
        "At 148/demo, need ~65 demos to hit target · 9 scheduled",
      );
      expect(riskHeroHtml).toContain("Projected: 13,500");
      expect(riskHeroHtml).toContain("Need: 2,400/mo");
    });
  });
});
