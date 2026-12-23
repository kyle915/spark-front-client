import { describe, expect, it } from "vitest";
import { computeStackedMixSegments, goalPctShown } from "@/components/insights/pacingAndFunnelMath";
import {
  groupRecommendations,
  insightLabel,
  insightStatusLine,
  visibleInsights,
} from "@/lib/storeInsights";
import { resolveInsightsRedirectTarget } from "./insightsHelpers";

describe("/insights redirect", () => {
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

describe("activation mix", () => {
  it("computes stacked bar segments", () => {
    const stacked = computeStackedMixSegments([
      { key: "retail", label: "Retail", count: 18 },
      { key: "onprem", label: "On-Premise", count: 0 },
      { key: "event", label: "Event", count: 2 },
      { key: "other", label: "Other", count: 0 },
    ]);
    expect(stacked.total).toBe(20);
    // "other" with 0 count is omitted from the display bar
    expect(stacked.segments.map((s) => s.key)).toEqual([
      "retail",
      "onprem",
      "event",
    ]);
    expect(stacked.segments[0]).toMatchObject({ sharePct: 90, active: true });
    expect(stacked.segments[1]).toMatchObject({ sharePct: 0, active: false });
    expect(stacked.segments[2]).toMatchObject({ sharePct: 10, active: true });

    const empty = computeStackedMixSegments([]);
    expect(empty.total).toBe(0);
  });
});

describe("goal progress", () => {
  it("never reads 100% while anything remains", () => {
    expect(goalPctShown(4785, 4800)).toBe(99);
    expect(goalPctShown(4799, 4800)).toBe(99);
    expect(goalPctShown(4800, 4800)).toBe(100);
    expect(goalPctShown(5280, 4800)).toBe(110);
    expect(goalPctShown(10, 0)).toBe(0);
  });
});

describe("store insights", () => {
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
});
