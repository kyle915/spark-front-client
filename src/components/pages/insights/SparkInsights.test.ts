import { describe, expect, it } from "vitest";
import { computeStackedMixSegments } from "@/components/insights/pacingAndFunnelMath";
import {
  groupRecommendations,
  insightLabel,
  insightStatusLine,
  visibleInsights,
} from "@/lib/storeInsights";
import {
  comparisonPeriodForRange,
  computeInsightsDateWindow,
  filterTimelineEventsByState,
  formatInsightsSummaryCopy,
  INSIGHTS_RANGES,
  normalizeActivationMixBuckets,
  resolveInsightsRedirectTarget,
  stageRangeForInsightsRange,
} from "./insightsHelpers";

describe("insightsHelpers — date range & comparison mapping", () => {
  const refDate = new Date(2026, 6, 15, 19, 45, 0); // 2026-07-15 local evening

  it("exposes all 4 range options and maps comparison + stage ranges", () => {
    expect(INSIGHTS_RANGES.map((r) => r.key)).toEqual([
      "7d",
      "30d",
      "qtd",
      "ytd",
    ]);
    expect(comparisonPeriodForRange("7d")).toBe("month");
    expect(comparisonPeriodForRange("30d")).toBe("month");
    expect(comparisonPeriodForRange("qtd")).toBe("quarter");
    expect(comparisonPeriodForRange("ytd")).toBe("year");

    expect(stageRangeForInsightsRange("7d")).toBe("7d");
    expect(stageRangeForInsightsRange("30d")).toBe("30d");
    expect(stageRangeForInsightsRange("qtd")).toBe("90d");
    expect(stageRangeForInsightsRange("ytd")).toBe("ytd");
  });

  it("computes local calendar windows cleanly for 7d, 30d, qtd (90d), and ytd", () => {
    const w7 = computeInsightsDateWindow("7d", refDate);
    expect(w7.startDate).toBe("2026-07-08");
    expect(w7.endDate).toBe("2026-07-15");
    expect(w7.rangeLabel).toBe("7d");
    expect(w7.filters).toEqual({
      distributorIds: [],
      rmmAsignedId: null,
      quarter: null,
      startDate: "2026-07-08",
      endDate: "2026-07-15",
    });

    const w30 = computeInsightsDateWindow("30d", refDate);
    expect(w30.startDate).toBe("2026-06-15");
    expect(w30.endDate).toBe("2026-07-15");

    const w90 = computeInsightsDateWindow("qtd", refDate);
    expect(w90.startDate).toBe("2026-04-16");
    expect(w90.endDate).toBe("2026-07-15");
    expect(w90.rangeLabel).toBe("90d");
    expect(w90.comparisonPeriod).toBe("quarter");

    const wytd = computeInsightsDateWindow("ytd", refDate);
    expect(wytd.startDate).toBe("2026-01-01");
    expect(wytd.endDate).toBe("2026-07-15");
    expect(wytd.rangeLabel).toBe("YTD");
  });

  it("wraps cleanly across year boundary for early-January windows", () => {
    const jan3 = new Date(2026, 0, 3, 18, 0, 0);
    const w7 = computeInsightsDateWindow("7d", jan3);
    expect(w7.startDate).toBe("2025-12-27");
    expect(w7.endDate).toBe("2026-01-03");
  });
});

describe("insightsHelpers — timeline filtering, activation mix & redirect", () => {
  const timeline = [
    { name: "Whole Foods #104", location: "Austin, TX", status: "Recapped" },
    { name: "Sprouts #218", location: "Denver, CO", status: "Today" },
    { name: "Central Market", location: "Dallas, tx", status: "Upcoming" },
    { name: "Unknown Venue", location: null, status: "Recapped" },
  ];

  it("filters timeline events by state case-insensitively and returns all when cleared", () => {
    expect(filterTimelineEventsByState(timeline, null)).toHaveLength(4);
    expect(filterTimelineEventsByState(timeline, "   ")).toHaveLength(4);
    expect(
      filterTimelineEventsByState(timeline, "tx").map((e) => e.name),
    ).toEqual(["Whole Foods #104", "Central Market"]);
    expect(
      filterTimelineEventsByState(timeline, "CA"),
    ).toEqual([]);
  });

  it("normalizes activation mix buckets and computes stacked bar segments", () => {
    const normalized = normalizeActivationMixBuckets([
      { key: "retail", count: 18 },
      { key: "event", count: 2 },
    ]);
    expect(normalized).toEqual([
      { key: "retail", label: "Retail demos", count: 18 },
      { key: "onprem", label: "On-prem samplings", count: 0 },
      { key: "event", label: "Events", count: 2 },
    ]);

    const stacked = computeStackedMixSegments([
      { key: "retail", label: "Retail", count: 18 },
      { key: "onprem", label: "On-Premise", count: 0 },
      { key: "event", label: "Event", count: 2 },
      { key: "other", label: "Other", count: 0 },
    ]);
    expect(stacked.total).toBe(20);
    expect(stacked.demoted).toBe(false);
    // "other" with 0 count is omitted from the display bar
    expect(stacked.segments.map((s) => s.key)).toEqual([
      "retail",
      "onprem",
      "event",
    ]);
    expect(stacked.segments[0]).toMatchObject({ sharePct: 90, active: true });
    expect(stacked.segments[1]).toMatchObject({ sharePct: 0, active: false });
    expect(stacked.segments[2]).toMatchObject({ sharePct: 10, active: true });

    // Empty / all-zero buckets demote gracefully
    const emptyStacked = computeStackedMixSegments(
      normalizeActivationMixBuckets(null),
    );
    expect(emptyStacked.total).toBe(0);
    expect(emptyStacked.demoted).toBe(true);
  });

  it("routes legacy /insights bookmarks to the right role dashboard #performance anchor", () => {
    expect(resolveInsightsRedirectTarget(true)).toEqual({
      pathname: "/client-dashboard",
      hash: "performance",
    });
    expect(resolveInsightsRedirectTarget(false)).toEqual({
      pathname: "/",
      hash: "performance",
    });
  });
});

