import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  commitMutation: vi.fn(),
  showAlert: vi.fn(),
}));

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [hoisted.commitMutation, false] as const,
  useLazyLoadQuery: () => ({ payrollTimesheetShifts: [] }),
  useRelayEnvironment: () => ({}),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector: (s: { showAlert: typeof hoisted.showAlert }) => unknown) =>
    selector({ showAlert: hoisted.showAlert }),
}));

import {
  CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY,
  OVERTIME_WEEKLY_HOURS,
  TIGHT_TURNAROUND_MINUTES,
  detectBaScheduleConflicts,
  detectBoardConflictsByAmbassador,
  detectDragRescheduleConflicts,
  wallClockSlotToMs,
  type CalendarStaffingWeekWithConflicts,
} from "@/components/pages/calendar/baConflictHelpers";
import { weekDays } from "@/components/pages/calendar/calendarGridUtils";
import { CalendarByBaGrid } from "@/components/pages/calendar/CalendarByBaGrid";
import {
  StaffingRoster,
  type RosterShiftLike,
} from "@/components/pages/staffing/StaffingRoster";
import {
  MAX_PAYROLL_HOURLY_RATE,
  MIN_PAYROLL_HOURLY_RATE,
  PAYROLL_RATE_PRESETS,
  commitShiftPayrollRate,
  formatHourlyRateLabel,
  validatePayrollHourlyRate,
} from "@/api/mutations/SetShiftPayrollRateMutation";
import { ShiftRateEditorCell } from "@/components/pages/staffing/TimesheetShiftRows";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

/* ───────────────── Feature #8: baConflictHelpers unit tests ───────────────── */

