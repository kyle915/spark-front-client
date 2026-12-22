import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Chart } from "chart.js";
import { ChartHoverCard } from "@/components/charts/ChartHoverCard";
import ChartBlock from "@/components/charts/ChartBlock";
import { WeeklyPlot } from "@/components/charts/ConsumerCharts";
import { RankedBarList } from "@/components/charts/RankedBarList";
import {
  buildHoverComparisonCardData,
  horizontalReferenceLinePlugin,
  labelledPoints,
  percentLabel,
  seriesColor,
  valueLabels,
} from "@/lib/sparkChart";
import {
  buildCardFilename,
  cardDimensionsFor,
  downloadBrandedCard,
  renderBrandedCardCanvas,
  renderBrandedCardPng,
  type RankedBarsCardSpec,
} from "@/shared/copyBrandedCard";
import {
  BuyerReportKeyTakeaways,
  type BuyerReportTakeawayRowLike,
} from "@/pilot/BuyerReportPage";
import {
  SkuComparisonMatrix,
  SkuScorecardTable,
} from "@/components/pages/reports/SkuScorecardPage";
import {
  computeDeckWinners,
  type SkuScorecardItemLike,
} from "@/components/pages/reports/skuScorecardHelpers";
import type { ConsumerBreakdown } from "@/hooks/useConsumerBreakdown";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function createMockCanvasEnv() {
  const canvases: Array<{
    width: number;
    height: number;
    ops: string[];
    texts: string[];
    fillStyles: string[];
  }> = [];

  const createCanvas = (w: number, h: number): HTMLCanvasElement => {
    const ops: string[] = [];
    const texts: string[] = [];
    const fillStyles: string[] = [];
    const ctx = {
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      font: "",
      textBaseline: "alphabetic",
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      scale: (sx: number, sy: number) => ops.push(`scale:${sx},${sy}`),
      fillRect: () => {
        ops.push("fillRect");
        fillStyles.push(String(ctx.fillStyle));
      },
      beginPath: () => ops.push("beginPath"),
      moveTo: () => ops.push("moveTo"),
      lineTo: () => ops.push("lineTo"),
      quadraticCurveTo: () => ops.push("quadraticCurveTo"),
      closePath: () => ops.push("closePath"),
      fill: () => {
        ops.push("fill");
        fillStyles.push(String(ctx.fillStyle));
      },
      stroke: () => ops.push("stroke"),
      clip: () => ops.push("clip"),
      fillText: (text: string) => {
        ops.push("fillText");
        texts.push(text);
      },
      measureText: (text: string) => ({ width: text.length * 8 }),
      drawImage: () => ops.push("drawImage"),
    } as unknown as CanvasRenderingContext2D;

    const record = { width: w, height: h, ops, texts, fillStyles };
    canvases.push(record);

    return {
      get width() {
        return record.width;
      },
      set width(val: number) {
        record.width = val;
      },
      get height() {
        return record.height;
      },
      set height(val: number) {
        record.height = val;
      },
      getContext: (type: string) => (type === "2d" ? ctx : null),
      toBlob: (cb: BlobCallback, mime?: string) => {
        cb(new Blob(["mock-ranked-bars-png"], { type: mime || "image/png" }));
      },
    } as unknown as HTMLCanvasElement;
  };

  return { createCanvas, canvases };
}

