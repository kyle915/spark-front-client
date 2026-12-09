import { readFileSync } from "node:fs";
import path from "node:path";
import React, { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  calendarQueryWindow,
  stepCalendarAnchor,
  weekDays,
  ymdOf,
} from "./calendarGridUtils";
import type {
  CalendarCoverRequest,
  CalendarStaffingShift,
  CalendarStaffingWeekData,
} from "./calendarStaffingClient";
import {
  filterStaffingWeekData,
  formatDaysAwayLabel,
  getCalendarViewTabs,
  resolveCoverageRailOpen,
  summarizeStaffingWeek,
  upcomingRetailHolidays,
} from "./calendarStaffingUtils";
import {
  BaShiftCard,
  CalendarByBaGrid,
  OpenShiftPill,
} from "./CalendarByBaGrid";
import {
  CalendarCoverageRail,
  CoverRequestCard,
} from "./CalendarCoverageRail";

/* ───────────────── test fixtures ───────────────── */

const ANCHOR_WEEK = new Date(2026, 4, 20); // Wed May 20, 2026 -> week Mon May 18..Sun May 24
const DAYS = weekDays(ANCHOR_WEEK);

const OPEN_SHIFT: CalendarStaffingShift = {
  eventId: "RXZlbnRUeXBlOjEwMQ==",
  eventUuid: "ev-open-1",
  eventName: "2026-05-21 - Whole Foods Venice",
  brandName: "Brew Dr. Kombucha",
  store: "Whole Foods Venice",
  date: "2026-05-21",
  startTime: "2026-05-21T18:00:00+00:00",
  endTime: "2026-05-21T22:00:00+00:00",
  startLocal: "11:00 AM",
  endLocal: "3:00 PM",
  hours: 4,
  estimatedPay: 100,
  status: "open",
  neededCount: 2,
  assignedCount: 0,
  isLiveNow: false,
};

const LIVE_SHIFT: CalendarStaffingShift = {
  eventId: "RXZlbnRUeXBlOjEwMg==",
  eventUuid: "ev-live-1",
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
  status: "clocked_in",
  neededCount: 1,
  assignedCount: 1,
  isLiveNow: true,
};

const SCHEDULED_SHIFT: CalendarStaffingShift = {
  eventId: "RXZlbnRUeXBlOjEwMw==",
  eventUuid: "ev-sched-2",
  eventName: "Trader Joe's #142",
  brandName: "Liquid Death",
  store: "Trader Joe's #142",
  date: "2026-05-22",
  startTime: "2026-05-22T19:00:00+00:00",
  endTime: "2026-05-22T23:30:00+00:00",
  startLocal: "2:00 PM",
  endLocal: "6:30 PM",
  hours: 4.5,
  estimatedPay: 135,
  status: "confirmed",
  neededCount: 1,
  assignedCount: 1,
  isLiveNow: false,
};

const URGENT_COVER: CalendarCoverRequest = {
  eventId: "RXZlbnRUeXBlOjIwMQ==",
  eventUuid: "ev-cover-1",
  eventName: "05/21/2026 - Erewhon Santa Monica",
  brandName: "Feel Free",
  date: "2026-05-21",
  startTime: "2026-05-21T16:00:00+00:00",
  reason: "BA dropped — starts in 14h",
  hourlyRate: 30,
  isUrgent: true,
};