describe("insightsHelpers — store insights grouping, status & Slack summary copy", () => {
  it("filters drafts for clients and groups recommendations into goBack + priority-ordered fix", () => {
    const items = [
      { id: "1", code: "low_sales", isDraft: false },
      { id: "2", code: "top_store", isDraft: false },
      { id: "3", code: "repeat_no_product", isDraft: false },
      { id: "4", code: "sku_retailer_mismatch", isDraft: true },
      { id: "5", code: "store_fatigue_rebook", isDraft: false },
      { id: "6", code: "unknown_code", isDraft: false },
    ];

    const clientVisible = visibleInsights(items, true);
    expect(clientVisible.map((i) => i.id)).toEqual(["1", "2", "3", "5", "6"]);
    expect(visibleInsights(items, false)).toHaveLength(6);

    const grouped = groupRecommendations(clientVisible);
    expect(grouped.goBack.map((i) => i.code)).toEqual(["top_store"]);
    // Fix items are sorted by FIX_CODES priority: repeat_no_product -> low_sales -> store_fatigue_rebook
    expect(grouped.fix.map((i) => i.code)).toEqual([
      "repeat_no_product",
      "low_sales",
      "store_fatigue_rebook",
    ]);

    expect(insightLabel("repeat_no_product")).toBe("No product");
    expect(insightLabel("unrecognized")).toBe("Finding");
    expect(
      insightStatusLine({ status: "published", reviewedByName: "Nena" }),
    ).toBe("Published by Nena");
    expect(insightStatusLine({ status: "hidden" })).toBe("Hidden");
    expect(insightStatusLine({ status: "draft" })).toBe("Draft");
  });

  it("formats Slack-ready insights summary with conversion, 7-day pace, and target-bearing goals", () => {
    const text = formatInsightsSummaryCopy({
      rangeLabel: "30d",
      startDate: "2026-06-15",
      endDate: "2026-07-15",
      conversion: { sold: 120, engagements: 400, pct: 30 },
      activationBuckets: [
        { key: "retail", count: 10 },
        { key: "onprem", count: 3 },
        { key: "event", count: 2 },
      ],
      skuItems: [
        { product: "Citrus Spark 12oz", samples: 300 },
        { product: "Berry Reserve 12oz", samples: 100 },
      ],
      totalSamples: 400,
      executiveSummary: {
        periodLabel: "Jul 9 – Jul 15",
        recapCount: 6,
        recapCountDeltaChip: "+2 vs prior",
        consumerReach: 510,
        samplesDistributed: 490,
        consumerReachDeltaChip: "+14%",
      },
      goalYear: 2026,
      goalItems: [
        { label: "Retail Demos", current: 75, target: 100, pacePct: 75.4 },
        { label: "Unset Goal", current: 10, target: 0, pacePct: 0 },
      ],
    });

    expect(text).toContain("*Insights summary — 30D (2026-06-15 → 2026-07-15)*");
    expect(text).toContain("*Last 7 days* (Jul 9 – Jul 15)");
    expect(text).toContain("• Recaps: 6 · +2 vs prior");
    expect(text).toContain("• Consumers: 510 · +14%");
    expect(text).toContain("*Pace to goal · 2026*");
    expect(text).toContain("• Retail Demos: 75 / 100 (75%)");
    expect(text).not.toContain("Unset Goal");
    expect(text).toContain("Open Dashboard or /reports for the full view.");
  });

  it("handles sparse/null summary payloads and falls back to samplesDistributed when consumerReach is 0", () => {
    const text = formatInsightsSummaryCopy({
      rangeLabel: "7d",
      startDate: "2026-07-08",
      endDate: "2026-07-15",
      conversion: { sold: 0, engagements: 0, pct: 50 },
      activationBuckets: null,
      skuItems: null,
      totalSamples: 0,
      executiveSummary: {
        periodLabel: "Jul 9 – Jul 15",
        recapCount: 1,
        consumerReach: 0,
        samplesDistributed: 88,
      },
      goalItems: [],
    });

    expect(text).toContain("*Insights summary — 7D (2026-07-08 → 2026-07-15)*");
    expect(text).toContain("• Consumers: 88");
    expect(text).not.toContain("*Pace to goal");
    expect(text).not.toContain("50%");
  });
});