describe("Wave 14 #1A & #4A: Dual-axis ChartHoverCard overlay readout & mobile top-docking", () => {
  it("renders optional secondary overlay row with colored dot, tabular value, and WoW delta + mobile docking classes", () => {
    const data = buildHoverComparisonCardData({
      label: "Nov 9",
      current: 640,
      prior: 520,
      priorLabel: "Prev wk",
      isProvisional: false,
    });

    const html = renderToStaticMarkup(
      <ChartHoverCard
        data={data}
        xPct={60}
        overlay={{
          label: "Units sold",
          value: "184",
          deltaText: "+22% WoW",
          color: seriesColor(0),
        }}
      />,
    );

    expect(html).toContain('data-chart-hover-card="true"');
    expect(html).toContain('data-chart-hover-overlay="true"');
    expect(html).toContain("Units sold");
    expect(html).toContain("184");
    expect(html).toContain("+22% WoW");
    expect(html).toContain(seriesColor(0));
    expect(html).toContain("max-sm:static");
    expect(html).toContain("max-sm:w-full");
    expect(html).toContain("max-sm:mb-2");
    expect(html).toContain("max-sm:translate-x-0");
    expect(html).toContain("--spark-hover-left:60%");
    expect(html).not.toMatch(/\bNaN\b|\bInfinity\b/);

    // Without overlay prop, omits the secondary overlay section cleanly.
    const noOverlayHtml = renderToStaticMarkup(<ChartHoverCard data={data} xPct={20} />);
    expect(noOverlayHtml).not.toContain('data-chart-hover-overlay="true"');
  });

  it("renders WeeklyPlot dual-axis hover overlay for sold, conversion, and activations metrics", () => {
    const breakdown: ConsumerBreakdown = {
      total: 980,
      recaps: 14,
      storeCount: 6,
      stateCount: 2,
      byWeek: [
        { weekStart: "2026-11-02", consumers: 420, recaps: 6 },
        { weekStart: "2026-11-09", consumers: 560, recaps: 8 },
      ],
      byStore: [],
      byRetailer: [],
      retailerCount: 0,
      byState: [],
    };
    const weeklyUnitsSeries = [
      { weekStart: "2026-11-02", unitsSold: 100, conversionPct: 23.8 },
      { weekStart: "2026-11-09", unitsSold: 150, conversionPct: 26.8 },
    ];

    const soldHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WeeklyPlot
          tenantId="t1"
          startDate="2026-11-02"
          endDate="2026-11-15"
          breakdown={breakdown}
          metric="sampled"
          overlayMetric="sold"
          weeklyUnitsSeries={weeklyUnitsSeries}
          initialHoveredIndex={1}
        />
      </MemoryRouter>,
    );
    expect(soldHtml).toContain('data-chart-hover-overlay="true"');
    expect(soldHtml).toContain("Units sold");
    expect(soldHtml).toContain("150");
    expect(soldHtml).toContain("+50% WoW");
    expect(soldHtml).toContain("560");

    const convHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WeeklyPlot
          tenantId="t1"
          startDate="2026-11-02"
          endDate="2026-11-15"
          breakdown={breakdown}
          metric="sampled"
          overlayMetric="conversion"
          weeklyUnitsSeries={weeklyUnitsSeries}
          initialHoveredIndex={1}
        />
      </MemoryRouter>,
    );
    expect(convHtml).toContain("Conversion %");
    expect(convHtml).toContain("26.8%");
    expect(convHtml).toContain("+3.0pp WoW");
  });
});

describe("Wave 14 #1B & #2B: WeeklyPlot hover guard, sparse-series markers/labels & Week Drill-Down sheet", () => {
  it("labels only non-zero points for sparse series (<= 3 active weeks) and suppresses per-pixel re-renders", () => {
    expect(labelledPoints([0, 85, 0, 140, 0, 0], "nonzero")).toEqual([1, 3]);
    expect(labelledPoints([0, null, 0], "nonzero")).toEqual([]);

    const fillText = vi.fn();
    const sparsePlugin = valueLabels("nonzero");
    sparsePlugin.afterDatasetsDraw?.(
      {
        width: 400,
        ctx: {
          save: vi.fn(),
          restore: vi.fn(),
          font: "",
          fillStyle: "",
          textAlign: "",
          textBaseline: "",
          measureText: (t: string) => ({ width: t.length * 7 }),
          fillText,
        },
        options: { indexAxis: "x" },
        data: { datasets: [{ data: [0, 85, 0, 140], borderColor: "#14160f" }] },
        getDatasetMeta: () => ({
          hidden: false,
          data: [
            { x: 40, y: 180 },
            { x: 140, y: 90 },
            { x: 240, y: 180 },
            { x: 340, y: 50 },
          ],
        }),
      } as unknown as Chart<"line">,
      {} as never,
      {},
      false,
    );
    expect(fillText).toHaveBeenCalledTimes(2);
    expect(fillText.mock.calls.map((c) => c[0])).toEqual(["85", "140"]);

    const src = readSrc("src/components/charts/ConsumerCharts.tsx");
    expect(src).toContain("lastHoveredXPctRef");
    expect(src).toContain("if (lastHoveredIndexRef.current === next)");
    expect(src).toContain("Math.abs(xPct - lastHoveredXPctRef.current) >= 2");
    expect(src).toContain("nonZeroWeeks > 0 && nonZeroWeeks <= 3");
    expect(src).toContain('type: "bar"');
    expect(src).toContain("isPartWeek(i) ? provisionalFill : ink");
    expect(src).toContain("isSparseSeries ? nonZeroValues : currentWeekEmpty ? lastNonZeroValue : lastValue");
  });

  it("wires click drill-down SparkSheet with pointer cursor and 1-click approved recaps link", () => {
    const src = readSrc("src/components/charts/ConsumerCharts.tsx");
    expect(src).toContain('data-testid="weekly-plot-drilldown-sheet"');
    expect(src).toContain("onClick");
    expect(src).toContain('chart.canvas.style.cursor = elements.length > 0 ? "pointer" : "default"');
    expect(src).toContain("/recaps/list?from=");
    expect(src).toContain("&status=approved");
    expect(src).toContain("SparkSheet");
  });
});

