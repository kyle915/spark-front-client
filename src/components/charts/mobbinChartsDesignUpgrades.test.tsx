import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { FusedKpiHeaderBand } from "./FusedKpiHeaderBand";
import { computeMonthlyConversionSeries } from "./fusedKpiTabs";
import {
  aggregateSkuSalesBreakdown,
  formatFriendlyDateRange,
  formatPriorLegendLabel,
} from "./programPerformanceHelpers";
import { ChartHoverCard } from "./ChartHoverCard";
import { RankedBarList, RankedBarModeToggle } from "./RankedBarList";
import { computeRankedBarItems } from "./rankedBarListMath";
import { CompetitorMentionsView } from "./CommentInsights";
import { PaceToGoalHeroView } from "@/components/insights/PaceToGoalHero";
import { FunnelConversionStrip } from "@/components/insights/FunnelConversionStrip";
import {
  computeBulletGoalMetrics,
  conversionSteps,
  computeStackedMixSegments,
} from "@/components/insights/pacingAndFunnelMath";
import { ActivationBreakdownView } from "@/components/pages/dashboard-event/ActivationBreakdown";
import {
  SkuComparisonMatrix,
  SkuScorecardTable,
} from "@/components/pages/reports/SkuScorecardPage";
import { EfficiencyTable } from "@/components/pages/reports/FieldEfficiencySection";
import {
  computeEfficiencyTableFooter,
  computeMicroBarPct,
  computeNumericRange,
  computeRateTintAlpha,
  computeSkuTableFooter,
  rateCellTintStyle,
} from "@/components/pages/reports/tableMagnitudeMath";
import {
  computeDeckWinners,
  type SkuScorecardItemLike,
} from "@/components/pages/reports/skuScorecardHelpers";
import {
  buildHoverComparisonCardData,
  colorWithAlpha,
  computeChartDistributionStats,
  lineSeries,
  verticalAreaGradient,
} from "@/lib/sparkChart";
import ChartBlock from "./ChartBlock";
import { ChannelComparisonStrip } from "./ProgramPerformanceStage";
import {
  findProvisionalWeekIndex,
  weeksWindowWithCurrent,
} from "@/lib/consumerBreakdown";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "../..");
const readSrc = (rel: string) => readFileSync(join(srcRoot, rel), "utf8");

