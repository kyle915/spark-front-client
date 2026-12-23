import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeTrackerSliceSummary,
  formatTrackerDispatchBrief,
  formatTrackerFilterContextLabel,
  isActiveShiftUnstaffed,
  localIsoDayFromMs,
  type TrackerSliceRowLike,
} from "./trackerDispatchBrief";

function makeRow(
  overrides: Partial<TrackerSliceRowLike> = {},
): TrackerSliceRowLike {
  return {
    uuid: "req-1",
    id: "UmVxdWVzdDox",
    date: "2026-12-11",
    dateLabel: "Dec 11, 2026",
    timeLabel: "1p–4p",
    statusSlug: "scheduled",
    market: "CA",
    venue: "Total Wine #42",
    address: "123 Main St, Los Angeles, CA",
    type: "Retail Sampling",
    skus: ["Traditional Citrus"],
    openShiftsOpen: 0,
    recapStatus: "none",
    recapCount: 0,
    schedulingStatus: "already_scheduled",
    assignedBa: 1,
    confirmedBa: 1,
    planName: null,
    rmmLabel: "Jordan Lee",
    ...overrides,
  };
}

describe("trackerDispatchBrief", () => {
  const nowMs = new Date(2026, 11, 10, 12, 0, 0).getTime(); // Dec 10, 2026 local noon

  it("computes local ISO calendar days cleanly", () => {
    expect(localIsoDayFromMs(nowMs, 0)).toBe("2026-12-10");
    expect(localIsoDayFromMs(nowMs, 3)).toBe("2026-12-13");
  });

  it("counts 72h unstaffed shifts, booked vs pending, open shift swaps, and overdue recaps accurately", () => {
    const rows: TrackerSliceRowLike[] = [
      // Unstaffed within 72h (tomorrow, Dec 11)
      makeRow({
        uuid: "r1",
        date: "2026-12-11",
        statusSlug: "scheduled",
        assignedBa: 0,
        confirmedBa: 0,
      }),
      // Unstaffed on day +3 boundary (Dec 13) -> still within 72h window
      makeRow({
        uuid: "r2",
        date: "2026-12-13",
        statusSlug: "approved",
        assignedBa: 0,
        confirmedBa: 0,
      }),
      // Unstaffed beyond 72h (Dec 16) -> upcoming unstaffed only
      makeRow({
        uuid: "r3",
        date: "2026-12-16",
        statusSlug: "pending",
        assignedBa: 0,
        confirmedBa: 0,
      }),
      // Unstaffed in the past (Dec 8) -> NOT counted in 72h or upcoming, IS overdue recap
      makeRow({
        uuid: "r4",
        date: "2026-12-08",
        statusSlug: "scheduled",
        assignedBa: 0,
        confirmedBa: 0,
        recapStatus: "due",
      }),
      // Drop-only Product Seeding within 72h with 0 BAs -> excluded from unstaffed count
      makeRow({
        uuid: "r5",
        date: "2026-12-11",
        statusSlug: "approved",
        type: "Product Seeding",
        assignedBa: 0,
        confirmedBa: 0,
      }),
      // Staffed booked shift with 1 open shift swap
      makeRow({
        uuid: "r6",
        date: "2026-12-12",
        statusSlug: "scheduled",
        assignedBa: 2,
        confirmedBa: 1,
        openShiftsOpen: 1,
      }),
      // Queue (pending approval) + staffed
      makeRow({
        uuid: "r7",
        date: "2026-12-15",
        statusSlug: "queue",
        assignedBa: 1,
        confirmedBa: 0,
      }),
      // Completed with submitted recap
      makeRow({
        uuid: "r8",
        date: "2026-12-04",
        statusSlug: "done",
        assignedBa: 1,
        confirmedBa: 1,
        recapStatus: "submitted",
        recapCount: 1,
      }),
    ];

    expect(isActiveShiftUnstaffed(rows[4])).toBe(false);
    expect(isActiveShiftUnstaffed(rows[7])).toBe(false);

    const summary = computeTrackerSliceSummary(rows, nowMs);
    expect(summary).toEqual({
      loadedCount: 8,
      bookedCount: 5, // r1, r2, r4, r5, r6
      pendingCount: 2, // r3, r7
      completedCount: 1, // r8
      declinedCount: 0,
      staffedBookedCount: 1, // r6
      confirmedBookedCount: 1, // r6
      unstaffed72hCount: 2, // r1, r2
      unstaffedUpcomingCount: 3, // r1, r2, r3
      openShiftsCount: 1, // r6
      overdueRecapsCount: 1, // r4
      submittedRecapsCount: 1, // r8
    });
  });

  it("formats active filter context labels across status, dates, staffing, recap, and search", () => {
    expect(
      formatTrackerFilterContextLabel({
        activeStatus: "active",
        dateRange: "next7",
        marketFilter: "ca",
        schedulingFilter: "__unstaffed",
        recapFilter: "due",
        rmmLabel: "Jordan Lee",
        typeFilter: "Retail Sampling",
        planName: "Q4 SoCal Push",
        chain: "Whole Foods Market",
        search: "Total Wine",
      }),
    ).toBe(
      "Active · Next 7 days · CA · Plan: Q4 SoCal Push · Whole Foods Market · Unstaffed · Recap due · RMM: Jordan Lee · Retail Sampling · “Total Wine”",
    );

    expect(
      formatTrackerFilterContextLabel({
        activeStatus: "scheduled",
        dateRange: "custom",
        customRange: { startDate: "2026-12-10", endDate: "2026-12-17" },
        marketFilter: "all",
        schedulingFilter: "__unstaffed",
        recapFilter: "all",
        typeFilter: "all",
        search: "",
        isClient: true,
      }),
    ).toBe("Scheduled · 2026-12-10 to 2026-12-17 · Awaiting staffing");
  });

  it("formats paste-ready staff dispatch brief with 72h priority ordering and pagination scope", () => {
    const rows: TrackerSliceRowLike[] = [
      makeRow({
        uuid: "late-unstaffed",
        date: "2026-12-20",
        dateLabel: "Dec 20, 2026",
        venue: "BevMo Santa Monica",
        statusSlug: "approved",
        assignedBa: 0,
        rmmLabel: "Alex Rivera",
      }),
      makeRow({
        uuid: "urgent-unstaffed",
        date: "2026-12-11",
        dateLabel: "Dec 11, 2026",
        timeLabel: "2p–5p",
        venue: "Total Wine Glendale",
        statusSlug: "scheduled",
        assignedBa: 0,
        rmmLabel: "Jordan Lee",
      }),
      makeRow({
        uuid: "pending-row",
        date: "2026-12-14",
        dateLabel: "Dec 14, 2026",
        venue: "HEB Mueller",
        market: "TX",
        statusSlug: "pending",
        assignedBa: 1,
        type: "Event Activation",
      }),
      makeRow({
        uuid: "overdue-row",
        date: "2026-12-06",
        dateLabel: "Dec 6, 2026",
        venue: "Spec's Midtown",
        market: "TX",
        statusSlug: "scheduled",
        assignedBa: 1,
        openShiftsOpen: 1,
        recapStatus: "due",
        rmmLabel: "Sam Patel",
      }),
    ];

    const staffBrief = formatTrackerDispatchBrief({
      brandName: "The Finnish Long Drink",
      filterLabel: "Active · Next 30 days",
      rows,
      matchingCount: 84,
      isClient: false,
      nowMs,
    });

    expect(staffBrief).toContain(
      "The Finnish Long Drink — Staffing & Dispatch Brief (Active · Next 30 days)",
    );
    expect(staffBrief).toContain("(4 of 84 matching loaded)");
    expect(staffBrief).toContain("3 booked, 1 pending approval");
    expect(staffBrief).toContain(
      "1 unstaffed in next 72h (2 upcoming unstaffed · 1 staffed · 1 open shift swap)",
    );
    expect(staffBrief).toContain("• Recaps: 1 overdue (past 30d) · 0 filed");
    expect(staffBrief).toContain("Priority unstaffed shifts:");
    expect(staffBrief).toContain(
      "- Dec 11, 2026 (2p–5p) — Total Wine Glendale · CA [Scheduled] · RMM: Jordan Lee",
    );
    // 72h urgent row appears before Dec 20 row
    expect(staffBrief.indexOf("Total Wine Glendale")).toBeLessThan(
      staffBrief.indexOf("BevMo Santa Monica"),
    );
    expect(staffBrief).toContain("Awaiting approval (1):");
    expect(staffBrief).toContain("Overdue recaps (1):");
    expect(staffBrief).toContain("Spec's Midtown · TX · RMM: Sam Patel");

    const clientBrief = formatTrackerDispatchBrief({
      brandName: "The Finnish Long Drink",
      filterLabel: "Active · Next 30 days",
      rows,
      isClient: true,
      nowMs,
    });
    expect(clientBrief).toContain(
      "The Finnish Long Drink — Schedule & Recap Brief (Active · Next 30 days)",
    );
    expect(clientBrief).toContain("Awaiting staffing:");
    expect(clientBrief).not.toContain("RMM:");
    expect(clientBrief).not.toContain("open shift swap");
  });

  it("wires the hairline summary strip, Recap filter, and Copy Dispatch Brief in MasterTracker without regressing guardrails", () => {
    const trackerSrc = readFileSync(
      path.resolve(__dirname, "./MasterTracker.tsx"),
      "utf8",
    );
    expect(trackerSrc).toContain('data-testid="tracker-slice-summary-strip"');
    expect(trackerSrc).toContain('data-testid="tracker-copy-dispatch-brief-btn"');
    expect(trackerSrc).toContain('data-testid="tracker-slice-unstaffed-btn"');
    expect(trackerSrc).toContain('data-testid="tracker-slice-recap-due-btn"');
    expect(trackerSrc).toContain('label="Recap"');
    expect(trackerSrc).not.toContain("<ActiveFilterStrip");
    expect(trackerSrc).not.toContain("spark-tracker-kpis");
    expect(trackerSrc).not.toContain("Total requests");
  });
});
