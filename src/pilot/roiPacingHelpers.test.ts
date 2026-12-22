import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeMonthEndVarianceReadout,
  computeRowEfficiencyIndex,
  computeWorkspaceEfficiencyBaseline,
  flattenAttentionRows,
  formatPaceMoney,
  formatPaceRate,
  formatRoiGroupDisplayLabel,
  formatRoiReallocationBrief,
  laborCostsComplete,
  paceStatusLabel,
  sortAndFilterRoiLeaderboard,
  spendBarPct,
  syncedTargetEditorAmount,
  type RoiLeaderboardRowLike,
} from "./roiPacingHelpers";

describe("roiPacingHelpers", () => {
  it("formats money and rates without inventing values", () => {
    expect(formatPaceMoney("1234.5")).toMatch(/\$1,235|\$1,234/);
    expect(formatPaceMoney(null)).toBe("—");
    expect(formatPaceRate("0.2")).toBe("0.20");
    expect(formatPaceRate(undefined)).toBe("—");
  });

  it("labels pace statuses", () => {
    expect(paceStatusLabel("under_booked")).toBe("Under-booked");
    expect(paceStatusLabel("over_booked")).toBe("Over-booked");
    expect(paceStatusLabel("on_track")).toBe("On track");
    expect(paceStatusLabel("no_target")).toBe("No target set");
  });

  it("caps the spend bar at 125% of target", () => {
    expect(spendBarPct(500, 1000)).toBe(0.5);
    expect(spendBarPct(2000, 1000)).toBe(1.25);
    expect(spendBarPct(100, 0)).toBe(0);
  });

  it("resyncs the target editor to the selected month's server value", () => {
    expect(
      syncedTargetEditorAmount({
        selectedMonth: "2026-12",
        serverMonth: "2026-12-01",
        serverTarget: "8000.00",
      }),
    ).toBe("8000.00");
    expect(
      syncedTargetEditorAmount({
        selectedMonth: "2026-12",
        serverMonth: "2026-11-01",
        serverTarget: "5000.00",
      }),
    ).toBe("");
    expect(
      syncedTargetEditorAmount({
        selectedMonth: "2026-12",
        serverMonth: "2026-12-01",
        serverTarget: null,
      }),
    ).toBe("");
  });

  it("flattens attention buckets into deep-link rows", () => {
    const rows = flattenAttentionRows([
      {
        key: "rebooks",
        label: "Rebook stores",
        items: [
          {
            bucket: "rebooks",
            title: "Rebook · Total Wine 1",
            refId: "a1",
            actionUrl: "/buyer-report",
          },
        ],
      },
      {
        key: "receipt_checks",
        label: "Receipt checks",
        items: [
          {
            bucket: "receipt_checks",
            title: "Missing Proof",
            refId: "f1",
            actionUrl: "/finance-queue",
          },
        ],
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      actionUrl: "/buyer-report",
      bucketLabel: "Rebook stores",
    });
    expect(rows[1].actionUrl).toBe("/finance-queue");
  });

  it("computes Projected Month-End Variance for under, over, on-target, and unset targets", () => {
    expect(
      computeMonthEndVarianceReadout({
        targetAmount: null,
        spentAmount: "1000",
        projectedAmount: "2000",
      }),
    ).toBeNull();
    expect(
      computeMonthEndVarianceReadout({
        targetAmount: "0",
        spentAmount: "1000",
        projectedAmount: "2000",
      }),
    ).toBeNull();

    const under = computeMonthEndVarianceReadout({
      targetAmount: "10000",
      spentAmount: "2500",
      committedAmount: "4500",
      projectedAmount: "7000",
      elapsedDays: 15,
      daysInMonth: 30,
    });
    expect(under).not.toBeNull();
    expect(under?.direction).toBe("under");
    expect(under?.eomVariance).toBe(-3000);
    expect(under?.headline).toBe("$3,000 under target");
    expect(under?.sublabel).toBe("30% unallocated");
    expect(under?.expectedToDate).toBe(5000);
    expect(under?.paceDelta).toBe(-2500);
    expect(under?.paceNote).toContain("$2,500 under pace");
    expect(under?.paceNote).toContain("day 15 of 30");

    const over = computeMonthEndVarianceReadout({
      targetAmount: "8000",
      spentAmount: "5200",
      committedAmount: "4000",
      projectedAmount: "9200",
      expectedSpendToDate: "4000",
      elapsedDays: 15,
      daysInMonth: 30,
    });
    expect(over?.direction).toBe("over");
    expect(over?.eomVariance).toBe(1200);
    expect(over?.headline).toBe("$1,200 over target");
    expect(over?.sublabel).toBe("+15% vs target");
    expect(over?.paceNote).toContain("+$1,200 ahead of pace");

    const onTarget = computeMonthEndVarianceReadout({
      targetAmount: "5000",
      spentAmount: "2500",
      committedAmount: "2500",
      projectedAmount: "5000",
      expectedSpendToDate: "2500",
      elapsedDays: 15,
      daysInMonth: 30,
    });
    expect(onTarget?.direction).toBe("on_target");
    expect(onTarget?.headline).toBe("On target");
    expect(onTarget?.paceNote).toContain("right on pace");
  });

  it("computes workspace efficiency baseline and per-row Efficiency Index badges", () => {
    const rows: RoiLeaderboardRowLike[] = [
      {
        groupKey: "tw",
        groupLabel: "Total Wine",
        visitCount: 10,
        demoDollars: "1000",
        units: 280,
        salesDollars: "2800",
        unitsPerDollar: "0.28",
        revenuePerDollar: "2.80",
      },
      {
        groupKey: "heb",
        groupLabel: "H-E-B",
        visitCount: 8,
        demoDollars: "1000",
        units: 200,
        salesDollars: "2000",
        unitsPerDollar: "0.20",
        revenuePerDollar: "2.00",
      },
      {
        groupKey: "kroger",
        groupLabel: "Kroger",
        visitCount: 6,
        demoDollars: "1000",
        units: 120,
        salesDollars: "1200",
        unitsPerDollar: "0.12",
        revenuePerDollar: "1.20",
      },
      {
        groupKey: "empty",
        groupLabel: "Unknown",
        visitCount: 2,
        demoDollars: "0",
        units: 0,
        salesDollars: null,
        unitsPerDollar: null,
        revenuePerDollar: null,
      },
    ];

    expect(formatRoiGroupDisplayLabel("Unknown")).toBe("Store not matched");
    expect(formatRoiGroupDisplayLabel("Total Wine")).toBe("Total Wine");

    const baseline = computeWorkspaceEfficiencyBaseline(
      rows,
      "units_per_dollar",
    );
    // Weighted avg = (280 + 200 + 120) / 3000 = 0.20 units/$
    expect(baseline.activeBasis).toBe("units_per_dollar");
    expect(baseline.unitsPerDollarAvg).toBeCloseTo(0.2, 4);
    expect(baseline.revenuePerDollarAvg).toBeCloseTo(2.0, 4);
    expect(baseline.maxRate).toBeCloseTo(0.28, 4);

    const leader = computeRowEfficiencyIndex(rows[0], baseline);
    expect(leader.badgeLabel).toBe("1.4× avg");
    expect(leader.tone).toBe("positive");
    expect(leader.barPct).toBe(100);

    const middle = computeRowEfficiencyIndex(rows[1], baseline);
    expect(middle.badgeLabel).toBe("1.0× avg");
    expect(middle.tone).toBe("neutral");

    const below = computeRowEfficiencyIndex(rows[2], baseline);
    expect(below.badgeLabel).toBe("-40% vs avg");
    expect(below.tone).toBe("below");

    const missing = computeRowEfficiencyIndex(rows[3], baseline);
    expect(missing.badgeLabel).toBeNull();
    expect(missing.ratio).toBeNull();
    expect(missing.barPct).toBe(0);
  });

  it("filters and sorts ROI leaderboard across all 9 columns with nulls sinking last", () => {
    const rows: RoiLeaderboardRowLike[] = [
      {
        groupKey: "b",
        groupLabel: "Kroger",
        visitCount: 5,
        demoDollars: "1500",
        units: 120,
        salesDollars: "1800",
        unitsPerDollar: "0.08",
        revenuePerDollar: "1.20",
        ntbSharePct: 54.0,
        costPerNtbTrier: "9.50",
        note: "Midwest test",
      },
      {
        groupKey: "a",
        groupLabel: "Albertsons",
        visitCount: 12,
        demoDollars: "2000",
        units: 400,
        salesDollars: "5200",
        unitsPerDollar: "0.20",
        revenuePerDollar: "2.60",
        ntbSharePct: 68.5,
        costPerNtbTrier: "4.20",
      },
      {
        groupKey: "c",
        groupLabel: "Target",
        visitCount: 3,
        demoDollars: null,
        units: null,
        salesDollars: null,
        unitsPerDollar: null,
        revenuePerDollar: null,
        ntbSharePct: null,
        costPerNtbTrier: null,
      },
    ];

    // Search filters by groupLabel or note
    expect(
      sortAndFilterRoiLeaderboard(rows, "midwest", "unitsPerDollar", "desc").map(
        (r) => r.groupKey,
      ),
    ).toEqual(["b"]);

    // Label sort asc / desc
    expect(
      sortAndFilterRoiLeaderboard(rows, "", "groupLabel", "asc").map(
        (r) => r.groupKey,
      ),
    ).toEqual(["a", "b", "c"]);
    expect(
      sortAndFilterRoiLeaderboard(rows, "", "groupLabel", "desc").map(
        (r) => r.groupKey,
      ),
    ).toEqual(["c", "b", "a"]);

    // Numeric columns always sink nulls to the bottom in BOTH asc and desc
    for (const col of [
      "demoDollars",
      "units",
      "salesDollars",
      "unitsPerDollar",
      "revenuePerDollar",
      "ntbSharePct",
      "costPerNtbTrier",
    ] as const) {
      const desc = sortAndFilterRoiLeaderboard(rows, "", col, "desc");
      const asc = sortAndFilterRoiLeaderboard(rows, "", col, "asc");
      expect(desc[desc.length - 1].groupKey).toBe("c");
      expect(asc[asc.length - 1].groupKey).toBe("c");
    }

    // Cost / NTB ascending puts lowest cost first
    expect(
      sortAndFilterRoiLeaderboard(rows, "", "costPerNtbTrier", "asc").map(
        (r) => r.groupKey,
      ),
    ).toEqual(["a", "b", "c"]);

    // Visits desc
    expect(
      sortAndFilterRoiLeaderboard(rows, "", "visitCount", "desc").map(
        (r) => r.groupKey,
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("formats an executive ROI & Reallocation Brief with leaders and laggards", () => {
    const rows: RoiLeaderboardRowLike[] = [
      {
        groupKey: "tw",
        groupLabel: "Total Wine",
        visitCount: 10,
        demoDollars: "1000",
        units: 280,
        salesDollars: "2800",
        unitsPerDollar: "0.28",
        revenuePerDollar: "2.80",
      },
      {
        groupKey: "kroger",
        groupLabel: "Kroger",
        visitCount: 6,
        demoDollars: "1000",
        units: 120,
        salesDollars: "1200",
        unitsPerDollar: "0.12",
        revenuePerDollar: "1.20",
      },
    ];
    const baseline = computeWorkspaceEfficiencyBaseline(
      rows,
      "units_per_dollar",
    );
    const brief = formatRoiReallocationBrief({
      month: "2026-12-01",
      groupBy: "retailer",
      targetAmount: "10000",
      spentAmount: "2000",
      committedAmount: "5000",
      projectedAmount: "7000",
      elapsedDays: 10,
      daysInMonth: 31,
      ntbSharePct: 61.5,
      costPerNtbTrier: "5.40",
      rows,
      baseline,
    });
    expect(brief).toContain("Budget Pacing & ROI Reallocation Brief — 2026-12 (By Retailer)");
    expect(brief).toContain("Projected Month-End Variance: $3,000 under target");
    expect(brief).toContain("Scale / Rebook Leaders");
    expect(brief).toContain("Total Wine (1.4× avg)");
    expect(brief).toContain("Reallocate / Audit Candidates");
    expect(brief).toContain("Kroger (-40% vs avg)");
  });

  it("knows whether labor cost is complete", () => {
    expect(laborCostsComplete({ visitCount: 35 })).toBe(true);
    expect(laborCostsComplete({ visitCount: 35, laborMissingVisits: 0 })).toBe(true);
    expect(laborCostsComplete({ visitCount: 35, laborMissingVisits: 1 })).toBe(false);
  });

  it("keeps cost rates out of the brief while labor is missing", () => {
    const rows: RoiLeaderboardRowLike[] = [
      {
        groupKey: "tw",
        groupLabel: "Total Wine",
        visitCount: 10,
        demoDollars: "100",
        units: 280,
        unitsPerDollar: "2.80",
      },
    ];
    const brief = formatRoiReallocationBrief({
      month: "2026-12",
      groupBy: "retailer",
      spentAmount: "1293",
      ntbSharePct: 61.5,
      costPerNtbTrier: "2.00",
      rows,
      baseline: computeWorkspaceEfficiencyBaseline([], "units_per_dollar"),
      costsComplete: false,
    });
    expect(brief).toContain("Spent $1,293 (labor not included)");
    expect(brief).toContain("61.5% NTB");
    expect(brief).toContain("Cost rates appear once every visit has its demo fee.");
    expect(brief).not.toMatch(/NTB trier|units\/\$|u\/\$/);
  });

  it("sorts the unmatched group last in both directions", () => {
    const rows: RoiLeaderboardRowLike[] = [
      { groupKey: "unknown", groupLabel: "Unknown", visitCount: 90, units: 900 },
      { groupKey: "tw", groupLabel: "Total Wine", visitCount: 1, units: 1 },
    ];
    for (const dir of ["asc", "desc"] as const) {
      for (const key of ["units", "groupLabel"] as const) {
        expect(
          sortAndFilterRoiLeaderboard(rows, "", key, dir).map((r) => r.groupKey),
        ).toEqual(["tw", "unknown"]);
      }
    }
  });

  it("wires variance strip, efficiency index badges, brief copy, and buyer deck handoff in RoiPacingPage", () => {
    const src = readFileSync(
      resolve(__dirname, "./RoiPacingPage.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="roi-eom-variance-strip"');
    expect(src).toContain('data-efficiency-badge="true"');
    expect(src).toContain('data-testid="roi-copy-reallocation-brief-btn"');
    expect(src).toContain("Build Buyer Deck");
    expect(src).toContain("useBuyerPackStore");
    expect(src).toContain("aria-sort=");
  });
});
