import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ChartBlock from "@/components/charts/ChartBlock";
import {
  alignPriorWeeklyValues,
  buildProgramExecutiveBrief,
  buildProgramReportCsv,
  computePriorDateWindow,
  formatPercentDelta,
  formatPointDelta,
  metricAxisTitle,
  transformSplitRowsByMetric,
  transformWeeklyByMetric,
} from "./programReportHelpers";
import {
  buildCampaignFunnel,
  campaignConversion,
} from "@/reports/campaignFunnel";

const here = dirname(fileURLToPath(import.meta.url));
const readRel = (rel: string) => readFileSync(join(here, rel), "utf8");

describe("Program Report, Charting, and Leave-Behind Upgrades", () => {
  it("computes equal-length prior date windows and delta badges accurately", () => {
    const prior = computePriorDateWindow("2026-11-02", "2026-12-01");
    expect(prior).toEqual({
      startDate: "2026-10-03",
      endDate: "2026-11-01",
      spanDays: 30,
      shortLabel: "prior 30d",
      longLabel: "the prior 30 days",
    });
    // A whole calendar month is compared with the month before it.
    expect(computePriorDateWindow("2026-03-01", "2026-03-31")).toEqual({
      startDate: "2026-02-01",
      endDate: "2026-02-28",
      spanDays: 28,
      shortLabel: "Feb 2026",
      longLabel: "February 2026",
    });

    expect(formatPercentDelta(1200, 1000, "prior 30d")).toEqual({
      text: "+20% vs prior 30d",
      direction: "up",
    });
    expect(formatPercentDelta(900, 1000, "prior 30d")).toEqual({
      text: "-10% vs prior 30d",
      direction: "down",
    });
    expect(formatPercentDelta(500, 0, "prior 30d")).toBeNull();

    expect(formatPointDelta(34.2, 31.8, "prior 90d")).toEqual({
      text: "+2.4 pts vs prior 90d",
      direction: "up",
    });
  });

  it("switches weekly and split rows cleanly across Sampled, Avg / event, and Events", () => {
    const weeks = [
      { weekStart: "2026-11-02", consumers: 300, recaps: 3 },
      { weekStart: "2026-11-09", consumers: 450, recaps: 5 },
    ];
    const avgTrend = transformWeeklyByMetric(weeks, "avg", new Date("2026-11-27T12:00:00Z"));
    expect(avgTrend.values).toEqual([100, 90]);

    const actTrend = transformWeeklyByMetric(
      weeks,
      "activations",
      new Date("2026-11-27T12:00:00Z"),
    );
    expect(actTrend.values).toEqual([3, 5]);

    // Two recaps on one event are one event; averages divide by sampled events.
    const shared = [
      {
        weekStart: "2026-11-02",
        consumers: 300,
        recaps: 3,
        approvedRecaps: 4,
        events: 2,
        approvedEvents: 3,
      },
    ];
    expect(transformWeeklyByMetric(shared, "activations").values).toEqual([3]);
    expect(transformWeeklyByMetric(shared, "avg").values).toEqual([150]);

    expect(
      alignPriorWeeklyValues(
        3,
        [
          { consumers: 200, recaps: 2 },
          { consumers: 250, recaps: 5 },
        ],
        "avg",
      ),
    ).toEqual([100, 50, null]);

    const stores = transformSplitRowsByMetric(
      [
        { label: "H-E-B #12", kind: "named", consumers: 240, recaps: 3 },
        { label: "Other", kind: "other", consumers: 90, recaps: 4 },
      ],
      "avg",
    );
    expect(stores).toEqual([{ label: "H-E-B #12", kind: "named", consumers: 80 }]);
    expect(metricAxisTitle("store", "avg").title).toBe(
      "Avg sampled per event by store",
    );
  });

  it("builds deterministic CSV and executive brief outputs for active report windows", () => {
    const payload = {
      brandName: "Feel Free",
      rangeLabel: "Last 90 days",
      startDate: "2026-08-29",
      endDate: "2026-11-27",
      consumersSampled: 4820,
      approvedRecaps: 44,
      unitsSold: 1410,
      conversionPct: 29.3,
      conversionBase: 4812,
      eventsRun: 46,
      samplesPerHour: 31.4,
      unitsPerHour: 9.2,
      byWeek: [
        {
          weekStart: "2026-11-09",
          consumers: 620,
          recaps: 6,
          approvedRecaps: 7,
          events: 5,
          approvedEvents: 6,
        },
      ],
      byStore: [{ label: "Sprouts Austin", kind: "named", consumers: 540, recaps: 4 }],
      byState: [{ label: "TX", kind: "named", consumers: 2900, recaps: 24 }],
      skus: [{ product: "Feel Free Classic", samples: 3100 }],
      topEfficiencyStores: [
        {
          label: "Sprouts Austin",
          recaps: 4,
          sold: 168,
          samplesPerHour: 33.8,
          unitsPerHour: 10.5,
        },
      ],
    };

    const csv = buildProgramReportCsv(payload);
    expect(csv).toContain("Program Performance Report,Feel Free");
    expect(csv).toContain("Units Sold (Retail & On-Premise),1410");
    expect(csv).toContain("Sprouts Austin,540,4,135");
    // New figures are added after the columns people already use.
    expect(csv).toContain("Conversion base (retail and on-premise),4812");
    expect(csv).toContain(
      "Week Starting,Consumers Sampled,Approved Recaps,Avg / Recap,Events,Avg / Event with a sample count",
    );
    expect(csv).toContain("2026-11-09,620,7,103,6,124");

    const brief = buildProgramExecutiveBrief(payload);
    expect(brief).toContain("Feel Free — Program Report");
    expect(brief).toContain("46, 44 approved recaps");
    expect(brief).toContain(
      "Retail and on-premise units sold: 1,410 of 4,812 counted for conversion, 29.3%",
    );
    // The printed percent is the printed units over the printed base.
    expect(((1410 / 4812) * 100).toFixed(1)).toBe("29.3");
    expect(
      buildProgramExecutiveBrief({ ...payload, conversionBase: 0 }),
    ).not.toContain("29.3%");
    expect(brief).toContain("31.4 samples/hr · 9.2 units sold/hr");
  });

  it("renders Chart ⇄ Table toggle on ChartBlock when tableRows are supplied", () => {
    const html = renderToStaticMarkup(
      <ChartBlock
        title="Consumers sampled by store"
        height={200}
        tableRows={[
          { label: "H-E-B #12", value: 240 },
          { label: "Sprouts", value: 180 },
        ]}
      >
        <div>plot</div>
      </ChartBlock>,
    );
    expect(html).toContain("Chart");
    expect(html).toContain("Table");
  });

  it("computes Campaign Report conversion funnel and fixes /report/:token PDF button contrast", () => {
    const kpis = {
      events: 10,
      recaps: 10,
      consumersReached: 1500,
      samplesDistributed: 1200,
      productsSold: 360,
      cansSold: 240,
      packsSold: 120,
      totalEngagements: 1500,
      firstTimeConsumers: 840,
      brandAwareConsumers: 360,
      willingToPurchase: 960,
    };

    expect(campaignConversion(kpis)).toEqual({
      pct: "30.0%",
      base: "samples handed out",
    });
    expect(
      campaignConversion({ productsSold: 300, samplesDistributed: 0, consumersReached: 1500 }),
    ).toEqual({ pct: "20.0%", base: "people reached" });
    const funnel = buildCampaignFunnel(kpis);
    expect(funnel.map((s) => s.key)).toEqual([
      "reached",
      "sampled",
      "first_time",
      "willing",
      "sold",
    ]);
    expect(funnel.find((s) => s.key === "sold")?.rateNote).toBe(
      "30.0% of samples handed out",
    );
    expect(funnel.find((s) => s.key === "willing")?.rateNote).toBe(
      "80% of samples handed out",
    );

    const publicReportSrc = readRel(
      "../../../public/reports/PublicCampaignReport.tsx",
    );
    expect(publicReportSrc).toContain('background: "#14160f"');
    expect(publicReportSrc).toContain('color: "#f6f6f2"');

    const campaignViewSrc = readRel("../../../reports/CampaignReportView.tsx");
    expect(campaignViewSrc).not.toContain("<SparkMark");
    expect(campaignViewSrc).toContain("Shopper trial & conversion funnel");

    const publicProgramSrc = readRel("../../../public/program/PublicProgram.tsx");
    expect(publicProgramSrc).toContain("PhotoLightbox");
    expect(publicProgramSrc).toContain("RecapKpiStrip");
  });

  it("consolidates SparkReports header & sticky toolbar, elevates 2-tier KPI summary, removes duplicate ShotsCard, and collapses ExecutiveSnapshotCard by default", () => {
    const reportsSrc = readRel("./SparkReports.tsx");
    expect(reportsSrc).toContain("Export &amp; share");
    expect(reportsSrc).toContain("Build buyer pack");
    expect(reportsSrc).toContain("PresentModeControl");
    expect(reportsSrc).toContain("Copy brief");
    expect(reportsSrc).toContain("Export CSV");
    expect(reportsSrc).toContain("Export PDF");
    expect(reportsSrc).toContain("Build deck");
    expect(reportsSrc).toContain("Share live link &amp; schedule");
    expect(reportsSrc).toContain("Buyer pack: share a frozen copy");
    expect(reportsSrc).toContain('aria-label="Date range and compare prior window"');
    expect(reportsSrc).toContain("Compare prior window");
    expect(reportsSrc).toContain("<ReportSectionNav");
    expect(reportsSrc).toContain("Program performance summary");

    // #report-kpis appears directly beneath the sticky toolbar, ahead of narrative cards,
    // while ExecutiveSnapshotCard is merged into the Share & monthly schedule sheet
    const toolbarIdx = reportsSrc.indexOf("spark-insights-range");
    const kpisIdx = reportsSrc.indexOf('id="report-kpis"');
    const briefIdx = reportsSrc.indexOf("<ProgramBriefCard");
    const storesIdx = reportsSrc.indexOf('id="report-velocity"');
    const shareSheetIdx = reportsSrc.indexOf('title="Share & monthly schedule"');
    const execIdx = reportsSrc.indexOf("<ExecutiveSnapshotCard");
    expect(toolbarIdx).toBeGreaterThan(0);
    expect(kpisIdx).toBeGreaterThan(toolbarIdx);
    expect(briefIdx).toBeGreaterThan(kpisIdx);
    expect(storesIdx).toBeGreaterThan(briefIdx);
    expect(shareSheetIdx).toBeGreaterThan(storesIdx);
    expect(execIdx).toBeGreaterThan(shareSheetIdx);

    // Visual dual-month calendar (react-day-picker) replaces raw <input type="date"> fields,
    // and ReportSubscriptionToggle is replaced by ExecutiveSnapshotCard inside Share & schedule
    expect(reportsSrc).toContain("DayPicker");
    expect(reportsSrc).toContain("numberOfMonths={2}");
    expect(reportsSrc).not.toContain('type="date"');
    expect(reportsSrc).not.toContain("ReportSubscriptionToggle");

    // 2-tier KPI card: --spark-surface-2 inset headline tier above hairline-divided supporting tier
    const kpiSection = reportsSrc.slice(kpisIdx, briefIdx);
    expect(kpiSection).toContain('background: "var(--spark-surface-2)"');
    expect(kpiSection).toContain("PeriodUnitsSoldHeadline");
    expect(kpiSection).toContain("PeriodConversionSupport");
    expect(kpiSection).toContain('eventsOnlyProgram ? "md:grid-cols-3" : "md:grid-cols-4"');

    // Duplicate pre-KPI ShotsCard removed from ReportEvidenceStrip
    const evidenceSrc = readRel("./ReportEvidenceStrip.tsx");
    expect(evidenceSrc).toContain("VoiceCard");
    expect(evidenceSrc).not.toContain("ShotsCard");
    expect(evidenceSrc).not.toContain("Best field shots");

    // ExecutiveSnapshotCard collapses its preview (including its monthly KPI grid) by default
    const execSrc = readRel("./ExecutiveSnapshotCard.tsx");
    expect(execSrc).toContain("const [previewOpen, setPreviewOpen] = useState(false);");
    const previewGateIdx = execSrc.indexOf("{previewOpen ? (");
    const snapKpisIdx = execSrc.indexOf("snap.kpis.map");
    expect(previewGateIdx).toBeGreaterThan(0);
    expect(snapKpisIdx).toBeGreaterThan(previewGateIdx);
  });
});
