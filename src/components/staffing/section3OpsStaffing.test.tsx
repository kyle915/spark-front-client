import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: () => ({}),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (
    selector: (s: { showAlert: () => void; showUndoable: () => void }) => unknown,
  ) => selector({ showAlert: vi.fn(), showUndoable: vi.fn() }),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: () => ({ tenantId: "VGVuYW50OjEwMQ==" }),
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  refreshSidebarCounts: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/components/pages/staffing/SparkStaffingBoard", () => ({
  BulkBaPicker: () => null,
}));

import {
  formatTightTravelBadge,
  isDoubleBookingConflictMessage,
  resolveCandidateConflict,
  stripForceOverlapHint,
} from "./conflictHelpers";
import {
  classifyGeofenceMismatch,
  maxGeofenceMismatch,
  parseClockInGeofencePrompt,
} from "./geofenceHelpers";
import GeofenceBadge from "./GeofenceBadge";
import SmartBaMatchList from "./SmartBaMatchList";
import {
  computeRecurringSeriesDates,
  formatRecurringDatePreview,
  formatRecurringSuccessToast,
} from "@/requests/recurringSeriesHelpers";
import {
  formatBulkRescheduleSummary,
  validateBulkDeltaDays,
  validateBulkTargetDate,
} from "@/requests/bulkRescheduleHelpers";
import TrackerBulkBar from "@/requests/TrackerBulkBar";

const ROOT = resolve(__dirname, "../../..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Section 3.1: Cross-Tenant BA Double-Booking & Drive-Time Conflict Helpers", () => {
  it("classifies double-booked vs tight-travel vs clean candidates", () => {
    expect(
      resolveCandidateConflict({
        hasTimeConflict: true,
        hasTravelWarning: true,
        travelBufferMinutes: 10,
        conflictSummary: "Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM",
      }),
    ).toEqual({
      kind: "double_booked",
      badgeLabel: "Double-booked",
      summary: "Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM",
    });

    expect(
      resolveCandidateConflict({
        hasTimeConflict: false,
        hasTravelWarning: true,
        travelBufferMinutes: 25,
        conflictSummary: "25m buffer after Spec's Austin",
      }),
    ).toEqual({
      kind: "tight_travel",
      badgeLabel: "Tight travel (25m)",
      summary: "25m buffer after Spec's Austin",
    });

    expect(
      resolveCandidateConflict({
        hasTimeConflict: false,
        hasTravelWarning: false,
      }),
    ).toEqual({
      kind: "none",
      badgeLabel: null,
      summary: null,
    });

    expect(formatTightTravelBadge(null)).toBe("Tight travel");
    expect(formatTightTravelBadge(18.4)).toBe("Tight travel (18m)");
  });

  it("detects and cleans backend double-booking override messages", () => {
    const raw =
      "Double-booking conflict: Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM. Pass forceOverlap to assign anyway.";
    expect(isDoubleBookingConflictMessage(raw)).toBe(true);
    expect(isDoubleBookingConflictMessage("Permission denied.")).toBe(false);
    expect(stripForceOverlapHint(raw)).toBe(
      "Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM.",
    );
  });

  it("renders high-contrast Double-booked and Tight travel badges in SmartBaMatchList", () => {
    const html = renderToStaticMarkup(
      <SmartBaMatchList
        matches={[
          {
            baId: "ba-1",
            name: "Jordan Lee",
            score: 88,
            summaryReason: "4 Brand X demos",
            reasons: ["Nearby"],
            hasTimeConflict: true,
            hasTravelWarning: false,
            conflictSummary: "Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM",
          },
          {
            baId: "ba-2",
            name: "Taylor Chen",
            score: 82,
            summaryReason: "Brand certified",
            reasons: ["Reliable"],
            hasTimeConflict: false,
            hasTravelWarning: true,
            travelBufferMinutes: 20,
            conflictSummary: "20m gap from prior shift",
          },
        ]}
      />,
    );

    expect(html).toContain("Double-booked");
    expect(html).toContain("Overlap: Total Wine (Brand X) 2:00 PM–6:00 PM");
    expect(html).toContain("var(--spark-danger-ink)");
    expect(html).toContain("Tight travel (20m)");
    expect(html).toContain("20m gap from prior shift");
    expect(html).toContain("var(--spark-warn-badge-ink)");
  });

  it("renders pre-shift compliance readiness pills on SmartBaMatchList and wires readiness fields", () => {
    const html = renderToStaticMarkup(
      <SmartBaMatchList
        matches={[
          {
            baId: "ba-3",
            name: "Morgan Patel",
            score: 79,
            summaryReason: "Local to Austin",
            reasons: ["Nearby"],
            isComplianceReady: false,
            readinessMissing: ["Missing ICA", "No Wingspan"],
          },
        ]}
      />,
    );
    expect(html).toContain("Missing ICA +1");
    expect(html).toContain("var(--spark-warn-badge-ink)");

    const smartQuery = readSrc("src/api/queries/SmartBaMatchesQuery.ts");
    expect(smartQuery).toContain("isComplianceReady");
    expect(smartQuery).toContain("readinessMissing");

    const liveQuery = readSrc("src/api/queries/LiveShiftBoardQuery.ts");
    expect(liveQuery).toContain("isComplianceReady");
    expect(liveQuery).toContain("readinessMissing");

    const systemHealth = readSrc(
      "src/components/pages/system-health/SparkSystemHealth.tsx",
    );
    expect(systemHealth).toContain("suppressedEmails");
    expect(systemHealth).toContain("emailDeliveryConfigHealth");
    expect(systemHealth).toContain("unsuppressEmail");
    expect(systemHealth).toContain("Email Delivery");
  });

  it("wires smartBaMatches conflict fields and one forceOverlap confirmation for both places", () => {
    const query = readSrc("src/api/queries/SmartBaMatchesQuery.ts");
    for (const field of [
      "hasTimeConflict",
      "hasTravelWarning",
      "travelBufferMinutes",
      "conflictSummary",
    ]) {
      expect(query).toContain(field);
    }
    expect(readSrc("src/components/staffing/useAssignToShift.ts")).toContain("forceOverlap");
    const question = readSrc("src/components/staffing/DoubleBookConfirm.tsx");
    expect(question).toContain("Assign anyway (double-book)");
    expect(question).toContain("<SparkConfirm");
    for (const place of ["InviteBAModal", "SmartStaffingPanel"]) {
      const source = readSrc(`src/requests/${place}.tsx`);
      expect(source).toContain("useAssignToShift(eventId");
      expect(source).toContain("<DoubleBookConfirm");
    }
  });
});

