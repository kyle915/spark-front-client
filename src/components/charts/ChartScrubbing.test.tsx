import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ChartBlock from "./ChartBlock";
import ChartCard from "./ChartCard";
import { ChartHeadlineMetric } from "./ChartHeadlineMetric";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "../..");
const readSrc = (rel: string) => readFileSync(join(srcRoot, rel), "utf8");

describe("ChartHeadlineMetric, ChartCard, and ChartBlock scrubbing SSR & wiring", () => {
  it("renders ChartHeadlineMetric resting and hovering states cleanly via SSR", () => {
    const restingHtml = renderToStaticMarkup(
      <ChartHeadlineMetric
        readout={{
          value: 1290,
          contextLabel: "12-week total",
          delta: { direction: "up", label: "+24%", sublabel: "vs prior 90d" },
          isHovering: false,
          note: null,
        }}
      />,
    );
    expect(restingHtml).toContain("1,290");
    expect(restingHtml).toContain("12-week total");
    expect(restingHtml).toContain("+24%");
    expect(restingHtml).toContain("vs prior 90d");
    expect(restingHtml).not.toMatch(/\bNaN\b|\bInfinity\b/);

    const hoveringHtml = renderToStaticMarkup(
      <ChartHeadlineMetric
        readout={{
          value: 145,
          contextLabel: "Nov 2",
          delta: null,
          isHovering: true,
          note: "First week",
        }}
      />,
    );
    expect(hoveringHtml).toContain("145");
    expect(hoveringHtml).toContain("Nov 2");
    expect(hoveringHtml).toContain("First week");
    expect(hoveringHtml).not.toMatch(/\bNaN\b|\bInfinity\b/);
  });

  it("renders optional headline on ChartCard and preserves backwards compatibility when omitted", () => {
    const withHeadline = renderToStaticMarkup(
      <ChartCard
        title="Requests per week"
        subtitle="Inbound activation volume."
        headline={
          <ChartHeadlineMetric
            readout={{
              value: 48,
              contextLabel: "13-week total",
              delta: null,
              isHovering: false,
              note: null,
            }}
          />
        }
      >
        <div>chart body</div>
      </ChartCard>,
    );
    expect(withHeadline).toContain("Requests per week");
    expect(withHeadline).toContain("48");
    expect(withHeadline).toContain("13-week total");
    expect(withHeadline).toContain("chart body");

    const withoutHeadline = renderToStaticMarkup(
      <ChartCard title="Legacy chart">
        <div>legacy body</div>
      </ChartCard>,
    );
    expect(withoutHeadline).toContain("Legacy chart");
    expect(withoutHeadline).toContain("legacy body");
    expect(withoutHeadline).not.toContain("spark-ops-reel");
  });

  it("renders optional headline on ChartBlock with tableRows and keeps legacy callers intact", () => {
    const html = renderToStaticMarkup(
      <ChartBlock
        title="Consumers sampled per week"
        height={224}
        headline={
          <ChartHeadlineMetric
            readout={{
              value: 1290,
              contextLabel: "6-week total",
              delta: { direction: "flat", label: "New", sublabel: "vs 0 prev wk" },
              isHovering: true,
              note: null,
            }}
          />
        }
        tableRows={[
          { label: "Nov 2", value: 210 },
          { label: "Nov 9", value: 340 },
        ]}
      >
        <div>line canvas</div>
      </ChartBlock>,
    );
    expect(html).toContain("Consumers sampled per week");
    expect(html).toContain("1,290");
    expect(html).toContain("6-week total");
    expect(html).toContain("New");
    expect(html).toContain("Chart");
    expect(html).toContain("Table");
  });

  it("wires ref-guarded hover, native canvas mouseleave, and Chart/Table reset in ConsumerCharts and SparkReports", () => {
    const consumerCharts = readSrc("components/charts/ConsumerCharts.tsx");
    expect(consumerCharts).toContain("ChartHeadlineMetric");
    expect(consumerCharts).toContain("computeWeeklyScrubReadout");
    expect(consumerCharts).toContain("lastHoveredIndexRef");
    expect(consumerCharts).toContain('addEventListener("mouseleave"');
    expect(consumerCharts).toContain("onModeChange={handleModeChange}");
    expect(consumerCharts).toContain("onPlotMouseLeave={resetHover}");

    const sparkReports = readSrc("components/pages/reports/SparkReports.tsx");
    expect(sparkReports).toContain("RequestsPerWeekCard");
    expect(sparkReports).toContain("ChartHeadlineMetric");
    expect(sparkReports).toContain("computeWeeklyScrubReadout");
    expect(sparkReports).toContain("lastHoveredIndexRef");
    expect(sparkReports).toContain('addEventListener("mouseleave"');
    expect(sparkReports).toContain("onPlotMouseLeave={resetHover}");
  });
});