describe("Feature #8 — baConflictHelpers pure schedule guardrails", () => {
  it("exports standard 30m turnaround and 40h overtime thresholds and queries all 5 new GraphQL fields", () => {
    expect(TIGHT_TURNAROUND_MINUTES).toBe(30);
    expect(OVERTIME_WEEKLY_HOURS).toBe(40);

    expect(CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY).toContain(
      "calendarStaffingWeek",
    );
    expect(CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY).toContain(
      "crossBrandConflictCount",
    );
    expect(CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY).toContain(
      "crossBrandConflictSummary",
    );
    expect(CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY).toContain(
      "crossBrandWeeklyHours",
    );
  });

  it("detects strict same-BA time overlaps (aStart < bEnd && bStart < aEnd)", () => {
    const res = detectBaScheduleConflicts([
      {
        id: "shift-1",
        date: "2026-05-20",
        startIso: "2026-05-20T16:00:00Z",
        endIso: "2026-05-20T20:00:00Z",
        venueName: "Whole Foods Lamar",
      },
      {
        id: "shift-2",
        date: "2026-05-20",
        startIso: "2026-05-20T19:30:00Z",
        endIso: "2026-05-20T23:30:00Z",
        venueName: "Total Wine Sunset Valley",
      },
    ]);

    expect(res.hasConflict).toBe(true);
    expect(res.hasOverlap).toBe(true);
    expect(res.hasTightTurnaround).toBe(false);
    expect(res.overlapCount).toBe(1);
    expect(res.totalConflictCount).toBe(1);
    expect(res.overlapShiftIds.has("shift-1")).toBe(true);
    expect(res.overlapShiftIds.has("shift-2")).toBe(true);
    expect(res.byShiftId.get("shift-1")?.[0]?.summary).toContain(
      "Total Wine Sunset Valley",
    );
  });

  it("does NOT flag an exact 30-minute boundary between different stores", () => {
    const res = detectBaScheduleConflicts([
      {
        id: "shift-a",
        date: "2026-05-20",
        startIso: "2026-05-20T16:00:00Z",
        endIso: "2026-05-20T20:00:00Z",
        venueName: "Whole Foods Domain",
      },
      {
        id: "shift-b",
        date: "2026-05-20",
        startIso: "2026-05-20T20:30:00Z",
        endIso: "2026-05-20T23:30:00Z",
        venueName: "Trader Joe's Seaholm",
      },
    ]);

    expect(res.hasConflict).toBe(false);
    expect(res.hasOverlap).toBe(false);
    expect(res.hasTightTurnaround).toBe(false);
    expect(res.totalConflictCount).toBe(0);
  });

  it("flags a 29-minute tight turnaround across different stores", () => {
    const res = detectBaScheduleConflicts([
      {
        id: "shift-a",
        date: "2026-05-20",
        startIso: "2026-05-20T16:00:00Z",
        endIso: "2026-05-20T20:00:00Z",
        venueName: "Whole Foods Domain",
        address: "11920 Domain Dr, Austin, TX",
      },
      {
        id: "shift-b",
        date: "2026-05-20",
        startIso: "2026-05-20T20:29:00Z",
        endIso: "2026-05-20T23:29:00Z",
        venueName: "Trader Joe's Seaholm",
        address: "211 Walter Seaholm Dr, Austin, TX",
      },
    ]);

    expect(res.hasConflict).toBe(true);
    expect(res.hasOverlap).toBe(false);
    expect(res.hasTightTurnaround).toBe(true);
    expect(res.tightTurnaroundCount).toBe(1);
    expect(res.tightTurnaroundShiftIds.has("shift-a")).toBe(true);
    expect(res.tightTurnaroundShiftIds.has("shift-b")).toBe(true);
    expect(res.byShiftId.get("shift-a")?.[0]?.gapMinutes).toBe(29);
    expect(res.byShiftId.get("shift-a")?.[0]?.summary).toContain("29m turnaround");
  });

  it("does NOT flag same-store back-to-back shifts (<30m) as travel turnarounds", () => {
    const res = detectBaScheduleConflicts([
      {
        id: "shift-am",
        date: "2026-05-20",
        startIso: "2026-05-20T15:00:00Z",
        endIso: "2026-05-20T19:00:00Z",
        venueName: "2026-05-20 - Whole Foods Lamar",
        address: "525 N Lamar Blvd, Austin, TX",
      },
      {
        id: "shift-pm",
        date: "2026-05-20",
        startIso: "2026-05-20T19:00:00Z",
        endIso: "2026-05-20T23:00:00Z",
        venueName: "Whole Foods Lamar",
        address: "525 N Lamar Blvd, Austin, TX",
      },
    ]);

    expect(res.hasConflict).toBe(false);
    expect(res.hasOverlap).toBe(false);
    expect(res.hasTightTurnaround).toBe(false);
    expect(res.visibleWeeklyHours).toBe(8);
  });

  it("merges cross-brand conflicts and calculates 40h+ overtime including crossBrandWeeklyHours", () => {
    const res = detectBaScheduleConflicts(
      [
        {
          id: "shift-single",
          date: "2026-05-21",
          startIso: "2026-05-21T16:00:00Z",
          endIso: "2026-05-21T22:00:00Z",
          hours: 28,
          venueName: "Sprouts Austin",
          crossBrandConflictCount: 1,
          crossBrandConflictSummary: "Overlaps Liquid Death @ H-E-B Mueller (12p–4p)",
        },
      ],
      {
        visibleWeeklyHours: 28,
        crossBrandWeeklyHours: 14.5,
        crossBrandConflictCount: 1,
        crossBrandConflictSummary: "Overlaps Liquid Death @ H-E-B Mueller (12p–4p)",
      },
    );

    expect(res.hasConflict).toBe(true);
    expect(res.hasOverlap).toBe(true);
    expect(res.overlapCount).toBe(1);
    expect(res.totalConflictCount).toBe(1);
    expect(res.overlapShiftIds.has("shift-single")).toBe(true);
    expect(res.visibleWeeklyHours).toBe(28);
    expect(res.crossBrandWeeklyHours).toBe(14.5);
    expect(res.totalCombinedWeeklyHours).toBe(42.5);
    expect(res.isOvertime).toBe(true);
    expect(res.summaryTooltip).toContain("Liquid Death @ H-E-B Mueller");

    // Just under 40h should NOT trigger OT
    const underOt = detectBaScheduleConflicts(
      [
        {
          id: "shift-u",
          date: "2026-05-21",
          startIso: "2026-05-21T16:00:00Z",
          endIso: "2026-05-21T20:00:00Z",
          hours: 24,
        },
      ],
      { visibleWeeklyHours: 24, crossBrandWeeklyHours: 15.5 },
    );
    expect(underOt.totalCombinedWeeklyHours).toBe(39.5);
    expect(underOt.isOvertime).toBe(false);
  });

  it("detects overlaps and <30m turnarounds during calendar drag-reschedule while excluding the dragged shift itself", () => {
    const slotOverlap = wallClockSlotToMs("2026-05-20", 13, 17)!;
    const assignedBas = [
      {
        ambassadorUuid: "ba-1",
        ambassadorName: "Maya Lin",
        shifts: [
          {
            id: "dragged-shift",
            date: "2026-05-19",
            startTime: "12:00 PM",
            endTime: "4:00 PM",
            venueName: "Whole Foods Venice",
          },
          {
            id: "existing-shift",
            date: "2026-05-20",
            startTime: "12:00 PM",
            endTime: "4:00 PM",
            venueName: "Total Wine Austin",
          },
          {
            id: "later-shift",
            date: "2026-05-20",
            startTime: "5:20 PM",
            endTime: "8:20 PM",
            venueName: "Kroger #88",
          },
        ],
      },
    ];

    const warnings = detectDragRescheduleConflicts(
      slotOverlap.startMs,
      slotOverlap.endMs,
      "Whole Foods Venice",
      assignedBas,
      "dragged-shift",
    );

    expect(warnings).toHaveLength(2);
    expect(warnings[0].kind).toBe("overlap");
    expect(warnings[0].message).toContain("Maya Lin overlaps with Total Wine Austin");
    expect(warnings[1].kind).toBe("tight_turnaround");
    expect(warnings[1].gapMinutes).toBe(20);
    expect(warnings[1].message).toContain("20m turnaround with Kroger #88");

    // Moving onto a clean slot on another day produces zero warnings
    const cleanSlot = wallClockSlotToMs("2026-05-22", 10, 14)!;
    expect(
      detectDragRescheduleConflicts(
        cleanSlot.startMs,
        cleanSlot.endMs,
        "Whole Foods Venice",
        assignedBas,
        "dragged-shift",
      ),
    ).toEqual([]);
  });

  it("aggregates multi-BA board conflicts and 40h+ OT across StaffingBoard shifts", () => {
    const summary = detectBoardConflictsByAmbassador([
      {
        eventUuid: "ev-1",
        eventName: "Whole Foods A",
        store: "Whole Foods A",
        brandName: "Torch",
        date: "2026-05-20",
        startTime: "2026-05-20T16:00:00Z",
        endTime: "2026-05-20T20:00:00Z",
        assigned: [{ ambassadorUuid: "ba-1", name: "Alex Rivera" }],
      },
      {
        eventUuid: "ev-2",
        eventName: "Target B",
        store: "Target B",
        brandName: "Brew Dr.",
        date: "2026-05-20",
        startTime: "2026-05-20T19:00:00Z",
        endTime: "2026-05-20T23:00:00Z",
        assigned: [{ ambassadorUuid: "ba-1", name: "Alex Rivera" }],
      },
      {
        eventUuid: "ev-3",
        eventName: "Sprouts C",
        store: "Sprouts C",
        brandName: "Torch",
        date: "2026-05-21",
        startTime: "2026-05-21T16:00:00Z",
        endTime: "2026-05-21T20:00:00Z",
        assigned: [{ ambassadorUuid: "ba-2", name: "Sam Chen" }],
      },
    ]);

    expect(summary.totalConflictCount).toBe(1);
    expect(summary.conflictedAmbassadorUuids.has("ba-1")).toBe(true);
    expect(summary.conflictedAmbassadorUuids.has("ba-2")).toBe(false);
    expect(summary.overlapEventUuids.has("ev-1")).toBe(true);
    expect(summary.overlapEventUuids.has("ev-2")).toBe(true);
    expect(summary.conflictedEventUuids.has("ev-3")).toBe(false);
  });
});