const SAMPLE_WEEK_DATA: CalendarStaffingWeekData = {
  startDate: "2026-05-18",
  endDate: "2026-05-24",
  openShifts: [OPEN_SHIFT],
  baRows: [
    {
      ambassadorId: "QW1iYXNzYWRvcjox",
      ambassadorUuid: "ba-1",
      name: "Maya Lin",
      phone: "512-555-0101",
      hourlyRate: 30,
      totalHours: 8.5,
      estimatedPay: 255,
      isComplianceReady: true,
      readinessMissing: [],
      shifts: [LIVE_SHIFT, SCHEDULED_SHIFT],
    },
    {
      ambassadorId: "QW1iYXNzYWRvcjoy",
      ambassadorUuid: "ba-2",
      name: "Jordan Reyes",
      phone: null,
      hourlyRate: 25,
      totalHours: 4,
      estimatedPay: 100,
      isComplianceReady: false,
      readinessMissing: ["W-9 missing", "Alcohol permit expired"],
      shifts: [
        {
          ...SCHEDULED_SHIFT,
          eventId: "RXZlbnRUeXBlOjEwNA==",
          eventUuid: "ev-sched-3",
          eventName: "Kroger #88",
          store: "Kroger #88",
          date: "2026-05-23",
          hours: 4,
          estimatedPay: 100,
          status: "unconfirmed",
        },
      ],
    },
  ],
  dailyTotals: [
    { date: "2026-05-18", shiftCount: 0, openCount: 0, totalHours: 0, estimatedPay: 0 },
    { date: "2026-05-19", shiftCount: 0, openCount: 0, totalHours: 0, estimatedPay: 0 },
    { date: "2026-05-20", shiftCount: 1, openCount: 0, totalHours: 4, estimatedPay: 120 },
    { date: "2026-05-21", shiftCount: 1, openCount: 1, totalHours: 4, estimatedPay: 100 },
    { date: "2026-05-22", shiftCount: 1, openCount: 0, totalHours: 4.5, estimatedPay: 135 },
    { date: "2026-05-23", shiftCount: 1, openCount: 0, totalHours: 4, estimatedPay: 100 },
    { date: "2026-05-24", shiftCount: 0, openCount: 0, totalHours: 0, estimatedPay: 0 },
  ],
  activeShiftsNow: [LIVE_SHIFT],
  openCoverRequests: [URGENT_COVER],
};

function findButtonWithText(
  node: unknown,
  needle: string,
): React.ReactElement<{ onClick?: (e?: unknown) => void; children?: ReactNode }> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findButtonWithText(item, needle);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const props = node.props as {
    onClick?: (e?: unknown) => void;
    children?: ReactNode;
  };
  if (node.type === "button") {
    const text = renderToStaticMarkup(node);
    if (text.includes(needle)) {
      return node as React.ReactElement<{
        onClick?: (e?: unknown) => void;
        children?: ReactNode;
      }>;
    }
  }
  return findButtonWithText(props.children, needle);
}

/* ───────────────── upcomingRetailHolidays ───────────────── */

describe("upcomingRetailHolidays", () => {
  it("computes exact US retail & beverage-peak floating and fixed dates for 2026", () => {
    const all2026 = upcomingRetailHolidays(new Date(2026, 0, 1), 12);
    expect(all2026.map((h) => [h.name, h.date])).toEqual([
      ["New Year's Day", "2026-01-01"],
      ["Super Bowl Sunday", "2026-02-08"], // 2nd Sunday of Feb 2026
      ["Memorial Day", "2026-05-25"], // Last Monday of May 2026
      ["Juneteenth", "2026-06-19"],
      ["Independence Day", "2026-07-04"],
      ["Labor Day", "2026-09-07"], // 1st Monday of Sep 2026
      ["Halloween", "2026-10-31"],
      ["Thanksgiving", "2026-11-26"], // 4th Thursday of Nov 2026
      ["Black Friday", "2026-11-27"], // Day after Thanksgiving
      ["Christmas Eve", "2026-12-24"],
      ["Christmas Day", "2026-12-25"],
      ["New Year's Eve", "2026-12-31"],
    ]);
    expect(all2026[0].daysAway).toBe(0);
    expect(formatDaysAwayLabel(0)).toBe("Today");
    expect(formatDaysAwayLabel(1)).toBe("Tomorrow");
    expect(formatDaysAwayLabel(12)).toBe("In 12d");
  });

  it("rolls across year boundaries cleanly and recalculates floating dates for 2027", () => {
    const holidays = upcomingRetailHolidays(new Date(2026, 11, 26), 4);
    expect(holidays.map((h) => [h.name, h.date, h.daysAway])).toEqual([
      ["New Year's Eve", "2026-12-31", 5],
      ["New Year's Day", "2027-01-01", 6],
      ["Super Bowl Sunday", "2027-02-14", 50], // 2nd Sunday of Feb 2027
      ["Memorial Day", "2027-05-31", 156], // Last Monday of May 2027
    ]);
  });

  it("computes exact Thanksgiving 2027 (4th Thursday of Nov) & Labor Day 2027", () => {
    const late2027 = upcomingRetailHolidays(new Date(2027, 8, 1), 4);
    expect(late2027.map((h) => [h.name, h.date])).toEqual([
      ["Labor Day", "2027-09-06"],
      ["Halloween", "2027-10-31"],
      ["Thanksgiving", "2027-11-25"],
      ["Black Friday", "2027-11-26"],
    ]);
  });
});

