import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Chart } from "chart.js";
import ChartBlock from "./ChartBlock";
import ChartCard from "./ChartCard";
import { CompetitorMentionsView } from "./CommentInsights";
import { OnShelfSummaryView } from "./OnShelfSummary";
import { MonthlyTrendSection } from "@/components/ai/TenantKpiCharts";
import { EfficiencyTable } from "@/components/pages/reports/FieldEfficiencySection";
import { EventPnlView, type PnlRow } from "@/components/pages/pnl/SparkPnl";
import { ActivationBreakdownView } from "@/components/pages/dashboard-event/ActivationBreakdown";
import {
  analyzeChartTableTotals,
  buildChartTableCsv,
  chartGrid,
  chartOptions,
  computeChartDistributionStats,
  exportChartCanvasPng,
  formatDistributionStatValue,
  hoverCrosshairPlugin,
  nextChartTableSort,
  percentLabel,
  slugifyChartFilename,
  sortChartTableRows,
} from "@/lib/sparkChart";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "../..");
const readSrc = (rel: string) => readFileSync(join(srcRoot, rel), "utf8");

describe("sparkChart hover crosshair plugin & horizontal bar tooltip shares", () => {
  it("draws a subtle 1px vertical dashed crosshair at the active hovered point", () => {
    const save = vi.fn();
    const beginPath = vi.fn();
    const setLineDash = vi.fn();
    const moveTo = vi.fn();
    const lineTo = vi.fn();
    const stroke = vi.fn();
    const restore = vi.fn();
    const ctx = {
      save,
      beginPath,
      setLineDash,
      moveTo,
      lineTo,
      stroke,
      restore,
      lineWidth: 0,
      strokeStyle: "",
    };
    const chart = {
      ctx,
      chartArea: { left: 20, right: 300, top: 10, bottom: 180 },
      tooltip: {
        opacity: 1,
        getActiveElements: () => [{ datasetIndex: 0, index: 2, element: { x: 142.4 } }],
      },
      getDatasetMeta: () => ({ data: [{ x: 40 }, { x: 90 }, { x: 142.4 }] }),
    } as unknown as Chart<"line">;

    hoverCrosshairPlugin.afterDatasetsDraw?.(chart, {} as never, {}, false);

    expect(save).toHaveBeenCalledTimes(1);
    expect(setLineDash).toHaveBeenCalledWith([3, 3]);
    expect(ctx.lineWidth).toBe(1);
    expect(ctx.strokeStyle).toBe(chartGrid());
    expect(moveTo).toHaveBeenCalledWith(142.5, 10);
    expect(lineTo).toHaveBeenCalledWith(142.5, 180);
    expect(stroke).toHaveBeenCalledTimes(1);
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it("skips drawing crosshair when tooltip is hidden or no element is active", () => {
    const stroke = vi.fn();
    const baseCtx = {
      save: vi.fn(),
      beginPath: vi.fn(),
      setLineDash: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke,
      restore: vi.fn(),
    };

    hoverCrosshairPlugin.afterDatasetsDraw?.(
      {
        ctx: baseCtx,
        chartArea: { left: 0, right: 200, top: 0, bottom: 100 },
        tooltip: { opacity: 0, getActiveElements: () => [{ datasetIndex: 0, index: 0, element: { x: 50 } }] },
      } as unknown as Chart<"line">,
      {} as never,
      {},
      false,
    );
    hoverCrosshairPlugin.afterDatasetsDraw?.(
      {
        ctx: baseCtx,
        chartArea: { left: 0, right: 200, top: 0, bottom: 100 },
        tooltip: { opacity: 1, getActiveElements: () => [] },
      } as unknown as Chart<"line">,
      {} as never,
      {},
      false,
    );
    expect(stroke).not.toHaveBeenCalled();
  });

  it("appends share-of-total percent to single-series horizontal count bar tooltips only", () => {
    type LabelCb = (ctx: {
      dataset: { label?: string; data?: number[] };
      parsed: { x: number; y: number };
      chart?: { data?: { datasets?: unknown[] } };
    }) => string;

    const getLabelCb = (opts?: Parameters<typeof chartOptions>[0]): LabelCb =>
      (
        chartOptions<"bar">(opts) as unknown as {
          plugins: { tooltip: { callbacks: { label: LabelCb } } };
        }
      ).plugins.tooltip.callbacks.label;

    const horizontalCount = getLabelCb({ horizontal: true });
    expect(
      horizontalCount({
        dataset: { label: "Consumers sampled", data: [240, 180, 80] },
        parsed: { x: 240, y: 0 },
        chart: { data: { datasets: [{}] } },
      }),
    ).toBe("240 (48.0%)");

    // Non-additive percent or average headers do not append a second share %.
    expect(
      horizontalCount({
        dataset: { label: "OSA %", data: [90, 80] },
        parsed: { x: 90, y: 0 },
        chart: { data: { datasets: [{}] } },
      }),
    ).toBe("90");
    expect(
      horizontalCount({
        dataset: { label: "Avg sampled / activation", data: [120, 80] },
        parsed: { x: 120, y: 0 },
        chart: { data: { datasets: [{}] } },
      }),
    ).toBe("120");

    // Percent formatter and multi-series/vertical charts stay clean.
    const horizontalPct = getLabelCb({ horizontal: true, format: percentLabel });
    expect(
      horizontalPct({
        dataset: { label: "Conversion", data: [30, 20] },
        parsed: { x: 30, y: 0 },
        chart: { data: { datasets: [{}] } },
      }),
    ).toBe("30%");

    const multiHorizontal = getLabelCb({ horizontal: true, legend: true });
    expect(
      multiHorizontal({
        dataset: { label: "Samples", data: [200, 100] },
        parsed: { x: 200, y: 0 },
        chart: { data: { datasets: [{}, {}] } },
      }),
    ).toBe("Samples: 200");

    const verticalCount = getLabelCb({ horizontal: false });
    expect(
      verticalCount({
        dataset: { label: "Consumers sampled", data: [240, 180] },
        parsed: { x: 0, y: 240 },
        chart: { data: { datasets: [{}] } },
      }),
    ).toBe("240");
  });

  it("wires hoverCrosshairPlugin into the weekly chart and TenantKpiCharts", () => {
    expect(readSrc("components/charts/WeeklyPlot.tsx")).toContain("hoverCrosshairPlugin");
    expect(readSrc("components/ai/TenantKpiCharts.tsx")).toContain("hoverCrosshairPlugin");
  });
});

describe("ChartBlock & ChartCard sortable tables, share bars, Totals row, CSV & Expand modal", () => {
  it("cycles sort state cleanly and sorts rows deterministically with missing values last", () => {
    expect(nextChartTableSort(null, "label")).toEqual({ column: "label", direction: "asc" });
    expect(nextChartTableSort({ column: "label", direction: "asc" }, "label")).toEqual({
      column: "label",
      direction: "desc",
    });
    expect(nextChartTableSort({ column: "label", direction: "desc" }, "label")).toBeNull();

    expect(nextChartTableSort(null, "value")).toEqual({ column: "value", direction: "desc" });
    expect(nextChartTableSort({ column: "value", direction: "desc" }, "value")).toEqual({
      column: "value",
      direction: "asc",
    });
    expect(nextChartTableSort({ column: "value", direction: "asc" }, "value")).toBeNull();

    const rows = [
      { label: "Whole Foods", value: 120, secondary: "—" },
      { label: "H-E-B", value: 300, secondary: 80 },
      { label: "Sprouts", value: 180, secondary: 140 },
    ];
    expect(
      sortChartTableRows(rows, { column: "value", direction: "desc" }).map((r) => r.label),
    ).toEqual(["H-E-B", "Sprouts", "Whole Foods"]);
    expect(
      sortChartTableRows(rows, { column: "label", direction: "asc" }).map((r) => r.label),
    ).toEqual(["H-E-B", "Sprouts", "Whole Foods"]);
    expect(
      sortChartTableRows(rows, { column: "secondary", direction: "asc" }).map((r) => r.label),
    ).toEqual(["H-E-B", "Sprouts", "Whole Foods"]);
  });

  it("builds RFC 4180 CSV output with share column and Totals footer row", () => {
    const rows = [
      { label: 'Sprouts "Central", TX', value: 300, secondary: 240 },
      { label: "H-E-B", value: 200, secondary: 160 },
    ];
    const totals = analyzeChartTableTotals(rows, "Consumers sampled", "Prior (prior 30d)");
    expect(totals).toEqual({ showShare: true, valueTotal: 500, secondaryTotal: 400 });

    const csv = buildChartTableCsv({
      rows,
      categoryHeader: "Store",
      valueHeader: "Consumers sampled",
      secondaryHeader: "Prior (prior 30d)",
      hasSecondary: true,
      ...totals,
    });
    expect(csv.split("\n")).toEqual([
      "Store,Consumers sampled,Share,Prior (prior 30d)",
      '"Sprouts ""Central"", TX",300,60.0%,240',
      "H-E-B,200,40.0%,160",
      "Total,500,100.0%,400",
    ]);
    expect(slugifyChartFilename("Consumers sampled by store")).toBe(
      "consumers-sampled-by-store",
    );
  });

  it("renders sortable headers, inline share bars, sticky Totals row, CSV & Copy rows in Table mode", () => {
    const html = renderToStaticMarkup(
      <ChartBlock
        title="Consumers sampled by store"
        height={220}
        categoryHeader="Store"
        valueHeader="Consumers sampled"
        secondaryHeader="Prior"
        defaultMode="table"
        initialSort={{ column: "value", direction: "desc" }}
        tableRows={[
          { label: "Whole Foods", value: 100, secondary: 80 },
          { label: "H-E-B", value: 300, secondary: 220 },
          { label: "Sprouts", value: 100, secondary: 100 },
        ]}
      >
        <div>bar plot</div>
      </ChartBlock>,
    );

    expect(html).toContain("Copy rows");
    expect(html).toContain(">CSV<");
    expect(html).toContain("Expand");
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('aria-sort="none"');
    expect(html).toContain("rgba(var(--spark-ink-rgb), 0.14)");
    expect(html).toContain("60.0%");
    expect(html).toContain("20.0%");
    expect(html).toContain("<tfoot>");
    expect(html).toContain(">Total<");
    expect(html).toContain(">500<");
    expect(html).toContain(">400<");
    expect(html).toContain("100%");
    // Descending sort places H-E-B before Whole Foods.
    expect(html.indexOf("H-E-B")).toBeLessThan(html.indexOf("Whole Foods"));
  });

  it("omits additive Totals footer for percent/average series and supports Expand modal on ChartBlock and ChartCard", () => {
    const pctHtml = renderToStaticMarkup(
      <ChartBlock
        title="On-shelf availability (OSA %) by market"
        height={200}
        categoryHeader="Market"
        valueHeader="OSA %"
        defaultMode="table"
        tableRows={[
          { label: "Austin", value: 92 },
          { label: "Denver", value: 78 },
        ]}
      >
        <div>osa bars</div>
      </ChartBlock>,
    );
    expect(pctHtml).not.toContain("<tfoot>");
    expect(pctHtml).not.toContain(">Share<");

    const expandedBlock = renderToStaticMarkup(
      <ChartBlock title="Weekly velocity" height={220} defaultExpanded>
        <div>spacious chart</div>
      </ChartBlock>,
    );
    expect(expandedBlock).toContain('role="dialog"');
    expect(expandedBlock).toContain('aria-modal="true"');
    expect(expandedBlock).toContain("spacious chart");
    expect(expandedBlock).toContain("Close");

    const expandedCard = renderToStaticMarkup(
      <ChartCard title="Requests per week" expandable defaultExpanded>
        <div>card chart</div>
      </ChartCard>,
    );
    expect(expandedCard).toContain('role="dialog"');
    expect(expandedCard).toContain("card chart");
    expect(expandedCard).toContain("Close");
  });

  it("computes Mean, Median, Peak, and Top-3 concentration stats and renders Distribution Strip in Table & Fullscreen modes", () => {
    expect(computeChartDistributionStats([{ label: "Only", value: 10 }], "Units")).toBeNull();

    const fourAdditive = computeChartDistributionStats(
      [
        { label: "H-E-B", value: 400 },
        { label: "Whole Foods", value: 300 },
        { label: "Kroger", value: 200 },
        { label: "Sprouts", value: 100 },
      ],
      "Units sold",
    );
    expect(fourAdditive).toEqual({
      count: 4,
      mean: 250,
      median: 250,
      peakLabel: "H-E-B",
      peakValue: 400,
      top3SharePct: 90,
    });

    // Odd count median + <=3 rows omits Top-3 share
    const threeOdd = computeChartDistributionStats(
      [
        { label: "A", value: 10 },
        { label: "B", value: 50 },
        { label: "C", value: 15 },
      ],
      "Visits",
    );
    expect(threeOdd).toEqual({
      count: 3,
      mean: 25,
      median: 15,
      peakLabel: "B",
      peakValue: 50,
      top3SharePct: null,
    });

    // Non-additive percent header never shows Top-3 share even with 4+ rows
    const pctStats = computeChartDistributionStats(
      [
        { label: "TX", value: 42.5 },
        { label: "CA", value: 38.0 },
        { label: "FL", value: 31.0 },
        { label: "NY", value: 28.5 },
      ],
      "Conversion %",
    );
    expect(pctStats?.top3SharePct).toBeNull();
    expect(pctStats?.median).toBeCloseTo(34.5, 2);

    expect(formatDistributionStatValue(38.45, "Conversion %")).toBe("38.5%");
    expect(formatDistributionStatValue(1250.4, "Spent ($)")).toBe("$1,250");
    expect(formatDistributionStatValue(12.5, "Cost ($)")).toBe("$12.50");
    expect(formatDistributionStatValue(18.4, "Units / demo")).toBe("18.4");

    // Table mode renders Distribution Summary Strip with Mean, Median, Peak, and Top-3
    const tableHtml = renderToStaticMarkup(
      <ChartBlock
        title="Units sold by banner"
        height={220}
        valueHeader="Units sold"
        defaultMode="table"
        tableRows={[
          { label: "H-E-B", value: 400 },
          { label: "Whole Foods", value: 300 },
          { label: "Kroger", value: 200 },
          { label: "Sprouts", value: 100 },
        ]}
      >
        <div>chart canvas</div>
      </ChartBlock>,
    );
    expect(tableHtml).toContain('data-testid="chart-distribution-strip"');
    expect(tableHtml).toContain("Mean");
    expect(tableHtml).toContain("Median");
    expect(tableHtml).toContain("Peak");
    expect(tableHtml).toContain("H-E-B (400)");
    expect(tableHtml).toContain("Top-3");
    expect(tableHtml).toContain("90.0%");

    // Fullscreen Chart mode also renders Distribution Summary Strip
    const fullscreenHtml = renderToStaticMarkup(
      <ChartBlock
        title="Units sold by banner"
        height={220}
        valueHeader="Units sold"
        defaultExpanded
        tableRows={[
          { label: "H-E-B", value: 400 },
          { label: "Whole Foods", value: 300 },
          { label: "Kroger", value: 200 },
          { label: "Sprouts", value: 100 },
        ]}
      >
        <div>chart canvas</div>
      </ChartBlock>,
    );
    expect(fullscreenHtml).toContain('role="dialog"');
    expect(fullscreenHtml).toContain('data-testid="chart-distribution-strip"');
    expect(fullscreenHtml).toContain("90.0%");

    // Fallback PNG export when canvas dimensions are 0 / no DOM document
    const fakeCanvas = {
      width: 0,
      height: 0,
      toDataURL: vi.fn(() => "data:image/png;base64,FAKE"),
    } as unknown as HTMLCanvasElement;
    expect(exportChartCanvasPng(fakeCanvas, "Weekly velocity")).toBe(
      "data:image/png;base64,FAKE",
    );

    const chartBlockSrc = readSrc("components/charts/ChartBlock.tsx");
    expect(chartBlockSrc).toContain('testId: "chart-save-png-btn"');
    expect(chartBlockSrc).toContain("exportChartCanvasPng");
    expect(chartBlockSrc).toContain("MutationObserver");
  });
});

describe("TenantKpiCharts, CommentInsights, OnShelfSummary & SparkInsights QoL upgrades", () => {
  it("renders 12-month summary strip and Chart/Table controls on both TenantKpiCharts blocks", () => {
    const months = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ].map((month, i) => ({
      month,
      recaps: i + 1,
      engagements: (i + 1) * 100,
      samples: (i + 1) * 50,
      consumersSampled: (i + 1) * 80,
      unitsSold: (i + 1) * 20,
    }));

    const html = renderToStaticMarkup(
      <MonthlyTrendSection
        data={months}
        series={[
          { key: "engagements", label: "Engagements" },
          { key: "samples", label: "Samples" },
        ]}
        defaultTableMode
      />,
    );

    expect(html).toContain("12-mo total:");
    expect(html).toContain("7,800");
    expect(html).toContain("Peak month:");
    expect(html).toContain("Dec (1,200)");
    expect(html).toContain("Monthly avg:");
    expect(html).toContain("650");
    expect(html).toContain("Engagements and Samples by month");
    expect(html).toContain("Recaps by month");
    // Both blocks render Table mode controls (Copy rows + CSV).
    expect(html.match(/Copy rows/g)?.length).toBe(2);
    expect(html.match(/>CSV</g)?.length).toBe(2);
  });

  it("renders CompetitorMentions ChartBlock with Brand, Recaps, and Sentiment split table", () => {
    const html = renderToStaticMarkup(
      <CompetitorMentionsView
        defaultTableMode
        result={{
          status: "ready",
          mentionCommentCount: 15,
          commentCount: 80,
          recapCount: 40,
          truncated: false,
          brands: [
            {
              brand: "Brand A",
              recapCount: 10,
              preferOurs: 7,
              preferTheirs: 2,
              neutral: 1,
              quote: "Loved the finish compared to Brand A.",
            },
            {
              brand: "Brand B",
              recapCount: 5,
              preferOurs: 3,
              preferTheirs: 0,
              neutral: 2,
              quote: "Lighter than Brand B.",
            },
          ],
        }}
      />,
    );

    expect(html).toContain("Brand");
    expect(html).toContain("Recaps");
    expect(html).toContain("Sentiment split");
    expect(html).toContain("7 preferred yours, 2 preferred theirs, 1 only mentioned it");
    expect(html).toContain("66.7%");
    expect(html).toContain(">Total<");
  });

  it("renders crisp compliance progress bars in OnShelfSummary", () => {
    const html = renderToStaticMarkup(
      <OnShelfSummaryView
        summary={{
          status: "ready",
          visits: 40,
          onShelf: 32,
          notFound: 8,
          unclear: 0,
          priceTagVisible: 22,
          unreadVisits: 0,
          notFoundStores: [{ storeName: "Sprouts Austin", eventDate: "2026-11-10" }],
          notFoundMore: 0,
        }}
      />,
    );

    expect(html).toContain("80%");
    expect(html).toContain("55%");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="80"');
    expect(html).toContain('aria-valuenow="55"');
    // A share is a reading, not a task, so neither bar is coloured.
    expect(html).not.toContain("var(--spark-lime)");
    expect(html).not.toContain("var(--spark-orange)");
  });

  it("renders percentage share labels and proportional hairline fill bars in ActivationBreakdown", () => {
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

    expect(html).toContain("64%");
    expect(html).toContain("24%");
    expect(html).toContain("12%");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="64"');
    expect(html).toContain("scaleX(0.64)");
  });
});

describe("FieldEfficiencySection sorting & #1 leader highlights", () => {
  const sampleRows = [
    { label: "Mon", recaps: 4, sampled: 160, sold: 16, hours: 8, samplesPerHour: 20, unitsPerHour: 2 },
    { label: "Sat", recaps: 9, sampled: 540, sold: 90, hours: 12, samplesPerHour: 45, unitsPerHour: 7.5 },
    { label: "Wed", recaps: 2, sampled: 60, sold: 6, hours: 4, samplesPerHour: null, unitsPerHour: null },
  ];

  it("renders sortable metric columns, respects sort order with nulls last, and highlights #1 leaders", () => {
    const htmlDesc = renderToStaticMarkup(
      <EfficiencyTable
        title="Top stores by units sold"
        first="Store"
        rows={sampleRows}
        showSold
        initialSort={{ key: "unitsPerHour", direction: "desc" }}
      />,
    );

    expect(htmlDesc).toContain("Activations");
    expect(htmlDesc).toContain("Units sold");
    expect(htmlDesc).toContain("Samples / hr");
    expect(htmlDesc).toContain("Sold / hr");
    expect(htmlDesc).toContain('aria-sort="descending"');
    expect(htmlDesc).toContain("var(--spark-ok-bg)");
    expect(htmlDesc).toContain("var(--spark-ok-ink)");
    expect(htmlDesc).toContain('data-leader="samplesPerHour"');
    expect(htmlDesc).toContain('data-leader="unitsPerHour"');
    // Sat (7.5) -> Mon (2) -> Wed (null pinned last)
    expect(htmlDesc.indexOf("Sat")).toBeLessThan(htmlDesc.indexOf("Mon"));
    expect(htmlDesc.indexOf("Mon")).toBeLessThan(htmlDesc.indexOf("Wed"));

    const htmlAsc = renderToStaticMarkup(
      <EfficiencyTable
        title="By day of week"
        first="Day"
        rows={sampleRows}
        initialSort={{ key: "samplesPerHour", direction: "asc" }}
      />,
    );
    // Ascending puts Mon (20) before Sat (45), with Wed (null) still last.
    expect(htmlAsc.indexOf("Mon")).toBeLessThan(htmlAsc.indexOf("Sat"));
    expect(htmlAsc.indexOf("Sat")).toBeLessThan(htmlAsc.indexOf("Wed"));
  });
});

describe("SparkPnl 6-stat strip, search, Incomplete/Est. filter, sort, cost-share bars & TOTAL footer", () => {
  const pnlRows: PnlRow[] = [
    {
      uuid: "e1",
      date: "2026-11-10",
      name: "11/10/2026 - Sprouts Austin",
      baCount: 2,
      hours: 10,
      laborCost: 600,
      spend: 150,
      totalCost: 750,
      estimated: false,
      missingRates: 0,
    },
    {
      uuid: "e2",
      date: "2026-11-14",
      name: "H-E-B Mueller Demo",
      baCount: 4,
      hours: 20,
      laborCost: 1200,
      spend: 300,
      totalCost: 1500,
      estimated: true,
      missingRates: 0,
    },
    {
      uuid: "e3",
      date: "2026-11-18",
      name: "Whole Foods Domain",
      baCount: 2,
      hours: 10,
      laborCost: 600,
      spend: 150,
      totalCost: 750,
      estimated: false,
      missingRates: 1,
    },
  ];

  it("renders the flattened 6-stat hairline strip, cost-share bars, and bold TOTAL footer", () => {
    const html = renderToStaticMarkup(
      <EventPnlView rows={pnlRows} start="2026-11-01" end="2026-11-30" />,
    );

    expect(html).toContain("Total cost");
    expect(html).toContain("Labor");
    expect(html).toContain("Spend");
    expect(html).toContain("Hours");
    expect(html).toContain("Avg / hr");
    expect(html).toContain("Avg / event");
    expect(html).toContain("$3,000");
    expect(html).toContain("$2,400");
    expect(html).toContain("$600");
    expect(html).toContain("40.0");
    expect(html).toContain("$75.00");
    expect(html).toContain("$1,000");
    expect(html).toContain("Search events…");
    expect(html).toContain("Incomplete / Est. only");
    expect(html).toContain("rgba(var(--spark-ink-rgb), 0.14)");
    expect(html).toContain("<tfoot>");
    expect(html).toContain("TOTAL");
    expect(html).toContain("3 events");
  });

  it("filters by search text, filters to Incomplete / Est. rows, hides pill when none flagged, and sorts columns", () => {
    const searched = renderToStaticMarkup(
      <EventPnlView
        rows={pnlRows}
        start="2026-11-01"
        end="2026-11-30"
        initialSearch="sprouts"
      />,
    );
    expect(searched).toContain("Sprouts Austin");
    expect(searched).not.toContain("H-E-B Mueller Demo");
    expect(searched).toContain("Showing 1 of 3");
    expect(searched).toContain("$750");

    const flagged = renderToStaticMarkup(
      <EventPnlView
        rows={pnlRows}
        start="2026-11-01"
        end="2026-11-30"
        initialFlaggedOnly
      />,
    );
    expect(flagged).toContain("H-E-B Mueller Demo");
    expect(flagged).toContain("Whole Foods Domain");
    expect(flagged).not.toContain("Sprouts Austin");
    expect(flagged).toContain("Showing 2 of 3");
    expect(flagged).toContain("$2,250");

    const cleanOnly = renderToStaticMarkup(
      <EventPnlView
        rows={[pnlRows[0]]}
        start="2026-11-01"
        end="2026-11-30"
      />,
    );
    expect(cleanOnly).not.toContain("Incomplete / Est. only");

    const sortedByTotal = renderToStaticMarkup(
      <EventPnlView
        rows={pnlRows}
        start="2026-11-01"
        end="2026-11-30"
        initialSort={{ key: "totalCost", direction: "desc" }}
      />,
    );
    expect(sortedByTotal).toContain('aria-sort="descending"');
    expect(sortedByTotal.indexOf("H-E-B Mueller Demo")).toBeLessThan(
      sortedByTotal.indexOf("Sprouts Austin"),
    );

    const sortedByName = renderToStaticMarkup(
      <EventPnlView
        rows={pnlRows}
        start="2026-11-01"
        end="2026-11-30"
        initialSort={{ key: "name", direction: "asc" }}
      />,
    );
    expect(sortedByName).toContain('aria-sort="ascending"');
    expect(sortedByName.indexOf("H-E-B Mueller Demo")).toBeLessThan(
      sortedByName.indexOf("Sprouts Austin"),
    );
    expect(sortedByName.indexOf("Sprouts Austin")).toBeLessThan(
      sortedByName.indexOf("Whole Foods Domain"),
    );
  });
});