/* ───────────────── Feature #8: Calendar & Staffing Board UI wiring ───────────────── */

describe("Feature #8 — CalendarByBaGrid, SparkCalendar, StaffingRoster & SparkStaffingBoard wiring", () => {
  const DAYS = weekDays(new Date(2026, 4, 20));
  const noop = () => {};

  const CONFLICTED_WEEK: CalendarStaffingWeekWithConflicts = {
    startDate: "2026-05-18",
    endDate: "2026-05-24",
    openShifts: [],
    dailyTotals: [],
    activeShiftsNow: [],
    openCoverRequests: [],
    baRows: [
      {
        ambassadorId: "BA:1",
        ambassadorUuid: "ba-conflict",
        name: "Maya Lin",
        phone: null,
        hourlyRate: 30,
        totalHours: 28,
        estimatedPay: 840,
        isComplianceReady: true,
        readinessMissing: [],
        crossBrandConflictCount: 1,
        crossBrandConflictSummary: "Overlaps Brew Dr @ Whole Foods (2p–6p)",
        crossBrandWeeklyHours: 14.5,
        shifts: [
          {
            eventId: "EV:1",
            eventUuid: "ev-c1",
            eventName: "Total Wine Austin",
            brandName: "Torch",
            store: "Total Wine Austin",
            date: "2026-05-20",
            startTime: "2026-05-20T17:00:00+00:00",
            endTime: "2026-05-20T21:00:00+00:00",
            startLocal: "12:00 PM",
            endLocal: "4:00 PM",
            hours: 4,
            estimatedPay: 120,
            status: "confirmed",
            neededCount: 1,
            assignedCount: 1,
            isLiveNow: false,
            crossBrandConflictCount: 1,
            crossBrandConflictSummary: "Overlaps Brew Dr @ Whole Foods (2p–6p)",
          },
        ],
      },
      {
        ambassadorId: "BA:2",
        ambassadorUuid: "ba-tight",
        name: "Devon Brooks",
        phone: null,
        hourlyRate: 28,
        totalHours: 8,
        estimatedPay: 224,
        isComplianceReady: true,
        readinessMissing: [],
        crossBrandConflictCount: 0,
        crossBrandConflictSummary: null,
        crossBrandWeeklyHours: 0,
        shifts: [
          {
            eventId: "EV:2",
            eventUuid: "ev-t1",
            eventName: "Whole Foods Domain",
            brandName: "Torch",
            store: "Whole Foods Domain",
            date: "2026-05-21",
            startTime: "2026-05-21T16:00:00+00:00",
            endTime: "2026-05-21T20:00:00+00:00",
            startLocal: "11:00 AM",
            endLocal: "3:00 PM",
            hours: 4,
            estimatedPay: 112,
            status: "confirmed",
            neededCount: 1,
            assignedCount: 1,
            isLiveNow: false,
          },
          {
            eventId: "EV:3",
            eventUuid: "ev-t2",
            eventName: "Trader Joe's Seaholm",
            brandName: "Torch",
            store: "Trader Joe's Seaholm",
            date: "2026-05-21",
            startTime: "2026-05-21T20:20:00+00:00",
            endTime: "2026-05-22T00:20:00+00:00",
            startLocal: "3:20 PM",
            endLocal: "7:20 PM",
            hours: 4,
            estimatedPay: 112,
            status: "confirmed",
            neededCount: 1,
            assignedCount: 1,
            isLiveNow: false,
          },
        ],
      },
      {
        ambassadorId: "BA:3",
        ambassadorUuid: "ba-clean",
        name: "Taylor Park",
        phone: null,
        hourlyRate: 25,
        totalHours: 4,
        estimatedPay: 100,
        isComplianceReady: true,
        readinessMissing: [],
        crossBrandConflictCount: 0,
        crossBrandConflictSummary: null,
        crossBrandWeeklyHours: 0,
        shifts: [
          {
            eventId: "EV:4",
            eventUuid: "ev-clean",
            eventName: "H-E-B Mueller",
            brandName: "Torch",
            store: "H-E-B Mueller",
            date: "2026-05-22",
            startTime: "2026-05-22T17:00:00+00:00",
            endTime: "2026-05-22T21:00:00+00:00",
            startLocal: "12:00 PM",
            endLocal: "4:00 PM",
            hours: 4,
            estimatedPay: 100,
            status: "confirmed",
            neededCount: 1,
            assignedCount: 1,
            isLiveNow: false,
          },
        ],
      },
    ],
  };

  it("renders Conflict, <30m gap, 40h+ OT badges, cross-brand tooltip, and conflicts filter chip on CalendarByBaGrid", () => {
    const html = renderToStaticMarkup(
      <CalendarByBaGrid
        days={DAYS}
        data={CONFLICTED_WEEK}
        today={new Date(2026, 4, 20)}
        onAssignOpenShift={noop}
        onOpenBaProfile={noop}
        onOpenShift={noop}
      />,
    );

    expect(html).toContain('data-testid="calendar-ba-conflicts-filter"');
    expect(html).toContain("2 conflicts");
    expect(html).toContain('data-testid="ba-row-conflict-badge"');
    expect(html).toContain('data-testid="ba-shift-conflict-badge"');
    expect(html).toContain("CONFLICT");
    expect(html).toContain("Overlaps Brew Dr @ Whole Foods (2p–6p)");
    expect(html).toContain('data-testid="ba-overtime-badge"');
    expect(html).toContain("42.5h OT");
    expect(html).toContain("14.5h other brands");
    expect(html).toContain('data-testid="ba-row-tight-gap-badge"');
    expect(html).toContain('data-testid="ba-shift-tight-gap-badge"');
    expect(html).toContain("&lt;30m gap");
    expect(html).toContain("Taylor Park");

    // Isolating conflicted BAs hides non-conflicted Taylor Park
    const filteredHtml = renderToStaticMarkup(
      <CalendarByBaGrid
        days={DAYS}
        data={CONFLICTED_WEEK}
        initialConflictsOnly
        today={new Date(2026, 4, 20)}
        onAssignOpenShift={noop}
        onOpenBaProfile={noop}
        onOpenShift={noop}
      />,
    );
    expect(filteredHtml).toContain("Maya Lin");
    expect(filteredHtml).toContain("Devon Brooks");
    expect(filteredHtml).not.toContain("Taylor Park");
  });

  it("wires drag-reschedule conflict detection and conflict-aware staffing query in SparkCalendar", () => {
    const src = readSrc("src/components/pages/calendar/SparkCalendar.tsx");
    expect(src).toContain("fetchCalendarStaffingWeekWithConflicts");
    expect(src).toContain("detectDragRescheduleConflicts");
    expect(src).toContain("wallClockSlotToMs");
    expect(src).toContain('data-testid="calendar-reschedule-conflict-warning"');
    expect(src).toContain("Double-booking warning");
    expect(src).toContain("Tight turnaround (<30m) warning");
  });

  it("renders Conflict, <30m gap, and 40h+ OT badges on StaffingRoster and wires staffing-conflicts-filter on SparkStaffingBoard", () => {
    const overtimeShifts: RosterShiftLike[] = [
      {
        eventUuid: "ev-r1",
        brandName: "Torch",
        store: "Store Alpha",
        date: "2026-05-18",
        startTime: "2026-05-18T14:00:00Z",
        endTime: "2026-05-18T24:00:00Z",
        isStaffed: true,
        assigned: [{ ambassadorUuid: "ba-ot", name: "Casey Kim", isApproved: true }],
      },
      {
        eventUuid: "ev-r2",
        brandName: "Torch",
        store: "Store Beta",
        date: "2026-05-18",
        startTime: "2026-05-18T22:00:00Z",
        endTime: "2026-05-19T08:00:00Z",
        isStaffed: true,
        assigned: [{ ambassadorUuid: "ba-ot", name: "Casey Kim", isApproved: true }],
      },
      {
        eventUuid: "ev-r3",
        brandName: "Torch",
        store: "Store Gamma",
        date: "2026-05-19",
        startTime: "2026-05-19T08:15:00Z",
        endTime: "2026-05-19T18:15:00Z",
        isStaffed: true,
        assigned: [{ ambassadorUuid: "ba-ot", name: "Casey Kim", isApproved: true }],
      },
      {
        eventUuid: "ev-r4",
        brandName: "Torch",
        store: "Store Delta",
        date: "2026-05-20",
        startTime: "2026-05-20T12:00:00Z",
        endTime: "2026-05-20T23:00:00Z",
        isStaffed: true,
        assigned: [{ ambassadorUuid: "ba-ot", name: "Casey Kim", isApproved: true }],
      },
    ];

    const rosterHtml = renderToStaticMarkup(
      <StaffingRoster
        days={DAYS}
        shifts={overtimeShifts}
        showBrand
        venueOf={(s) => s.store || "Shift"}
        hoursOf={() => "10a–8p"}
        onOpen={noop}
      />,
    );

    expect(rosterHtml).toContain("Casey Kim");
    expect(rosterHtml).toContain('data-testid="roster-conflict-badge"');
    expect(rosterHtml).toContain('data-testid="roster-tight-gap-badge"');
    expect(rosterHtml).toContain('data-testid="roster-overtime-badge"');
    expect(rosterHtml).toContain("41.0h OT");
    expect(rosterHtml).toContain('data-testid="roster-shift-conflict-badge"');
    expect(rosterHtml).toContain('data-testid="roster-shift-tight-gap-badge"');

    const boardSrc = readSrc(
      "src/components/pages/staffing/SparkStaffingBoard.tsx",
    );
    expect(boardSrc).toContain("detectBoardConflictsByAmbassador");
    expect(boardSrc).toContain('data-testid="staffing-conflicts-filter"');
    expect(boardSrc).toContain('data-testid="staffing-shift-conflict-badge"');
    expect(boardSrc).toContain('data-testid="staffing-shift-tight-gap-badge"');
    expect(boardSrc).toContain('data-testid="staffing-shift-ot-badge"');
    expect(boardSrc).toContain("conflictsByBa={boardConflicts.byAmbassadorUuid}");
  });
});