/* ───────────────── Admin-only By BA & rail helpers ───────────────── */

describe("admin-only By BA view tabs, stepping, and coverage rail rules", () => {
  it("exposes By BA ONLY when isAdmin is true and keeps clients on Day / Week / Month", () => {
    expect(getCalendarViewTabs(false).map((t) => t.key)).toEqual([
      "day",
      "week",
      "month",
    ]);
    expect(getCalendarViewTabs(true).map((t) => t.key)).toEqual([
      "day",
      "week",
      "month",
      "by_ba",
    ]);
    expect(getCalendarViewTabs(true)[3].label).toBe("By BA");
  });

  it("steps and windows by_ba cleanly as a 7-day Monday..Sunday week", () => {
    const { visibleDays } = calendarQueryWindow(ANCHOR_WEEK, "by_ba");
    expect(visibleDays).toHaveLength(7);
    expect(ymdOf(visibleDays[0])).toBe("2026-05-18");
    expect(ymdOf(visibleDays[6])).toBe("2026-05-24");

    const next = stepCalendarAnchor(ANCHOR_WEEK, "by_ba", 1);
    expect(ymdOf(next)).toBe("2026-05-27");
  });

  it("defaults coverage rail open on by_ba or when open cover requests exist, while honoring user preference", () => {
    expect(
      resolveCoverageRailOpen({
        userPref: null,
        view: "by_ba",
        openCoverRequestsCount: 0,
      }),
    ).toBe(true);
    expect(
      resolveCoverageRailOpen({
        userPref: null,
        view: "week",
        openCoverRequestsCount: 2,
      }),
    ).toBe(true);
    expect(
      resolveCoverageRailOpen({
        userPref: null,
        view: "week",
        openCoverRequestsCount: 0,
      }),
    ).toBe(false);
    expect(
      resolveCoverageRailOpen({
        userPref: "closed",
        view: "by_ba",
        openCoverRequestsCount: 5,
      }),
    ).toBe(false);
    expect(
      resolveCoverageRailOpen({
        userPref: "open",
        view: "month",
        openCoverRequestsCount: 0,
      }),
    ).toBe(true);
  });

  it("filters By BA data by BA name, store/brand search, and unstaffedOnly", () => {
    const byBaName = filterStaffingWeekData(SAMPLE_WEEK_DATA, {
      searchQuery: "maya",
      unstaffedOnly: false,
    });
    expect(byBaName.baRows.map((r) => r.name)).toEqual(["Maya Lin"]);
    expect(byBaName.openShifts).toHaveLength(0);

    const onlyOpen = filterStaffingWeekData(SAMPLE_WEEK_DATA, {
      searchQuery: "",
      unstaffedOnly: true,
    });
    expect(onlyOpen.baRows).toHaveLength(0);
    expect(onlyOpen.openShifts).toHaveLength(1);
    expect(summarizeStaffingWeek(onlyOpen).openCount).toBe(1);
  });
});