describe("Section 3.2: Check-In GPS Geofence Prompt & Out-of-Bounds Ops Badges", () => {
  it("classifies out-of-range severity thresholds accurately", () => {
    expect(classifyGeofenceMismatch(null).show).toBe(false);
    expect(classifyGeofenceMismatch(0).show).toBe(false);
    expect(classifyGeofenceMismatch(-1).show).toBe(false);

    const warn = classifyGeofenceMismatch(1.24);
    expect(warn).toEqual({
      show: true,
      severity: "warn",
      label: "Out of range (1.2 mi)",
      miles: 1.24,
    });

    const danger = classifyGeofenceMismatch(2.0);
    expect(danger).toEqual({
      show: true,
      severity: "danger",
      label: "Out of range (2.0 mi)",
      miles: 2.0,
    });

    expect(maxGeofenceMismatch([null, 0, 0.8, 3.4, 1.2])).toBe(3.4);
    expect(maxGeofenceMismatch([null, 0, undefined])).toBeNull();
  });

  it("parses public web check-in 409 geofence_mismatch responses cleanly", () => {
    expect(
      parseClockInGeofencePrompt(
        409,
        {
          code: "geofence_mismatch",
          geofenceMismatchMiles: 3.16,
          message:
            "You appear to be 3.2 mi from Total Wine. Confirm you are at the venue to check in.",
        },
        "Total Wine",
      ),
    ).toEqual({
      mismatchMiles: 3.16,
      message:
        "You appear to be 3.2 mi from Total Wine. Confirm you are at the venue to check in.",
    });

    const fallback = parseClockInGeofencePrompt(
      409,
      { geofenceMismatchMiles: 1.5 },
      "Whole Foods Lamar",
    );
    expect(fallback?.mismatchMiles).toBe(1.5);
    expect(fallback?.message).toContain("1.5 mi from Whole Foods Lamar");

    expect(parseClockInGeofencePrompt(500, { code: "geofence_mismatch" })).toBeNull();
    expect(parseClockInGeofencePrompt(409, { code: "already_in" })).toBeNull();
  });

  it("renders theme-aware danger and warn GeofenceBadge variants", () => {
    expect(renderToStaticMarkup(<GeofenceBadge miles={null} />)).toBe("");

    const warnHtml = renderToStaticMarkup(<GeofenceBadge miles={1.1} />);
    expect(warnHtml).toContain("Out of range (1.1 mi)");
    expect(warnHtml).toContain('data-geofence-severity="warn"');
    expect(warnHtml).toContain("var(--spark-warn-badge-ink)");

    const dangerHtml = renderToStaticMarkup(<GeofenceBadge miles={4.6} />);
    expect(dangerHtml).toContain("Out of range (4.6 mi)");
    expect(dangerHtml).toContain('data-geofence-severity="danger"');
    expect(dangerHtml).toContain("var(--spark-danger-ink)");
  });

  it("wires geofence prompt in SparkCheckin and out-of-range flags across ops views", () => {
    const checkin = readSrc("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkin).toContain("Confirm your location");
    expect(checkin).toContain("Confirm &amp; check in anyway".replace("&amp;", "&"));
    expect(checkin).toContain("confirmFar: true");

    expect(readSrc("src/api/queries/LiveShiftBoardQuery.ts")).toContain(
      "geofenceMismatchMiles",
    );
    expect(readSrc("src/api/queries/PayrollTimesheetQuery.ts")).toContain(
      "geofenceMismatchMiles",
    );
    expect(readSrc("src/api/queries/PayrollTimesheetShiftsQuery.ts")).toContain(
      "geofenceMismatchMiles",
    );
    expect(readSrc("src/components/pages/staffing/SparkLiveBoard.tsx")).toContain(
      "<GeofenceBadge",
    );
    expect(readSrc("src/components/pages/staffing/SparkPayroll.tsx")).toContain(
      "<GeofenceBadge",
    );
    expect(readSrc("src/components/pages/staffing/TimesheetShiftRows.tsx")).toContain(
      "<GeofenceBadge",
    );
    expect(readSrc("src/recap/RecapQuickPeekSheet.tsx")).toContain(
      "<GeofenceBadge",
    );
    expect(readSrc("src/recap/useRecapGeofenceMismatch.ts")).toContain(
      "geofenceMismatchMiles",
    );
  });
});

describe("Section 3.3: Bulk Reschedule & Recurring Shift Series Helpers", () => {
  it("validates bulk reschedule deltaDays and targetDate inputs", () => {
    expect(validateBulkDeltaDays("7")).toEqual({ ok: true, value: 7 });
    expect(validateBulkDeltaDays("-14")).toEqual({ ok: true, value: -14 });
    expect(validateBulkDeltaDays("0").ok).toBe(false);
    expect(validateBulkDeltaDays("-181").ok).toBe(false);
    expect(validateBulkDeltaDays("366").ok).toBe(false);
    expect(validateBulkDeltaDays("3.5").ok).toBe(false);

    expect(validateBulkTargetDate("2026-12-19")).toEqual({
      ok: true,
      value: "2026-12-19",
    });
    expect(validateBulkTargetDate("2026-02-30").ok).toBe(false);
    expect(validateBulkTargetDate("").ok).toBe(false);

    expect(
      formatBulkRescheduleSummary({ movedCount: 3, skippedCount: 0 }),
    ).toBe("Moved 3 events");
    expect(
      formatBulkRescheduleSummary({ movedCount: 2, skippedCount: 1 }),
    ).toBe("Moved 2 events (1 skipped)");
  });

  it("computes DST-safe weekly and biweekly recurring date previews across year rollover", () => {
    const weekly = computeRecurringSeriesDates("2026-12-12", "weekly", 4);
    expect(weekly).toEqual([
      "2026-12-12",
      "2026-12-19",
      "2026-12-26",
      "2027-01-02",
    ]);
    expect(formatRecurringDatePreview(weekly)).toBe(
      "4 visits: Dec 12, Dec 19, Dec 26, Jan 2",
    );

    const biweekly = computeRecurringSeriesDates("2026-03-01", "biweekly", 3);
    expect(biweekly).toEqual(["2026-03-01", "2026-03-15", "2026-03-29"]);
    expect(formatRecurringDatePreview(biweekly)).toBe(
      "3 visits: Mar 1, Mar 15, Mar 29",
    );

    expect(formatRecurringSuccessToast("weekly", 4)).toBe(
      "Created 4-visit weekly series",
    );
    expect(formatRecurringSuccessToast("biweekly", 6)).toBe(
      "Created 6-visit biweekly series",
    );
  });

  it("renders Shift dates button in TrackerBulkBar only when linked events exist", () => {
    const withEvents = renderToStaticMarkup(
      <TrackerBulkBar
        rows={[{ id: "r1", statusSlug: "approved", eventId: "ev-1" }]}
        onDone={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(withEvents).toContain("Shift dates");

    const withoutEvents = renderToStaticMarkup(
      <TrackerBulkBar
        rows={[{ id: "r1", statusSlug: "pending", eventId: null }]}
        onDone={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(withoutEvents).not.toContain("Shift dates");
  });

  it("wires BulkRescheduleModal and CreateRecurringRequestSeriesMutation", () => {
    const modal = readSrc("src/requests/BulkRescheduleModal.tsx");
    expect(modal).toContain("BulkRescheduleEventsMutation");
    expect(modal).toContain("+7 days (1 week)");
    expect(modal).toContain("+14 days");
    expect(modal).toContain("-7 days");
    expect(modal).toContain("Move all to one date");
    expect(modal).toContain("skippedReasons");

    const create = readSrc("src/requests/SparkRequestCreate.tsx");
    expect(create).toContain("CreateRecurringRequestSeriesMutation");
    expect(create).toContain("Repeat this activation");
    expect(create).toContain("Repeat weekly");
    expect(create).toContain("Repeat every 2 weeks");
  });
});