describe("1. Fused KPI metric tab header band & unified date range", () => {
  it("renders all 5 clickable KPI tabs with tabular figures and deltas without header sparkline clutter", () => {
    const html = renderToStaticMarkup(
      <FusedKpiHeaderBand
        activeKey="sampled"
        onSelect={() => {}}
        items={[
          {
            key: "sampled",
            label: "Consumers sampled",
            figure: "10,782",
            delta: { direction: "up", label: "+24%", sublabel: "vs prior 30d" },
            sparkline: [200, 310, 480],
          },
          {
            key: "sold",
            label: "Units sold",
            figure: "1,150",
            delta: { direction: "up", label: "+11%" },
          },
          {
            key: "conversion",
            label: "Conversion %",
            figure: "20.4%",
            delta: { direction: "down", label: "-1.8 pts" },
          },
          {
            key: "activations",
            label: "Events run",
            figure: "18",
          },
          {
            key: "avg",
            label: "Avg / event",
            figure: "599",
          },
        ]}
      />,
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain("Consumers sampled");
    expect(html).toContain("Units sold");
    expect(html).toContain("Conversion %");
    expect(html).toContain("Events run");
    expect(html).toContain("Avg / event");
    expect(html).toContain("10,782");
    expect(html).toContain("+24%");
    expect(html).not.toContain('data-testid="fused-kpi-sparkline"');
    expect(html).not.toContain("<polyline");
    expect(html).not.toContain("linearGradient");
    expect(html).not.toContain("truncate");
    const bandSrc = readSrc("components/charts/FusedKpiHeaderBand.tsx");
    expect(bandSrc).not.toContain("MiniSparkline");
    expect(bandSrc).not.toContain("KpiTrendSparkline");
    expect(bandSrc).not.toContain('data-testid="fused-kpi-sparkline"');
  });

  it("derives monthly conversion series safely and mounts one ProgramPerformanceStage for the Admin & Client dashboards", () => {
    const conv = computeMonthlyConversionSeries([
      { month: "Jan", consumersSampled: 200, unitsSold: 50 },
      { month: "Feb", consumersSampled: 0, unitsSold: 0 },
      { month: "Mar", consumersSampled: 400, unitsSold: 120 },
    ]);
    expect(conv.values).toEqual([25, null, 30]);
    expect(conv.hasData).toBe(true);

    const stageSrc = readSrc("components/charts/ProgramPerformanceStage.tsx");
    expect(stageSrc).toContain("FusedKpiHeaderBand");
    expect(stageSrc).toContain("<StageRankedLists");
    expect(readSrc("components/charts/StageRankedLists.tsx")).toContain(
      "TenantSkuScorecardQuery",
    );

    const dashSrc = readSrc("components/pages/dashboard-event/ProgramDashboard.tsx");
    expect(dashSrc.match(/<ProgramPerformanceStage/g)).toHaveLength(1);
    for (const rel of [
      "components/pages/dashboard-event/DashboardEvent.tsx",
      "components/pages/client-dashboard/SparkClientDashboard.tsx",
    ]) {
      expect(readSrc(rel), rel).toContain("<ProgramDashboard");
      expect(readSrc(rel), rel).not.toContain("<ProgramPerformanceStage");
    }
  });

  it("formats human-friendly dates, non-stuttering prior legends, and SKU/retailer sales splits", () => {
    expect(formatFriendlyDateRange("2026-11-05", "2026-11-30")).toBe(
      "Nov 5 – 30, 2026",
    );
    expect(formatFriendlyDateRange("2026-11-05", "2026-12-05")).toBe(
      "Nov 5 – Dec 5, 2026",
    );
    expect(formatFriendlyDateRange("2025-12-28", "2026-01-27")).toBe(
      "Dec 28, 2025 – Jan 27, 2026",
    );

    expect(formatPriorLegendLabel("prior 31d")).toBe("Prior 31d");
    expect(formatPriorLegendLabel("Oct 5 – Nov 4")).toBe(
      "Prior (Oct 5 – Nov 4)",
    );

    const agg = aggregateSkuSalesBreakdown([
      {
        productId: "p1",
        productName: "Mango 12oz",
        unitsSold: 120,
        samplesCount: 400,
        conversionPct: 30,
        demosCount: 10,
        topRetailers: [
          { retailerName: "Shop A", unitsSold: 80, samplesCount: 200, demosCount: 5 },
          { retailerName: "Shop B", unitsSold: 40, samplesCount: 200, demosCount: 5 },
        ],
      },
      {
        productId: "p2",
        productName: "Berry 12oz",
        unitsSold: 50,
        samplesCount: 250,
        conversionPct: 20,
        demosCount: 6,
        topRetailers: [
          { retailerName: "Shop A", unitsSold: 50, samplesCount: 250, demosCount: 6 },
        ],
      },
    ], {
      retailers: [
        { retailerName: "Shop A", unitsSold: 130, samplesCount: 450, demosCount: 11, conversionPct: 28.9 },
        { retailerName: "Shop B", unitsSold: 40, samplesCount: 200, demosCount: 5, conversionPct: 20 },
      ],
    });
    expect(agg.byProductSold.map((r) => [r.label, r.value])).toEqual([
      ["Mango 12oz", 120],
      ["Berry 12oz", 50],
    ]);
    expect(agg.byRetailerSold.map((r) => [r.label, r.value])).toEqual([
      ["Shop A", 130],
      ["Shop B", 40],
    ]);
    expect(agg.byProductConversion[0]).toMatchObject({
      label: "Mango 12oz",
      value: 30,
    });
    expect(agg.byRetailerConversion[0]).toMatchObject({
      label: "Shop A",
      value: 28.9,
    });
  });
});

describe("2. Vertical area gradients, rich HTML hover cards & dashed provisional weeks", () => {
  it("creates a 12% to 0% vertical linear gradient on canvas and falls back cleanly before layout", () => {
    expect(colorWithAlpha("#14160f", 0.12)).toBe("rgba(20, 22, 15, 0.12)");
    const gradFn = verticalAreaGradient("#14160f", 0.12);

    // Pre-layout fallback (no chartArea yet)
    expect(gradFn({})).toBe("rgba(20, 22, 15, 0.12)");

    // Canvas linear gradient creation
    const addColorStop = vi.fn();
    const createLinearGradient = vi.fn(() => ({ addColorStop }));
    const result = gradFn({
      chart: {
        ctx: { createLinearGradient } as unknown as CanvasRenderingContext2D,
        chartArea: { top: 20, bottom: 220 },
      },
    });

    expect(createLinearGradient).toHaveBeenCalledWith(0, 20, 0, 220);
    expect(addColorStop).toHaveBeenNthCalledWith(1, 0, "rgba(20, 22, 15, 0.12)");
    expect(addColorStop).toHaveBeenNthCalledWith(2, 1, "rgba(20, 22, 15, 0)");
    expect(result).toEqual({ addColorStop });
  });

  it("styles provisional current-week segments dashed and includes This week in trend window", () => {
    const wed = new Date(2026, 9, 14); // Wed Oct 14, 2026
    expect(weeksWindowWithCurrent(12, wed)).toEqual({
      startDate: "2026-07-20",
      endDate: "2026-10-14",
    });
    expect(findProvisionalWeekIndex(["Sep 28", "Oct 5", "This week"])).toBe(2);
    expect(findProvisionalWeekIndex(["Sep 28", "Oct 5"])).toBeNull();

    const series = lineSeries({
      label: "Consumers sampled",
      data: [200, 340, 110],
      area: true,
      provisionalFromIndex: 2,
    });
    expect(typeof series.backgroundColor).toBe("function");
    const borderDash = (
      series.segment as {
        borderDash?: (ctx: { p1DataIndex: number }) => number[] | undefined;
      }
    )?.borderDash;
    expect(borderDash).toBeTypeOf("function");
    expect(borderDash?.({ p1DataIndex: 1 })).toBeUndefined();
    expect(borderDash?.({ p1DataIndex: 2 })).toEqual([5, 4]);
  });

  it("renders rich HTML hover card with the two weeks' own numbers, no percent, and an In progress pill", () => {
    const data = buildHoverComparisonCardData({
      label: "This week",
      current: 420,
      prior: 350,
      priorLabel: "Prior",
      isProvisional: true,
    });
    expect(data.varianceFormatted).toBe("+70");
    expect(data.direction).toBe("up");

    const html = renderToStaticMarkup(<ChartHoverCard data={data} xPct={65} />);
    expect(html).toContain('data-chart-hover-card="true"');
    expect(html).toContain("This week");
    expect(html).toContain("In progress");
    expect(html).toContain("Current");
    expect(html).toContain("Prior");
    expect(html).toContain("420");
    expect(html).toContain("350");
    // One week against another says little, so the card gives no percent.
    expect(html).not.toContain("Variance");
    expect(html).not.toContain("+20%");
    expect(html).not.toMatch(/\bNaN\b|\bInfinity\b/);
  });
});

describe("3. HTML ranked bar lists replacing truncated canvas bars", () => {
  const longStoreName = "Whole Foods Market Flagship #104 — North Lamar Blvd";

  it("renders full non-truncated labels, proportional fill bars, and # Absolute / % Relative modes", () => {
    const rows = [
      { key: "1", label: longStoreName, value: 600, href: "/store/wfm-104" },
      { key: "2", label: "H-E-B Mueller Market District", value: 400 },
    ];

    const absItems = computeRankedBarItems(rows, { total: 1000, mode: "absolute" });
    expect(absItems[0].fillPct).toBe(100);
    expect(absItems[0].primaryText).toBe("600");
    expect(absItems[0].secondaryText).toBe("60.0%");

    const relItems = computeRankedBarItems(rows, { total: 1000, mode: "relative" });
    expect(relItems[0].fillPct).toBe(60);
    expect(relItems[0].primaryText).toBe("60.0%");
    expect(relItems[0].secondaryText).toBe("600");

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RankedBarModeToggle mode="absolute" onChange={() => {}} />
        <RankedBarList rows={rows} total={1000} mode="absolute" />
      </MemoryRouter>,
    );
    expect(html).toContain(longStoreName);
    expect(html).toContain("# Absolute");
    expect(html).toContain("% Relative");
    expect(html).toContain("600");
    expect(html).toContain("60.0%");
    expect(html).toContain('href="/store/wfm-104"');

    // ConsumerCharts drops duplicate <StoreChartLinks> strip and 18-char canvas truncation
    const consumerSrc = readSrc("components/charts/ConsumerCharts.tsx");
    expect(consumerSrc).not.toContain("<StoreChartLinks");
    expect(consumerSrc).toContain("<RankedBarList");
  });

  it("renders CompetitorMentionsView chart mode with full HTML ranked bars (no canvas truncation)", () => {
    const html = renderToStaticMarkup(
      <CompetitorMentionsView
        result={{
          status: "ready",
          mentionCommentCount: 12,
          commentCount: 50,
          recapCount: 25,
          truncated: false,
          brands: [
            {
              brand: "Sparkling Botanicals Reserve Edition",
              recapCount: 8,
              preferOurs: 6,
              preferTheirs: 1,
              neutral: 1,
              quote: "Prefer ours.",
            },
            {
              brand: "Classic Citrus Craft Soda",
              recapCount: 4,
              preferOurs: 2,
              preferTheirs: 1,
              neutral: 1,
              quote: "Comparable.",
            },
          ],
        }}
      />,
    );
    expect(html).toContain('data-ranked-bar-list="true"');
    expect(html).toContain("Sparkling Botanicals Reserve Edition");
    expect(html).toContain("66.7%");
    expect(html).toContain("# Absolute");
    expect(html).toContain("% Relative");
  });
});