describe("Wave 14 #1C: Ranked-bars PNG card export & ChartBlock canvas-free Save PNG", () => {
  it("renders a 1200×760 warm editorial ranked-bars PNG card at 2× DPR with values, % shares, and IGNITE · SPARK mark", async () => {
    const spec: RankedBarsCardSpec = {
      kind: "ranked-bars",
      brandName: "Brew Dr. Kombucha",
      title: "Consumers sampled by store",
      subtitle: "Consumers sampled · Last 30 days",
      valueHeader: "Consumers sampled",
      total: 1000,
      rows: [
        { label: "Whole Foods Market — Lamar", value: 450, sharePct: 45 },
        { label: "H-E-B Mueller Market District", value: 350, sharePct: 35 },
        { label: "Sprouts Farmers Market — South", value: 200, sharePct: 20 },
      ],
    };

    expect(cardDimensionsFor(spec)).toEqual({ width: 1200, height: 760 });
    expect(buildCardFilename(spec)).toBe(
      "brew-dr-kombucha-consumers-sampled-by-store-spark-card.png",
    );

    const env = createMockCanvasEnv();
    const canvas = await renderBrandedCardCanvas(spec, {
      dpr: 2,
      createCanvas: env.createCanvas,
      loadImage: async () => null,
      waitForFonts: async () => undefined,
    });

    expect(canvas.width).toBe(2400);
    expect(canvas.height).toBe(1520);
    const drawn = env.canvases[0];
    expect(drawn.fillStyles).toContain("#FAF9F5");
    expect(drawn.texts).toContain("Consumers sampled by store");
    expect(drawn.texts).toContain("Whole Foods Market — Lamar");
    expect(drawn.texts).toContain("450");
    expect(drawn.texts).toContain("45.0%");
    expect(drawn.texts).toContain("H-E-B Mueller Market District");
    expect(drawn.texts).toContain("IGNITE · SPARK");

    const blob = await renderBrandedCardPng(spec, {
      createCanvas: env.createCanvas,
      loadImage: async () => null,
      waitForFonts: async () => undefined,
    });
    expect(blob.type).toBe("image/png");

    const downloadBlob = vi.fn();
    const result = await downloadBrandedCard(spec, {
      renderPng: async () => blob,
      downloadBlob,
    });
    expect(result.outcome).toBe("downloaded");
    expect(downloadBlob).toHaveBeenCalledWith(blob, buildCardFilename(spec));
  });

  it("shows Save PNG button on ChartBlock for HTML RankedBarList even with no <canvas>", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ChartBlock
          title="Consumers sampled by store"
          height={180}
          autoHeight
          categoryHeader="Store"
          valueHeader="Consumers sampled"
          tableRows={[
            { label: "Whole Foods Lamar", value: 450 },
            { label: "H-E-B Mueller", value: 350 },
          ]}
        >
          <RankedBarList
            mode="absolute"
            total={800}
            rows={[
              { key: "1", label: "Whole Foods Lamar", value: 450 },
              { key: "2", label: "H-E-B Mueller", value: 350 },
            ]}
          />
        </ChartBlock>
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="chart-save-png-btn"');
    expect(html).toContain("Save Consumers sampled by store as PNG");
    expect(html).toContain('aria-label="More actions for Consumers sampled by store"');

    const blockSrc = readSrc("src/components/charts/ChartBlock.tsx");
    expect(blockSrc).toContain('kind: "ranked-bars"');
    expect(blockSrc).toContain("downloadBrandedCard");
  });
});

