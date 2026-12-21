import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { computeInlineSparklineGeometry } from "@/components/charts/fusedKpiTabs";
import { MiniSparkline } from "@/motion/StudioKpiCard";
import {
  buildStageAskSparkQuestion,
  computeWeeklyBenchmarkSummary,
  ProgramPerformanceStage,
} from "@/components/charts/ProgramPerformanceStage";
import { buildScorecardRange } from "@/components/pages/reports/skuScorecardHelpers";
import { computeSnapshotHorizon } from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import { computeInclusiveTrailingWindow } from "@/components/pages/reports/programReportHelpers";
import { ASK_SPARK_EVENT, dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import {
  normalizeSharedPeriod,
  periodToClientHorizon,
  periodToPilotPeriodKey,
  periodToScorecardRangeKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function inclusiveDayCount(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ey, em, ed] = endYmd.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

describe("Wave 17 Track A — KPI Sparklines, Shared Period Sync & Ask Spark", () => {
  beforeEach(() => {
    mockUseLazyLoadQuery.mockReset();
    useReportingPeriodStore.getState().clearPeriod();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("1. Shared reportingPeriodStore helpers & sessionStorage sync", () => {
    it("normalizes and maps shared reporting periods across Home, SKU Scorecard, and Pilot reports", () => {
      expect(normalizeSharedPeriod("30")).toBe("30d");
      expect(normalizeSharedPeriod("30d")).toBe("30d");
      expect(normalizeSharedPeriod("90")).toBe("90d");
      expect(normalizeSharedPeriod("QTD")).toBe("90d");
      expect(normalizeSharedPeriod("180")).toBe("180d");
      expect(normalizeSharedPeriod("YTD")).toBe("ytd");
      expect(normalizeSharedPeriod("custom")).toBeNull();
      expect(normalizeSharedPeriod(null)).toBeNull();

      expect(periodToClientHorizon("30d")).toBe("30d");
      expect(periodToClientHorizon("90d")).toBe("90d");
      expect(periodToClientHorizon("180d")).toBe("90d");
      expect(periodToClientHorizon("ytd")).toBe("ytd");
      expect(periodToClientHorizon(null)).toBe("30d");

      expect(periodToScorecardRangeKey("30d")).toBe("30");
      expect(periodToScorecardRangeKey("90d")).toBe("90");
      expect(periodToScorecardRangeKey("180d")).toBe("180");
      expect(periodToScorecardRangeKey("ytd")).toBe("ytd");
      expect(periodToScorecardRangeKey(null)).toBe("90");
      expect(periodToScorecardRangeKey(undefined, "30")).toBe("30");

      expect(periodToPilotPeriodKey("30d")).toBe("30d");
      expect(periodToPilotPeriodKey("180d")).toBe("180d");
      expect(periodToPilotPeriodKey(null)).toBe("90d");
    });

    it("persists setPeriod and removes clearPeriod in window.sessionStorage", () => {
      const storeMap = new Map<string, string>();
      vi.stubGlobal("window", {
        sessionStorage: {
          getItem: (k: string) => storeMap.get(k) ?? null,
          setItem: (k: string, v: string) => {
            storeMap.set(k, v);
          },
          removeItem: (k: string) => {
            storeMap.delete(k);
          },
        },
      });

      useReportingPeriodStore.getState().setPeriod("90d");
      expect(useReportingPeriodStore.getState().period).toBe("90d");
      expect(storeMap.get("spark:reporting-period:v1")).toBe("90d");

      useReportingPeriodStore.getState().setPeriod("ytd");
      expect(useReportingPeriodStore.getState().period).toBe("ytd");
      expect(storeMap.get("spark:reporting-period:v1")).toBe("ytd");

      useReportingPeriodStore.getState().clearPeriod();
      expect(useReportingPeriodStore.getState().period).toBeNull();
      expect(storeMap.has("spark:reporting-period:v1")).toBe(false);
    });
  });

  describe("2. Inclusive calendar-day math in buildScorecardRange", () => {
    it("spans exact inclusive calendar dates for 30, 90, and 180 days matching Home and Reports", () => {
      const ref = new Date(2026, 10, 28, 15, 0, 0); // Nov 28, 2026

      const r30 = buildScorecardRange("30", "", "", ref);
      expect(r30).toEqual({
        startDate: "2026-10-30",
        endDate: "2026-11-28",
        label: "Last 30 days",
      });
      expect(inclusiveDayCount(r30.startDate, r30.endDate)).toBe(30);
      expect(r30.startDate).toBe(computeSnapshotHorizon("30d", ref).startDate);
      expect(r30.startDate).toBe(computeInclusiveTrailingWindow(30, ref).startDate);

      const r90 = buildScorecardRange("90", "", "", ref);
      expect(r90).toEqual({
        startDate: "2026-08-31",
        endDate: "2026-11-28",
        label: "Last 90 days",
      });
      expect(inclusiveDayCount(r90.startDate, r90.endDate)).toBe(90);
      expect(r90.startDate).toBe(computeSnapshotHorizon("90d", ref).startDate);
      expect(r90.startDate).toBe(computeInclusiveTrailingWindow(90, ref).startDate);

      const r180 = buildScorecardRange("180", "", "", ref);
      expect(inclusiveDayCount(r180.startDate, r180.endDate)).toBe(180);
      expect(r180.endDate).toBe("2026-11-28");

      // Year-boundary check: Jan 10, 2026 -> 30 inclusive days = Dec 12, 2025..Jan 10, 2026
      const jan10 = new Date(2026, 0, 10);
      const crossYear = buildScorecardRange("30", "", "", jan10);
      expect(crossYear.startDate).toBe("2025-12-12");
      expect(crossYear.endDate).toBe("2026-01-10");
      expect(inclusiveDayCount(crossYear.startDate, crossYear.endDate)).toBe(30);
    });
  });

  describe("3. FusedKpiHeaderBand inline trend sparklines", () => {
    it("computes sparkline geometry cleanly and rejects <2 points or all-zero series", () => {
      expect(computeInlineSparklineGeometry(null)).toBeNull();
      expect(computeInlineSparklineGeometry(undefined)).toBeNull();
      expect(computeInlineSparklineGeometry([])).toBeNull();
      expect(computeInlineSparklineGeometry([120])).toBeNull();
      expect(computeInlineSparklineGeometry([0, 0, 0])).toBeNull();

      const up = computeInlineSparklineGeometry([100, 150, 220]);
      expect(up).not.toBeNull();
      expect(up?.trendingUp).toBe(true);
      expect(up?.points.split(" ")).toHaveLength(3);
      expect(up?.lastPoint.x).toBe(53.5);
      expect(up?.lastPoint.y).toBe(2.5);

      const down = computeInlineSparklineGeometry([220, 180, 120]);
      expect(down?.trendingUp).toBe(false);

      const flat = computeInlineSparklineGeometry([50, 50, 50]);
      expect(flat?.trendingUp).toBe(false);
    });

    it("renders zero inline SVG sparklines inside FusedKpiHeaderBand even when sparkline arrays are supplied", () => {
      const html = renderToStaticMarkup(
        <FusedKpiHeaderBand
          activeKey="sampled"
          onSelect={() => {}}
          items={[
            {
              key: "sampled",
              label: "Consumers sampled",
              figure: "1,240",
              sparkline: [200, 310, 350, 380],
            },
            {
              key: "activations",
              label: "Events run",
              figure: "14",
              sparkline: [5, 4, 3, 2],
            },
            {
              key: "avg",
              label: "Avg / event",
              figure: "88",
              sparkline: [88],
            },
            {
              key: "sold",
              label: "Units sold",
              figure: "0",
              sparkline: [0, 0, 0],
            },
            {
              key: "conversion",
              label: "Conversion %",
              figure: "—",
            },
          ]}
        />,
      );

      expect(html).not.toContain('data-testid="fused-kpi-sparkline"');
      expect(html).not.toContain("<svg");
      expect(html).not.toContain("<polyline");
      expect(html).not.toContain("linearGradient");
      expect(
        renderToStaticMarkup(<MiniSparkline points={[10, 20, 30]} tone="positive" />),
      ).toBe("");
    });
  });

  describe("4. ProgramPerformanceStage sparklines, Benchmark toggle & Ask Spark trigger", () => {
    it("builds tailored Ask Spark questions per KPI tab with optional territory scope", () => {
      const qConv = buildStageAskSparkQuestion({
        activeKpi: "conversion",
        startDate: "2026-10-30",
        endDate: "2026-11-28",
        territoryLabel: "TX · Whole Foods",
      });
      expect(qConv).toContain("sample-to-sale conversion");
      expect(qConv).toContain("2026-10-30 to 2026-11-28");
      expect(qConv).toContain("in TX · Whole Foods");

      const qSampled = buildStageAskSparkQuestion({
        activeKpi: "sampled",
        startDate: "2026-10-30",
        endDate: "2026-11-28",
      });
      expect(qSampled).toContain("consumers sampled");
      expect(qSampled).not.toContain(" in ");

      const qSold = buildStageAskSparkQuestion({
        activeKpi: "sold",
        startDate: "2026-10-30",
        endDate: "2026-11-28",
      });
      expect(qSold).toContain("units sold");

      const qAct = buildStageAskSparkQuestion({
        activeKpi: "activations",
        startDate: "2026-10-30",
        endDate: "2026-11-28",
      });
      expect(qAct).toContain("events run");

      const qAvg = buildStageAskSparkQuestion({
        activeKpi: "avg",
        startDate: "2026-10-30",
        endDate: "2026-11-28",
      });
      expect(qAvg).toContain("average consumers sampled per event");
    });

    it("computes period weekly benchmark stats across sampled, activations, and avg", () => {
      const byWeek = [
        { weekStart: "2026-11-02", consumers: 300, recaps: 4 },
        { weekStart: "2026-11-09", consumers: 450, recaps: 5 },
        { weekStart: "2026-11-16", consumers: 600, recaps: 6 },
      ];
      const priorByWeek = [
        { weekStart: "2026-10-05", consumers: 250, recaps: 3 },
        { weekStart: "2026-10-12", consumers: 350, recaps: 5 },
      ];

      const sampledBench = computeWeeklyBenchmarkSummary(
        byWeek,
        "sampled",
        priorByWeek,
      );
      expect(sampledBench).toMatchObject({
        avg: 450,
        peak: 600,
        aboveAvgCount: 2,
        totalWeeks: 3,
        priorAvg: 300,
        unitLabel: "sampled / wk",
      });
      expect(sampledBench?.noteText).toContain("Period benchmark: 450 sampled / wk");

      const actBench = computeWeeklyBenchmarkSummary(byWeek, "activations");
      expect(actBench).toMatchObject({
        avg: 5,
        peak: 6,
        aboveAvgCount: 2,
        totalWeeks: 3,
        priorAvg: null,
        unitLabel: "recaps / wk",
      });

      const avgBench = computeWeeklyBenchmarkSummary(byWeek, "avg");
      // 300/4=75, 450/5=90, 600/6=100 -> avg 88, peak 100
      expect(avgBench).toMatchObject({
        avg: 88,
        peak: 100,
        aboveAvgCount: 2,
        totalWeeks: 3,
        unitLabel: "sampled / event",
      });

      expect(computeWeeklyBenchmarkSummary([], "sampled")).toBeNull();
      expect(
        computeWeeklyBenchmarkSummary(
          [{ consumers: 0, recaps: 0 }],
          "sampled",
        ),
      ).toBeNull();

      // Excludes the in-progress current week from avg, peak, aboveAvgCount, and totalWeeks.
      const wed = new Date(2026, 10, 18); // Wednesday Nov 18, 2026 -> Monday Nov 16 is in progress
      const excludingCurrent = computeWeeklyBenchmarkSummary(
        byWeek,
        "sampled",
        priorByWeek,
        wed,
      );
      expect(excludingCurrent).toMatchObject({
        avg: 375,
        peak: 450,
        aboveAvgCount: 1,
        totalWeeks: 2,
        priorAvg: 300,
        unitLabel: "sampled / wk",
      });
      expect(excludingCurrent?.noteText).toContain(
        "Period benchmark: 375 sampled / wk (1 of 2 weeks at or above avg · Peak 450",
      );
      expect(
        computeWeeklyBenchmarkSummary(
          [{ weekStart: "2026-11-16", consumers: 90, recaps: 1 }],
          "sampled",
          undefined,
          wed,
        ),
      ).toBeNull();
    });

    it("renders ProgramPerformanceStage cleanly with zero inline KPI sparklines, Ask Spark button, and Benchmark toggle", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        currentBreakdown: {
          total: 1350,
          recaps: 15,
          events: 14,
          storeCount: 9,
          stateCount: 3,
          byWeek: [
            { weekStart: "2026-11-02", consumers: 300, recaps: 4 },
            { weekStart: "2026-11-09", consumers: 450, recaps: 5 },
            { weekStart: "2026-11-16", consumers: 600, recaps: 6 },
          ],
          byStore: [{ label: "H-E-B #12", kind: "named", consumers: 400, recaps: 4 }],
          byState: [{ label: "TX", kind: "named", consumers: 1350, recaps: 15 }],
        },
        priorBreakdown: {
          total: 900,
          recaps: 12,
          events: 12,
          storeCount: 7,
          stateCount: 2,
          byWeek: [
            { weekStart: "2026-10-05", consumers: 400, recaps: 6 },
            { weekStart: "2026-10-12", consumers: 500, recaps: 6 },
          ],
          byStore: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: 380,
          engagements: 1350,
          pct: 28.1,
          previousSold: 250,
          previousEngagements: 900,
          previousPct: 27.8,
          drySold: 0,
          dryEngagements: 0,
          dryRecaps: 0,
          unpairedDryRecaps: 0,
          recaps: 15,
          previousRecaps: 12,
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
          />
        </MemoryRouter>,
      );

      // Zero inline sparklines inside KPI header band per DESIGN.md
      expect(html).not.toContain('data-testid="fused-kpi-sparkline"');
      expect(html).toContain('data-testid="stage-ask-spark-btn"');
      expect(html).toContain("Ask Spark");
      expect(html).toContain('data-testid="stage-benchmark-toggle"');
      expect(html).toContain("Benchmark");
    });

    it("dispatches ASK_SPARK_EVENT via dispatchOpenAskSpark and wires stage + dashboard cleanly without Sparkles", () => {
      const dispatched: Array<{ type: string; detail: unknown }> = [];
      vi.stubGlobal("window", {
        dispatchEvent: (ev: { type: string; detail?: unknown }) => {
          dispatched.push({ type: ev.type, detail: ev.detail });
          return true;
        },
      });

      dispatchOpenAskSpark({
        tenantId: "tenant-1",
        question: buildStageAskSparkQuestion({
          activeKpi: "conversion",
          startDate: "2026-10-30",
          endDate: "2026-11-28",
        }),
      });
      expect(dispatched).toHaveLength(1);
      expect(dispatched[0].type).toBe(ASK_SPARK_EVENT);
      expect(dispatched[0].detail).toEqual({
        tenantId: "tenant-1",
        question:
          "Why did sample-to-sale conversion perform the way it did from 2026-10-30 to 2026-11-28, and which stores or SKUs drove it?",
      });

      const stageSrc = readSrc("src/components/charts/ProgramPerformanceStage.tsx");
      expect(stageSrc).toContain("dispatchOpenAskSpark");
      expect(stageSrc).toContain('data-testid="stage-ask-spark-btn"');
      expect(stageSrc).toContain('data-testid="stage-benchmark-toggle"');
      expect(stageSrc).toContain("MessageSquare");
      expect(stageSrc).toContain("Target");
      expect(stageSrc).not.toContain("sparkline: weeklySparklines");
      expect(stageSrc).not.toMatch(/\bSparkles\b/);

      const bandSrc = readSrc("src/components/charts/FusedKpiHeaderBand.tsx");
      expect(bandSrc).not.toContain('data-testid="fused-kpi-sparkline"');
      expect(bandSrc).not.toContain("KpiTrendSparkline");
      expect(bandSrc).not.toContain("MiniSparkline");
      expect(bandSrc).not.toMatch(/\bSparkles\b/);

      const dashSrc = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );
      expect(dashSrc).toContain("useReportingPeriodStore");
      expect(dashSrc).toContain("periodToClientHorizon");
      expect(dashSrc).toContain("useReportingPeriodStore.getState().setPeriod(next)");
      expect(dashSrc).toContain(
        "sticky top-0 z-20 spark-sticky-horizon py-2",
      );
      expect(dashSrc).toContain('aria-label="Overview date horizon"');
      expect(dashSrc).not.toMatch(/\bSparkles\b/);
    });
  });
});