describe("4. Goal pacing bullet bar, 100% stacked activation mix & funnel badges", () => {
  it("renders PaceToGoalHeroView bullet bar with vertical Year elapsed marker and 4 metrics below", () => {
    const midYear = new Date(2026, 6, 2); // ~50% through 2026
    const metrics = computeBulletGoalMetrics({
      current: 6000,
      target: 10000,
      year: 2026,
      now: midYear,
    });
    expect(metrics.status).toBe("ahead");
    expect(metrics.gap).toBe(4000);
    expect(metrics.elapsedPct).toBeGreaterThanOrEqual(49);
    expect(metrics.elapsedPct).toBeLessThanOrEqual(51);

    const html = renderToStaticMarkup(
      <PaceToGoalHeroView
        year={2026}
        label="Consumers reached"
        current={6000}
        target={10000}
        last7={420}
        now={midYear}
      />,
    );
    expect(html).toContain('data-pace-bullet-hero="true"');
    expect(html).toContain('data-year-elapsed-marker="true"');
    expect(html).toContain("Year elapsed");
    expect(html).toContain("Current");
    expect(html).toContain("Target");
    expect(html).toContain("Gap");
    expect(html).toContain("Weekly need");
    expect(html).toContain("6,000");
    expect(html).toContain("10,000");
    expect(html).toContain("4,000");
  });

  it("collapses ActivationBreakdownView into one segmented 100% stacked bar with dot legend", () => {
    const mix = computeStackedMixSegments([
      { key: "retail", label: "Retail", count: 32 },
      { key: "onprem", label: "On-Premise", count: 12 },
      { key: "event", label: "Events", count: 6 },
    ]);
    expect(mix.total).toBe(50);
    expect(mix.segments.map((s) => s.sharePct)).toEqual([64, 24, 12]);

    const html = renderToStaticMarkup(
      <ActivationBreakdownView
        rangeLabel="30d"
        buckets={[
          { key: "retail", label: "Retail", count: 32 },
          { key: "onprem", label: "On-Premise", count: 12 },
          { key: "event", label: "Events", count: 6 },
        ]}
      />,
    );
    expect(html).toContain('data-activation-stacked-bar="true"');
    expect(html).toContain("64%");
    expect(html).toContain("24%");
    expect(html).toContain("12%");
    expect(html).toContain("spark-dot");
  });

  it("shows conversion as the two counts it is made from, never consumers sampled", () => {
    expect(conversionSteps({ counted: 3393, sold: 701, pct: 20.66 })).toEqual({
      counted: 3393,
      sold: 701,
      pct: "20.7%",
    });
    // The rate is the server's. Without one, none is worked out here.
    expect(conversionSteps({ counted: 3393, sold: 701, pct: null })?.pct).toBeNull();
    expect(conversionSteps({ counted: 0, sold: 701, pct: 20 })).toBeNull();
    expect(conversionSteps({ counted: 3393, sold: 0, pct: 0 })).toBeNull();

    const html = renderToStaticMarkup(
      <FunnelConversionStrip
        counted={3393}
        sold={701}
        pct={20.66}
        sampled={5653}
        rangeLabel="30d"
      />,
    );
    expect(html).toContain('data-funnel-conversion-strip="true"');
    expect(html).toContain("Counted for conversion");
    expect(html).toContain("3,393");
    expect(html).toContain("20.7%");
    expect(html).toContain("701");
    expect(html).toContain("All demos together sampled 5,653.");
    // 701 of 5,653 is 12.4%: a rate nobody should be shown.
    expect(html).not.toContain("12.4%");

    expect(
      renderToStaticMarkup(<FunnelConversionStrip counted={null} sold={701} pct={null} />),
    ).toBe("");
  });
});