describe("Wave 14 #3A: horizontalReferenceLinePlugin & pilot page benchmarks, explainers, and stacked pacing", () => {
  it("draws dashed reference line and pill label on both y-axis (vertical) and x-axis (horizontal) charts", () => {
    const runDraw = (axis: "y" | "x", value: number, label: string, pixel: number) => {
      const moveTo = vi.fn();
      const lineTo = vi.fn();
      const setLineDash = vi.fn();
      const fillText = vi.fn();
      const stroke = vi.fn();
      const plugin = horizontalReferenceLinePlugin({ value, label, axis });
      plugin.afterDatasetsDraw?.(
        {
          ctx: {
            save: vi.fn(),
            restore: vi.fn(),
            beginPath: vi.fn(),
            moveTo,
            lineTo,
            setLineDash,
            stroke,
            fill: vi.fn(),
            rect: vi.fn(),
            roundRect: vi.fn(),
            fillText,
            measureText: (t: string) => ({ width: t.length * 7 }),
            font: "",
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 0,
            textAlign: "",
            textBaseline: "",
          },
          chartArea: { left: 40, right: 360, top: 24, bottom: 200 },
          scales: {
            [axis]: {
              getPixelForValue: () => pixel,
            },
          },
        } as unknown as Chart<"bar">,
        {} as never,
        {},
        false,
      );
      return { moveTo, lineTo, setLineDash, fillText, stroke };
    };

    const yRes = runDraw("y", 85, "85% OSA target", 64);
    expect(yRes.setLineDash).toHaveBeenCalledWith([4, 4]);
    expect(yRes.moveTo).toHaveBeenCalledWith(40, 64.5);
    expect(yRes.lineTo).toHaveBeenCalledWith(360, 64.5);
    expect(yRes.fillText.mock.calls[0]?.[0]).toBe("85% OSA target");

    const xRes = runDraw("x", 85, "85% OSA target", 280);
    expect(xRes.setLineDash).toHaveBeenCalledWith([4, 4]);
    expect(xRes.moveTo).toHaveBeenCalledWith(280.5, 24);
    expect(xRes.lineTo).toHaveBeenCalledWith(280.5, 200);
    expect(xRes.fillText.mock.calls[0]?.[0]).toBe("85% OSA target");

    // Out-of-bounds value skips drawing cleanly
    const oob = runDraw("y", 85, "85% OSA target", -40);
    expect(oob.stroke).not.toHaveBeenCalled();
  });

  it("wires 85% OSA targets, percentLabel on OSA by market, explainers & sticky col 1 in ShelfVoicePage", () => {
    const src = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(src).toContain("horizontalReferenceLinePlugin");
    expect(src).toContain('"85% OSA target"');
    expect(src).toContain('axis: "y"');
    expect(src).toContain('axis: "x"');
    expect(src).toContain('valueLabels("all", percentLabel)');
    expect(src).toContain("horizontal: true,\n                  format: percentLabel");
    expect(src).toContain('id="osa"');
    expect(src).toContain('id="price-tag"');
    expect(src).toContain('id="oos-gap-vs-not-found"');
    expect(src).toContain("sticky left-0 z-[1]");
    expect(percentLabel(92)).toBe("92%");
  });

  it("wires POS baseline reference line and Adjusted POS / Crew bought / Withheld / Halo Multiple explainers in RetailerPosPage", () => {
    const src = readSrc("src/pilot/RetailerPosPage.tsx");
    expect(src).toContain("horizontalReferenceLinePlugin");
    expect(src).toContain("Baseline ${haloBaseline} u/wk");
    expect(src).toContain('id="adjusted-pos"');
    expect(src).toContain('id="crew-bought"');
    expect(src).toContain('id="withheld"');
    expect(src).toContain('id="halo-multiple"');
  });

  it("converts RoiPacingPage monthly pacing chart to stacked Spent + Committed with Target line overlay and NTB explainer", () => {
    const src = readSrc("src/pilot/RoiPacingPage.tsx");
    expect(src).toContain("stacked: true");
    expect(src).toContain('stack: "spend"');
    expect(src).toContain('type: "line" as const');
    expect(src).toContain('stack: "target"');
    expect(src).toContain('id="ntb"');
    expect(src).toContain("New-to-Brand (NTB)");
  });
});