/* ───────────────── Feature #10B: Inline Payroll Missing-Rate Editor ───────────────── */

describe("Feature #10B — SetShiftPayrollRateMutation, TimesheetShiftRows & SparkPayroll inline rate editor", () => {
  beforeEach(() => {
    hoisted.commitMutation.mockReset();
    hoisted.showAlert.mockReset();
  });

  it("defines SetShiftPayrollRateMutation with exact schema signature and compiled Relay artifact", () => {
    const mutSrc = readSrc("src/api/mutations/SetShiftPayrollRateMutation.ts");
    expect(mutSrc).toContain("mutation SetShiftPayrollRateMutation");
    expect(mutSrc).toContain("$eventUuid: String!");
    expect(mutSrc).toContain("$ambassadorUuid: String!");
    expect(mutSrc).toContain("$hourlyRate: Float!");
    expect(mutSrc).toContain("setShiftPayrollRate(");
    for (const field of ["ok", "eventUuid", "ambassadorUuid", "hourlyRate", "message"]) {
      expect(mutSrc).toContain(field);
    }
    expect(
      existsSync(
        resolve(
          ROOT,
          "src/api/mutations/__generated__/SetShiftPayrollRateMutation.graphql.ts",
        ),
      ),
    ).toBe(true);
  });

  it("validates hourly rates strictly (>0, <=500) and formats labels cleanly", () => {
    expect(PAYROLL_RATE_PRESETS).toEqual([25, 30, 35, 40]);
    expect(MIN_PAYROLL_HOURLY_RATE).toBe(0.01);
    expect(MAX_PAYROLL_HOURLY_RATE).toBe(500);

    expect(validatePayrollHourlyRate("")).toMatchObject({ valid: false });
    expect(validatePayrollHourlyRate("0")).toMatchObject({ valid: false });
    expect(validatePayrollHourlyRate("-12")).toMatchObject({ valid: false });
    expect(validatePayrollHourlyRate("0.001")).toMatchObject({ valid: false });
    expect(validatePayrollHourlyRate("500.01")).toMatchObject({ valid: false });
    expect(validatePayrollHourlyRate("abc")).toMatchObject({ valid: false });

    expect(validatePayrollHourlyRate("0.01")).toEqual({ valid: true, rate: 0.01 });
    expect(validatePayrollHourlyRate("30")).toEqual({ valid: true, rate: 30 });
    expect(validatePayrollHourlyRate("$32.50/hr")).toEqual({ valid: true, rate: 32.5 });
    expect(validatePayrollHourlyRate(500)).toEqual({ valid: true, rate: 500 });

    expect(formatHourlyRateLabel(30)).toBe("$30/h");
    expect(formatHourlyRateLabel(32.5)).toBe("$32.50/h");
  });

  it("renders dashed orange Set rate pill when missing, $XX/h when set, and themed popover with $25/$30/$35/$40 presets", () => {
    const missingHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ShiftRateEditorCell
          eventUuid="ev-101"
          ambassadorUuid="ba-101"
          rate={null}
          onRateSaved={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(missingHtml).toContain('data-testid="payroll-shift-rate-btn"');
    expect(missingHtml).toContain("Set rate");
    expect(missingHtml).toContain("1px dashed var(--spark-orange)");
    expect(missingHtml).toContain("rounded-[6px]");

    const existingHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ShiftRateEditorCell
          eventUuid="ev-101"
          ambassadorUuid="ba-101"
          rate={35}
          onRateSaved={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(existingHtml).toContain("$35/h");

    const openHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ShiftRateEditorCell
          eventUuid="ev-101"
          ambassadorUuid="ba-101"
          rate={null}
          initialOpen
          onRateSaved={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(openHtml).toContain('data-testid="payroll-rate-popover"');
    expect(openHtml).toContain("var(--spark-surface)");
    expect(openHtml).toContain("var(--spark-border)");
    expect(openHtml).toContain("var(--spark-elev-2)");
    for (const preset of [25, 30, 35, 40]) {
      expect(openHtml).toContain(`data-testid="payroll-rate-preset-${preset}"`);
      expect(openHtml).toContain(`$${preset}`);
    }
    expect(openHtml).toContain('data-testid="payroll-rate-input"');
    expect(openHtml).toContain('min="0.01"');
    expect(openHtml).toContain('max="500"');
    expect(openHtml).toContain('step="0.5"');
    expect(openHtml).toContain('data-testid="payroll-rate-save-btn"');
  });

  it("commits SetShiftPayrollRateMutation on valid rate, invokes onSuccess/refresh, and rejects invalid or failed saves", () => {
    const onSuccess = vi.fn();
    const onError = vi.fn();

    hoisted.commitMutation.mockImplementationOnce(
      (cfg: {
        variables: Record<string, unknown>;
        onCompleted?: (res: unknown) => void;
      }) => {
        cfg.onCompleted?.({
          setShiftPayrollRate: {
            ok: true,
            eventUuid: cfg.variables.eventUuid,
            ambassadorUuid: cfg.variables.ambassadorUuid,
            hourlyRate: cfg.variables.hourlyRate,
            message: "Updated",
          },
        });
      },
    );

    const submitted = commitShiftPayrollRate({
      rawValue: 30,
      eventUuid: "ev-pay-1",
      ambassadorUuid: "ba-pay-1",
      commit: hoisted.commitMutation,
      onSuccess,
      onError,
    });

    expect(submitted).toBe(true);
    expect(hoisted.commitMutation).toHaveBeenCalledTimes(1);
    expect(hoisted.commitMutation.mock.calls[0][0].variables).toEqual({
      eventUuid: "ev-pay-1",
      ambassadorUuid: "ba-pay-1",
      hourlyRate: 30,
    });
    expect(onSuccess).toHaveBeenCalledWith(30);
    expect(onError).not.toHaveBeenCalled();

    // Invalid rate blocks mutation immediately
    const rejected = commitShiftPayrollRate({
      rawValue: 0,
      eventUuid: "ev-pay-1",
      ambassadorUuid: "ba-pay-1",
      commit: hoisted.commitMutation,
      onSuccess,
      onError,
    });
    expect(rejected).toBe(false);
    expect(hoisted.commitMutation).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);

    // Server error (ok: false) surfaces error without calling onSuccess
    hoisted.commitMutation.mockImplementationOnce(
      (cfg: { onCompleted?: (res: unknown) => void }) => {
        cfg.onCompleted?.({
          setShiftPayrollRate: {
            ok: false,
            hourlyRate: 0,
            message: "Shift not found",
          },
        });
      },
    );
    commitShiftPayrollRate({
      rawValue: 35,
      eventUuid: "ev-missing",
      ambassadorUuid: "ba-pay-1",
      commit: hoisted.commitMutation,
      onSuccess,
      onError,
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenLastCalledWith("Shift not found");

    const rowsSrc = readSrc("src/components/pages/staffing/TimesheetShiftRows.tsx");
    expect(rowsSrc).toContain("SetShiftPayrollRateMutation");
    expect(rowsSrc).toContain("Saved ${formatHourlyRateLabel(appliedRate)} for shift");
    expect(rowsSrc).toContain("onRateSaved");
  });

  it("preserves all Wave 12 SparkPayroll invariants while wiring inline rate refresh & quick missing-rate expand", () => {
    const payrollSrc = readSrc("src/components/pages/staffing/SparkPayroll.tsx");

    // Wave 12 invariants preserved
    expect(payrollSrc).toContain("<SparkPageHeader");
    expect(payrollSrc).toContain('className="spark-kpi-band mb-4"');
    expect(payrollSrc).toContain('data-testid="payroll-command-bar"');
    expect(payrollSrc).toContain('data-testid="payroll-tools-trigger"');
    expect(payrollSrc).toContain('data-testid="payroll-review-only-pill"');
    expect(payrollSrc).toContain('data-testid="payroll-high-only-pill"');
    expect(payrollSrc).toContain('reviewOnly ? "#ffffff" : "var(--spark-orange)"');
    expect(payrollSrc).toContain('highOnly ? "#ffffff" : "var(--spark-orange)"');
    expect(payrollSrc).toContain('"var(--spark-badge-alert-bg, #c2410c)"');

    // Wave 13 inline rate refresh + missing-rate row affordance wired
    expect(payrollSrc).toContain('data-testid="payroll-row-missing-rate-btn"');
    expect(payrollSrc).toContain("onRateSaved={refreshTimesheet}");
    expect(payrollSrc).toContain("onChanged={refreshTimesheet}");
    expect(payrollSrc).toContain('refreshKey === 0 ? "store-and-network" : "network-only"');
  });
});