describe("5. Rate cell tint ramp, volume micro-bars, Total/Avg footer & shared-row SKU matrix", () => {
  const sampleSkus: SkuScorecardItemLike[] = [
    {
      productId: "s1",
      productName: "Mango Chainsaw 12oz",
      category: "Sparkling",
      imageUrl: null,
      demosCount: 10,
      samplesCount: 1000,
      unitsSold: 300,
      unitsPerDemo: 30,
      conversionPct: 30.0,
      firstTimePct: 72.0,
      themesSource: "ai",
      topRetailers: [
        {
          retailerName: "Whole Foods",
          demosCount: 5,
          samplesCount: 500,
          unitsSold: 170,
          unitsPerDemo: 34,
        },
      ],
      feedbackThemes: [
        {
          category: "taste",
          label: "Crisp tropical finish",
          sentiment: "positive",
          mentionCount: 14,
        },
      ],
      sampleQuotes: [{ text: "Super refreshing." }],
    },
    {
      productId: "s2",
      productName: "Severed Lime 12oz",
      category: "Sparkling",
      imageUrl: null,
      demosCount: 8,
      samplesCount: 600,
      unitsSold: 120,
      unitsPerDemo: 15,
      conversionPct: 20.0,
      firstTimePct: 60.0,
      themesSource: "ai",
      topRetailers: [],
      feedbackThemes: [],
      sampleQuotes: [],
    },
  ];

  it("computes single-hue rate tint alphas, micro-bar percentages, and footer summaries cleanly", () => {
    const range = computeNumericRange([20, 30, null]);
    expect(range).toEqual({ min: 20, max: 30 });
    expect(computeRateTintAlpha(20, range)).toBe(0.06);
    expect(computeRateTintAlpha(30, range)).toBe(0.24);
    expect(computeRateTintAlpha(null, range)).toBeNull();
    expect(rateCellTintStyle(0.24, true)).toEqual({
      background: "rgba(var(--spark-ok-rgb), 0.24)",
    });
    expect(rateCellTintStyle(0.24, false)).toBeUndefined();
    expect(computeMicroBarPct(500, 1000)).toBe(50);

    const skuFooter = computeSkuTableFooter(sampleSkus);
    expect(skuFooter.totalSamples).toBe(1600);
    expect(skuFooter.totalUnitsSold).toBe(420);
    expect(skuFooter.avgConversionPct).toBe(25);

    const effFooter = computeEfficiencyTableFooter([
      { label: "Sat", recaps: 4, sampled: 240, sold: 60, hours: 8, samplesPerHour: 30, unitsPerHour: 7.5 },
      { label: "Sun", recaps: 2, sampled: 80, sold: 20, hours: 4, samplesPerHour: 20, unitsPerHour: 5 },
    ]);
    expect(effFooter.totalRecaps).toBe(6);
    expect(effFooter.totalSold).toBe(80);
    expect(effFooter.avgSamplesPerHour).toBe(26.7);
    expect(effFooter.avgUnitsPerHour).toBe(6.7);
  });

  it("renders shared-row SkuComparisonMatrix, rate tints with Values & colors toggle, micro-bars, and sticky Total/Avg footers", () => {
    const winners = computeDeckWinners(sampleSkus);
    const matrixHtml = renderToStaticMarkup(
      <SkuComparisonMatrix items={sampleSkus} winners={winners} showRateColors />,
    );
    expect(matrixHtml).toContain('data-sku-comparison-matrix="true"');
    expect(matrixHtml).toContain("Mango Chainsaw 12oz");
    expect(matrixHtml).toContain("Severed Lime 12oz");
    expect(matrixHtml).toContain("Units / Demo");
    expect(matrixHtml).toContain("Conversion %");
    expect(matrixHtml).toContain("First-Time Buyer %");
    expect(matrixHtml).toContain("Leader");
    expect(matrixHtml).toContain("rgba(var(--spark-ok-rgb),");

    const tableOnHtml = renderToStaticMarkup(
      <SkuScorecardTable
        items={sampleSkus}
        totalCount={2}
        activeComparisonIds={["s1", "s2"]}
        sortKey="unitsSold"
        sortDir="desc"
        skuSearch=""
        showRateColors
        onSkuSearchChange={() => {}}
        onToggleRateColors={() => {}}
        onSort={() => {}}
        onToggleSku={() => {}}
      />,
    );
    expect(tableOnHtml).toContain("Values &amp; colors");
    expect(tableOnHtml).toContain("rgba(var(--spark-ok-rgb), 0.24)");
    expect(tableOnHtml).toContain("<tfoot>");
    expect(tableOnHtml).toContain("Total / Avg");
    expect(tableOnHtml).toContain("1,600");
    expect(tableOnHtml).toContain("420");

    const tableOffHtml = renderToStaticMarkup(
      <SkuScorecardTable
        items={sampleSkus}
        totalCount={2}
        activeComparisonIds={["s1", "s2"]}
        sortKey="unitsSold"
        sortDir="desc"
        skuSearch=""
        showRateColors={false}
        onSkuSearchChange={() => {}}
        onToggleRateColors={() => {}}
        onSort={() => {}}
        onToggleSku={() => {}}
      />,
    );
    expect(tableOffHtml).toContain("Values only");
    expect(tableOffHtml).not.toContain("rgba(var(--spark-ok-rgb), 0.24)");

    const effHtml = renderToStaticMarkup(
      <EfficiencyTable
        title="Top stores by units sold"
        first="Store"
        showSold
        rows={[
          { label: "Whole Foods", recaps: 4, sampled: 240, sold: 60, conversionSold: 60, conversionBase: 240, conversionPct: 25, hours: 8, samplesPerHour: 30, unitsPerHour: 7.5 },
          { label: "Sprouts", recaps: 2, sampled: 80, sold: 20, conversionSold: 0, conversionBase: 0, conversionPct: null, hours: 4, samplesPerHour: 20, unitsPerHour: 5 },
        ]}
        showVelocityMetrics
        totalLabel="These 2 stores"
      />,
    );
    expect(effHtml).toContain("Values &amp; colors");
    expect(effHtml).toContain("rgba(var(--spark-ok-rgb),");
    expect(effHtml).toContain("<tfoot>");
    // Only the store with people counted for conversion is in the total's rate.
    const total = effHtml.slice(effHtml.indexOf("<tfoot>"));
    expect(total).toContain("These 2 stores");
    expect(total).toContain("25.0%");

    // Ensure zero forbidden hexes in new magnitude helper
    const mathSrc = readSrc("components/pages/reports/tableMagnitudeMath.ts");
    expect(mathSrc).not.toContain("#c5f546");
    expect(mathSrc).not.toContain("#fde047");
    expect(mathSrc).not.toContain("#7dd3fc");
  });
});