describe("Wave 14 #4A: Sticky headers/columns & Key Takeaways on DemoCosts, BuyerReport, and SkuScorecard", () => {
  it("adds sticky header, sticky column 1, and Supported vs Known + Unknown explainer on DemoCostsPage", () => {
    const src = readSrc("src/pilot/DemoCostsPage.tsx");
    expect(src).toContain("sticky top-0 z-[2]");
    expect(src).toContain("sticky left-0 z-[1]");
    expect(src).toContain('id="supported-vs-known"');
    expect(src).toContain("Supported Cost vs. Known + Unknown Cost");
  });

  it("renders BuyerReportKeyTakeaways strip with top velocity door, avg u/visit, and standout opportunity + sticky table chrome", () => {
    const rows: BuyerReportTakeawayRowLike[] = [
      {
        storeLabel: "Whole Foods — Lamar",
        retailerBanner: "Whole Foods",
        market: "Austin, TX",
        visitCount: 3,
        repObservedUnits: 108,
        adjustedRegisterUnits: 290,
        recommendationSummary: "Rebook weekend slot",
        recommendationId: "rec-1",
        currentActionType: null,
      },
      {
        storeLabel: "H-E-B Mueller",
        retailerBanner: "H-E-B",
        market: "Austin, TX",
        visitCount: 2,
        repObservedUnits: 44,
        adjustedRegisterUnits: null,
        recommendationSummary: null,
        recommendationId: null,
        currentActionType: null,
      },
    ];

    const html = renderToStaticMarkup(
      <BuyerReportKeyTakeaways
        rows={rows}
        avgUnitsPerVisit={30.4}
        medianUnitsPerVisit={29.0}
      />,
    );
    expect(html).toContain('data-testid="buyer-report-key-takeaways"');
    expect(html).toContain("Whole Foods — Lamar");
    expect(html).toContain("36.0 u/visit");
    expect(html).toContain("30.4 u/visit");
    expect(html).toContain("1 door ready for action");
    expect(html).not.toMatch(/\bNaN\b|\bInfinity\b/);

    const src = readSrc("src/pilot/BuyerReportPage.tsx");
    expect(src).toContain("sticky top-0 z-[2]");
    expect(src).toContain("sticky left-0 z-[1]");
    expect(src).toContain("<BuyerReportKeyTakeaways");
  });

  it("names no standout store when nothing sold", () => {
    const html = renderToStaticMarkup(
      <BuyerReportKeyTakeaways
        rows={[
          {
            storeLabel: "H-E-B Mueller",
            retailerBanner: "H-E-B",
            market: "Austin, TX",
            visitCount: 2,
            repObservedUnits: 0,
            adjustedRegisterUnits: null,
            recommendationSummary: "Rebook weekend slot",
            recommendationId: "rec-1",
            currentActionType: null,
          },
        ]}
        avgUnitsPerVisit={0}
        medianUnitsPerVisit={0}
      />,
    );
    expect(html).toBe("");
  });

  it("renders sticky column 1 in SkuComparisonMatrix & SkuScorecardTable plus deterministic Key Takeaways strip", () => {
    const items: SkuScorecardItemLike[] = [
      {
        productId: "sku-1",
        productName: "Mango Chainsaw 12oz",
        category: "Sparkling",
        imageUrl: null,
        demosCount: 10,
        samplesCount: 1000,
        unitsSold: 300,
        priorUnitsSold: 250,
        unitsDeltaPct: 20,
        unitsPerDemo: 30,
        conversionPct: 30.0,
        conversionDeltaPp: 2.5,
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
        feedbackThemes: [],
        sampleQuotes: [],
      },
      {
        productId: "sku-2",
        productName: "Severed Lime 12oz",
        category: "Sparkling",
        imageUrl: null,
        demosCount: 6,
        samplesCount: 500,
        unitsSold: 180,
        priorUnitsSold: 100,
        unitsDeltaPct: 80,
        unitsPerDemo: 30,
        conversionPct: 36.0,
        conversionDeltaPp: 4.5,
        firstTimePct: 68.0,
        themesSource: "ai",
        topRetailers: [],
        feedbackThemes: [],
        sampleQuotes: [],
      },
    ];

    const matrixHtml = renderToStaticMarkup(
      <SkuComparisonMatrix
        items={items}
        winners={computeDeckWinners(items)}
        showRateColors
      />,
    );
    expect(matrixHtml).toContain("sticky left-0 z-[2]");
    expect(matrixHtml).toContain("sticky left-0 z-[1]");

    const tableHtml = renderToStaticMarkup(
      <SkuScorecardTable
        items={items}
        totalCount={2}
        activeComparisonIds={["sku-1", "sku-2"]}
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
    expect(tableHtml).toContain('data-testid="sku-scorecard-key-takeaways"');
    expect(tableHtml).toContain("Top-Converting SKU");
    expect(tableHtml).toContain("Severed Lime 12oz · 36.0%");
    expect(tableHtml).toContain("Top Volume Driver");
    expect(tableHtml).toContain("Mango Chainsaw 12oz · 300 sold");
    expect(tableHtml).toContain("62.5% of SKU-attributed units sold");
    expect(tableHtml).toContain("Biggest Period Mover");
    expect(tableHtml).toContain("Severed Lime 12oz (+80% units)");
    expect(tableHtml).toContain("sticky left-0 z-[1]");
    expect(tableHtml).not.toMatch(/\bNaN\b|\bInfinity\b/);
  });
});