/* ───────────────── CalendarByBaGrid rendering ───────────────── */

describe("CalendarByBaGrid", () => {
  const noop = () => {};

  it("renders timezone hint, weekly summary, Open shifts top lane, BA rows with hours/pay & readiness badge, and daily labor totals footer", () => {
    const html = renderToStaticMarkup(
      <CalendarByBaGrid
        days={DAYS}
        data={SAMPLE_WEEK_DATA}
        today={new Date(2026, 4, 20)}
        onAssignOpenShift={noop}
        onOpenBaProfile={noop}
        onOpenShift={noop}
      />,
    );

    // Timezone strip + weekly summary totals
    expect(html).toContain("Times shown in each venue&#x27;s local time zone");
    expect(html).toContain("4 shifts");
    expect(html).toContain("16.5h");
    expect(html).toContain("$455 est. labor");
    expect(html).toContain("1 open");

    // Sticky Team member column & responsive scroll container
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("position:sticky;left:0");
    expect(html).toContain("Team member");

    // Pinned Open shifts top row with semantic warning tokens
    expect(html).toContain('data-testid="by-ba-open-shifts-row"');
    expect(html).toContain("Open shifts");
    expect(html).toContain("Whole Foods Venice");
    expect(html).toContain("var(--spark-warn-bg)");
    expect(html).toContain("var(--spark-warn-badge-ink)");
    expect(html).toContain("var(--spark-warn-border)");

    // Ambassador rows: hours, estimated pay, live dot, and compliance readiness badge
    expect(html).toContain("Maya Lin");
    expect(html).toContain("8.5h · $255");
    expect(html).toContain("Total Wine Austin");
    expect(html).toContain("12:00 PM–4:00 PM");
    expect(html).toContain("spark-live-clock-dot");
    expect(html).toContain("LIVE");

    expect(html).toContain("Jordan Reyes");
    expect(html).toContain("4.0h · $100");
    expect(html).toContain("W-9 missing");
    expect(html).toContain("var(--spark-danger-bg)");

    // Footer daily rollup row
    expect(html).toContain('data-testid="by-ba-daily-totals-row"');
    expect(html).toContain("Weekly total");
    expect(html).toContain("$455 · 16.5h");
    expect(html).toContain("$120");
    expect(html).toContain("$135");
  });

  it("invokes onAssignOpenShift and onOpenShift when clicking open-shift pills and BA shift cards", () => {
    const onAssign = vi.fn();
    const openEl = OpenShiftPill({
      shift: OPEN_SHIFT,
      onAssignOpenShift: onAssign,
    });
    const openBtn = findButtonWithText(openEl, "Whole Foods Venice");
    expect(openBtn).not.toBeNull();
    openBtn?.props.onClick?.();
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(onAssign).toHaveBeenCalledWith(OPEN_SHIFT);

    const onOpenShift = vi.fn();
    const cardEl = BaShiftCard({
      shift: LIVE_SHIFT,
      onOpenShift,
    });
    const cardBtn = findButtonWithText(cardEl, "Total Wine Austin");
    expect(cardBtn).not.toBeNull();
    const fakeEvent = { metaKey: false } as React.MouseEvent;
    cardBtn?.props.onClick?.(fakeEvent);
    expect(onOpenShift).toHaveBeenCalledWith(LIVE_SHIFT.eventUuid, fakeEvent);
  });
});

/* ───────────────── CalendarCoverageRail rendering ───────────────── */