describe("Wave 28 charts, tooltips, cross-filtering & Client Home / P&L / Gallery / Recap upgrades", () => {
  it("suppresses unweighted arithmetic mean on percentage/rate headers and surfaces PNG + Copy rows + CSV across Chart & Table modes", () => {
    const rateStats = computeChartDistributionStats(
      [
        { label: "Whole Foods", value: 28 },
        { label: "Sprouts", value: 20 },
      ],
      "Conversion %",
    );
    expect(rateStats).not.toBeNull();
    expect(rateStats?.mean).toBeNull();
    expect(rateStats?.median).toBe(24);

    const intentStats = computeChartDistributionStats(
      [
        { label: "TX", value: 82 },
        { label: "CA", value: 74 },
      ],
      "Purchase intent",
    );
    expect(intentStats?.mean).toBeNull();

    const countStats = computeChartDistributionStats(
      [
        { label: "Whole Foods", value: 120 },
        { label: "Sprouts", value: 80 },
      ],
      "Units sold",
    );
    expect(countStats?.mean).toBe(100);

    const chartHtml = renderToStaticMarkup(
      <ChartBlock
        title="Consumers sampled per week"
        height={200}
        defaultMode="chart"
        valueHeader="Conversion %"
        tableRows={[
          { label: "Week 1", value: 22 },
          { label: "Week 2", value: 28 },
        ]}
      >
        <div>plot</div>
      </ChartBlock>,
    );
    expect(chartHtml).toContain('aria-label="Consumers sampled per week view"');
    expect(chartHtml).toContain("Save PNG");
    expect(chartHtml).toContain("Copy rows");
    expect(chartHtml).toContain("CSV");

    const tableHtml = renderToStaticMarkup(
      <ChartBlock
        title="Consumers sampled per week"
        height={200}
        defaultMode="table"
        valueHeader="Conversion %"
        tableRows={[
          { label: "Week 1", value: 22 },
          { label: "Week 2", value: 28 },
        ]}
      >
        <div>plot</div>
      </ChartBlock>,
    );
    expect(tableHtml).toContain('role="group"');
    expect(tableHtml).toContain("Copy rows");
    expect(tableHtml).toContain("CSV");
    expect(tableHtml).toContain("Save PNG");
    expect(tableHtml).toContain("Median");
    expect(tableHtml).not.toContain("Mean");
  });

  it("renders ChannelComparisonStrip read-only on Reports and interactive on Stage, and wires Wave 28 tooltip flip + cross-filter + P&L/Recap/Gallery contracts", () => {
    const sampleSplit = {
      hasMultipleChannels: true,
      retailRecaps: 10,
      onpremRecaps: 2,
      fieldRecaps: 4,
      totalRecaps: 16,
      totalEvents: 16,
      storeEvents: 12,
      storeSampled: 2400,
      storeUnitsSold: 480,
      storeConversionBase: 2400,
      storeConversionPct: 20,
      storeDoorsHit: 9,
      retailEvents: 10,
      retailSampled: 2000,
      retailUnitsSold: 400,
      retailConversionPct: 20,
      retailDoorsHit: 7,
      onpremEvents: 2,
      onpremSampled: 400,
      onpremUnitsSold: 80,
      onpremConversionPct: 20,
      onpremAccountSpend: 0,
      onpremAccountsHit: 2,
      fieldEvents: 4,
      fieldSampled: 1800,
      fieldPeopleEngaged: 2500,
      fieldHours: 24,
      fieldSamplesPerHour: 75,
      fieldAvgPerEvent: 450,
      fieldPurchaseIntentPct: 84,
      fieldVenuesHit: 3,
    };
    const readOnlyHtml = renderToStaticMarkup(
      <ChannelComparisonStrip split={sampleSplit} />,
    );
    expect(readOnlyHtml).toContain('data-testid="channel-comparison-strip"');
    expect(readOnlyHtml).toContain("In-Store &amp; On-Premise");
    expect(readOnlyHtml).toContain("Field Events");
    expect(readOnlyHtml).toContain("2,400");
    expect(readOnlyHtml).not.toContain("<span>Focus</span>");
    expect(readOnlyHtml).not.toContain("<button");

    const interactiveHtml = renderToStaticMarkup(
      <ChannelComparisonStrip split={sampleSplit} onSelectLens={() => {}} />,
    );
    expect(interactiveHtml).toContain("<span>Focus</span>");
    expect(interactiveHtml).toContain("<button");

    const sparkChartSrc = readSrc("lib/sparkChart.ts");
    expect(sparkChartSrc).toContain("caretY < tooltipHeight + 16");
    expect(sparkChartSrc).toContain('el.dataset.placement = flipBelow ? "below" : "above"');

    const reportsSrc = readSrc("components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("ChannelComparisonStrip");
    expect(reportsSrc).toContain('id="report-kpis"');
    expect(reportsSrc).toContain("requests-week-inspection-bar");

    const recapSrc = readSrc("components/pages/client-recap/SparkClientRecapDraft.tsx");
    expect(recapSrc).toContain("beforeunload");
    expect(recapSrc).toContain("SparkConfirm");
    expect(recapSrc).toContain("recap-draft-skeleton");
    expect(recapSrc).toContain("LeafTabs");

    const pnlSrc = readSrc("components/pages/pnl/SparkPnl.tsx");
    expect(pnlSrc).toContain('to="/timesheet"');
    expect(pnlSrc).toContain("/event/view/");

    const gallerySrc = readSrc("components/pages/photos/SparkPhotoGallery.tsx");
    expect(gallerySrc).toContain("photo-dock-deck-options-btn");
    expect(gallerySrc).toContain("photo-dock-deck-options-popover");

    const proofSrc = readSrc("components/pages/client-dashboard/ClientFieldProofStrip.tsx");
    expect(proofSrc).toContain("grid-cols-2");
    expect(proofSrc).toContain("h-11 w-11");

    const workbenchSrc = readSrc(
      "components/pages/client-dashboard/ClientRecommendedActionsWorkbench.tsx",
    );
    expect(workbenchSrc).toContain("workbench-loading-skeleton");
    expect(workbenchSrc).toContain("action-row-overflow-menu");
    expect(workbenchSrc).toContain("compactEmbedded");
  });
});