describe("CalendarCoverageRail", () => {
  const noop = () => {};

  it("renders Live on Shift, Open & Cover Requests with Urgent badge + Assign BA, and Upcoming Retail Holidays", () => {
    const html = renderToStaticMarkup(
      <CalendarCoverageRail
        data={SAMPLE_WEEK_DATA}
        anchorDate={new Date(2026, 4, 20)}
        onAssignCover={noop}
        onOpenShift={noop}
        onClose={noop}
      />,
    );

    // Live on Shift
    expect(html).toContain("Live on Shift");
    expect(html).toContain("Total Wine Austin");
    expect(html).toContain("Torch");
    expect(html).toContain("spark-live-clock-dot");

    // Open & Cover Requests
    expect(html).toContain("Open &amp; Cover Requests");
    expect(html).toContain("Erewhon Santa Monica");
    expect(html).toContain("Feel Free");
    expect(html).toContain("Urgent");
    expect(html).toContain("BA dropped — starts in 14h");
    expect(html).toContain("$30/hr");
    expect(html).toContain("Assign BA");

    // Upcoming Retail Holidays anchored on May 20, 2026
    expect(html).toContain("Upcoming Retail Holidays");
    expect(html).toContain("Memorial Day");
    expect(html).toContain("Mon, May 25");
    expect(html).toContain("In 5d");
    expect(html).toContain("Juneteenth");
    expect(html).toContain("Independence Day");
    expect(html).toContain("Labor Day");
  });

  it("renders quiet empty states when no shifts are live or requesting cover", () => {
    const emptyData: CalendarStaffingWeekData = {
      ...SAMPLE_WEEK_DATA,
      activeShiftsNow: [],
      openCoverRequests: [],
    };
    const html = renderToStaticMarkup(
      <CalendarCoverageRail
        data={emptyData}
        anchorDate={new Date(2026, 4, 20)}
        onAssignCover={noop}
        onOpenShift={noop}
      />,
    );

    expect(html).toContain("No shifts live right now");
    expect(html).toContain("All upcoming shifts covered");
    expect(html).toContain("Memorial Day");
  });

  it("fires onAssignCover when clicking the 1-click Assign BA button on a cover request", () => {
    const onAssignCover = vi.fn();
    const onOpenShift = vi.fn();
    const card = CoverRequestCard({
      request: URGENT_COVER,
      onAssignCover,
      onOpenShift,
    });
    const assignBtn = findButtonWithText(card, "Assign BA");
    expect(assignBtn).not.toBeNull();
    assignBtn?.props.onClick?.();
    expect(onAssignCover).toHaveBeenCalledTimes(1);
    expect(onAssignCover).toHaveBeenCalledWith(URGENT_COVER);
  });
});

/* ───────────────── SparkCalendar integration guardrails ───────────────── */

describe("SparkCalendar wiring invariants", () => {
  const calendarSrc = readFileSync(
    path.resolve(__dirname, "SparkCalendar.tsx"),
    "utf8",
  );
  const gridSrc = readFileSync(
    path.resolve(__dirname, "CalendarByBaGrid.tsx"),
    "utf8",
  );
  const railSrc = readFileSync(
    path.resolve(__dirname, "CalendarCoverageRail.tsx"),
    "utf8",
  );

  it("lazy-loads CalendarByBaGrid and CalendarCoverageRail and gates both behind isAdmin", () => {
    expect(calendarSrc).toContain('lazy(() => import("./CalendarByBaGrid"))');
    expect(calendarSrc).toContain('lazy(() => import("./CalendarCoverageRail"))');
    expect(calendarSrc).toContain("getCalendarViewTabs(isAdmin)");
    expect(calendarSrc).toContain("calendar-coverage-rail-slot");
    expect(calendarSrc).toContain("hidden lg:block");
  });

  it("uses semantic --spark-* tokens with zero forbidden hardcoded hex values", () => {
    for (const src of [calendarSrc, gridSrc, railSrc]) {
      expect(src).not.toContain("#c5f546");
      expect(src).not.toContain("#fde047");
      expect(src).not.toContain("#7dd3fc");
      expect(src).not.toContain("max-w-7xl");
      expect(src).not.toContain("window.location.reload");
    }
  });
});
