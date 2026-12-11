import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { buildShiftReceiptMetrics } from "./checkinReceiptAndSync";
import { ShiftCompleteCard } from "./CheckinDoneCards";
import { fieldIssueBody } from "./fieldIssues";
import RecapForm from "./RecapForm";
import { parseShiftHistory, shiftStatusView, type HistoryShift } from "./shiftHistory";
import { ShiftReceiptCard } from "./ShiftReceiptCard";
import { showStoreFix } from "./storeFixRules";
import type { Context } from "./checkinTypes";
import WalkupQuickInspectPane, {
  type WalkupInspectRow,
} from "../walkups/WalkupQuickInspectPane";

const ROOT = resolve(__dirname, "../../../..");
const readRepo = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

const baseCtx: Context = {
  mode: "tenant",
  brand: { name: "Meadowlark", primaryColor: "#16a34a" },
  event: {
    uuid: "ev-1",
    name: "Whole Foods Lamar",
    address: "525 N Lamar Blvd, Austin, TX",
    startTime: null,
    endTime: null,
    date: "2026-12-11",
    eventType: { id: "1", name: "Retail Sampling" },
  },
  session: {
    ambassadorName: "Jordan Rivera",
    clock: { state: "not_started", clockInAt: null, clockOutAt: null },
    hasRecap: true,
    pendingReview: false,
  },
};

describe("Wave 11 — Check-in No-Clock Hours, Promoted ProgramSwitch/StoreFix, and Walk-ups Missing Hours", () => {
  it("labels no-clock receipt metrics as 'No punch' while keeping numeric, recap-only, on-clock, and photos-only intact", () => {
    const noPunch = buildShiftReceiptMetrics({
      workedHoursValue: null,
      clockInAt: null,
      clockOutAt: null,
      snapshot: { samplesCount: 45, photosCount: 4, filedAt: "2026-12-11T19:00:00Z" },
    });
    expect(noPunch.hoursLabel).toBe("No punch");
    const receiptHtml = renderToStaticMarkup(<ShiftReceiptCard metrics={noPunch} />);
    expect(receiptHtml).toContain("No punch");

    expect(
      buildShiftReceiptMetrics({
        workedHoursValue: 4.5,
        clockInAt: "2026-12-11T14:00:00Z",
        clockOutAt: "2026-12-11T18:30:00Z",
        snapshot: null,
      }).hoursLabel,
    ).toBe("4.5 hrs");

    expect(
      buildShiftReceiptMetrics({
        workedHoursValue: null,
        clockInAt: null,
        clockOutAt: null,
        recapOnly: true,
        snapshot: null,
      }).hoursLabel,
    ).toBe("Recap only");

    expect(
      buildShiftReceiptMetrics({
        workedHoursValue: null,
        clockInAt: "2026-12-11T14:00:00Z",
        clockOutAt: null,
        snapshot: null,
      }).hoursLabel,
    ).toBe("On clock");

    expect(
      buildShiftReceiptMetrics({
        workedHoursValue: null,
        clockInAt: null,
        clockOutAt: null,
        photosOnly: true,
        snapshot: null,
      }).hoursLabel,
    ).toBe("—");
  });

  it("supports hours_reported and wrong_store_flagged field issues", () => {
    expect(JSON.parse(fieldIssueBody("hours_reported", "Shift hours 11:00-15:00", "tok-1"))).toEqual(
      {
        kind: "hours_reported",
        detail: "Shift hours 11:00-15:00",
        session: "tok-1",
      },
    );
    expect(
      JSON.parse(fieldIssueBody("wrong_store_flagged", "Actual: HEB Mueller", "tok-1")),
    ).toEqual({
      kind: "wrong_store_flagged",
      detail: "Actual: HEB Mueller",
      session: "tok-1",
    });
  });

  it("returns 'Hours needed' in shiftStatusView and parses noClock in parseShiftHistory", () => {
    const noClockShift: HistoryShift = {
      eventDate: "2026-12-11",
      name: "Whole Foods Lamar",
      address: "525 N Lamar Blvd",
      clockInAt: null,
      clockOutAt: null,
      onTheClock: false,
      hours: null,
      status: "confirmed",
      paidAt: null,
      recapFiled: true,
      noClock: true,
    };
    const view = shiftStatusView(noClockShift);
    expect(view).toEqual({
      label: "Hours needed",
      detail: "Recap received — waiting on lead to log your hours",
      tone: "wait",
    });

    const parsed = parseShiftHistory({
      shifts: [
        { ...noClockShift, status: "unknown_future_status", noClock: true },
        { ...noClockShift, clockInAt: "2026-12-11T15:00:00Z", hours: 4, noClock: undefined },
      ],
      totalHours: 4,
      windowDays: 60,
    });
    expect(parsed.shifts[0]?.noClock).toBe(true);
    expect(parsed.shifts[0]?.status).toBe("pending_review");
    expect(parsed.shifts[1]?.noClock).toBe(false);

    const myShiftsSrc = readRepo("src/components/pages/checkin/MyShiftsCard.tsx");
    expect(myShiftsSrc).toContain("No clock punch · recap filed");
  });

  it("renders checkin-report-hours-card and checkin-flag-wrong-store on ShiftCompleteCard when !clockInAt", () => {
    const noClockHtml = renderToStaticMarkup(
      <ShiftCompleteCard
        code="LD-TNBJ8K"
        token="tok-123"
        ctx={baseCtx}
        accent="#16a34a"
        clockInAt={null}
        queuedClockOut={null}
        ownQueuedRecap={null}
        hasQueuedWork={false}
        photosOnly={false}
        pastDay={false}
        secondShiftOk={false}
        pending={false}
        busy=""
        msg={null}
        switchNotice={null}
        onClockIn={vi.fn()}
        onClearQueuedClock={vi.fn()}
        onOpenRecap={vi.fn()}
        onRequestStartAnother={vi.fn(() => false)}
        onBlockIfUnsent={vi.fn(() => false)}
        onStartAnother={vi.fn(() => true)}
      />,
    );

    expect(noClockHtml).toContain('data-testid="checkin-report-hours-card"');
    expect(noClockHtml).toContain(
      "No clock-in was recorded for this shift. Send your shift hours so your lead can log them:",
    );
    expect(noClockHtml).toContain('type="time"');
    expect(noClockHtml).toContain("Send hours to lead");
    expect(noClockHtml).toContain('data-testid="checkin-flag-wrong-store"');
    expect(noClockHtml).toContain("Wrong store on receipt? Flag for lead");
    expect(noClockHtml).toContain("No punch");

    const clockedHtml = renderToStaticMarkup(
      <ShiftCompleteCard
        code="LD-TNBJ8K"
        token="tok-123"
        ctx={{
          ...baseCtx,
          session: {
            ...baseCtx.session!,
            clock: {
              state: "clocked_out",
              clockInAt: "2026-12-11T14:00:00Z",
              clockOutAt: "2026-12-11T18:00:00Z",
            },
          },
        }}
        accent="#16a34a"
        clockInAt="2026-12-11T14:00:00Z"
        queuedClockOut={null}
        ownQueuedRecap={null}
        hasQueuedWork={false}
        photosOnly={false}
        pastDay={false}
        secondShiftOk={false}
        pending={false}
        busy=""
        msg={null}
        switchNotice={null}
        onClockIn={vi.fn()}
        onClearQueuedClock={vi.fn()}
        onOpenRecap={vi.fn()}
        onRequestStartAnother={vi.fn(() => false)}
        onBlockIfUnsent={vi.fn(() => false)}
        onStartAnother={vi.fn(() => true)}
      />,
    );

    expect(clockedHtml).not.toContain('data-testid="checkin-report-hours-card"');
    expect(clockedHtml).toContain('data-testid="checkin-flag-wrong-store"');

    const photosOnlyHtml = renderToStaticMarkup(
      <ShiftCompleteCard
        code="KA-FE8ZXR"
        token="tok-123"
        ctx={baseCtx}
        accent="#1c1917"
        clockInAt={null}
        queuedClockOut={null}
        ownQueuedRecap={null}
        hasQueuedWork={false}
        photosOnly={true}
        pastDay={false}
        secondShiftOk={false}
        pending={false}
        busy=""
        msg={null}
        switchNotice={null}
        onClockIn={vi.fn()}
        onClearQueuedClock={vi.fn()}
        onOpenRecap={vi.fn()}
        onRequestStartAnother={vi.fn(() => false)}
        onBlockIfUnsent={vi.fn(() => false)}
        onStartAnother={vi.fn(() => true)}
      />,
    );

    expect(photosOnlyHtml).not.toContain('data-testid="checkin-report-hours-card"');
    expect(photosOnlyHtml).not.toContain('data-testid="checkin-flag-wrong-store"');
  });

  it("enables pre-clock StoreFix, promotes ProgramSwitch above Shift prep, and renders RecapForm shift context strip", () => {
    expect(
      showStoreFix({
        state: { allowed: true, storeName: "Kroger" },
        clockState: "not_started",
        hasRecap: false,
        recapOnly: false,
        recapQueued: false,
        leftover: false,
      }),
    ).toBe(true);
    expect(
      showStoreFix({
        state: { allowed: false, code: "not_clocked_in" },
        clockState: "not_started",
        hasRecap: false,
        recapOnly: false,
        recapQueued: false,
        leftover: false,
      }),
    ).toBe(true);
    expect(
      showStoreFix({
        state: { allowed: false, code: "market_mode" },
        clockState: "not_started",
        hasRecap: false,
        recapOnly: false,
        recapQueued: false,
        leftover: false,
      }),
    ).toBe(false);

    const checkinSrc = readRepo("src/components/pages/checkin/SparkCheckin.tsx");
    const prepSectionStart = checkinSrc.indexOf('aria-label="Shift prep and resources"');
    const storeFixPos = checkinSrc.indexOf("<StoreFix");
    const programSwitchPos = checkinSrc.indexOf("<ProgramSwitch");
    expect(prepSectionStart).toBeGreaterThan(-1);
    expect(storeFixPos).toBeGreaterThan(-1);
    expect(programSwitchPos).toBeGreaterThan(-1);
    expect(storeFixPos).toBeLessThan(prepSectionStart);
    expect(programSwitchPos).toBeLessThan(prepSectionStart);

    // Neither hasStoreFix nor hasProgramSwitch should be counted in prepItemCount.
    const prepCountBlock = checkinSrc.slice(
      checkinSrc.indexOf("const prepItemCount ="),
      checkinSrc.indexOf("return (", checkinSrc.indexOf("const prepItemCount =")),
    );
    expect(prepCountBlock).not.toContain("hasStoreFix");
    expect(prepCountBlock).not.toContain("hasProgramSwitch");

    // Pre-clock store switch button is no longer gated by !pastDay.
    const preclockIdx = checkinSrc.indexOf('data-testid="checkin-preclock-change-store"');
    const preclockCond = checkinSrc.slice(Math.max(0, preclockIdx - 260), preclockIdx);
    expect(preclockCond).not.toContain("!pastDay");

    const recapHtml = renderToStaticMarkup(
      <RecapForm
        code="LD-TNBJ8K"
        token="tok-123"
        template={{
          id: "t1",
          name: "Retail Sampling Recap",
          productSamples: false,
          sections: [],
          products: [],
        }}
        accent="#16a34a"
        brandName="Meadowlark"
        eventDate="2026-12-11"
        eventName="Whole Foods Lamar"
        eventAddress="525 N Lamar Blvd, Austin, TX"
        programName="Retail Sampling"
        onCancel={vi.fn()}
        onSubmitted={vi.fn(async () => {})}
        onQueued={vi.fn()}
      />,
    );
    expect(recapHtml).toContain('data-testid="recap-form-shift-context"');
    expect(recapHtml).toContain("Whole Foods Lamar");
    expect(recapHtml).toContain("525 N Lamar Blvd, Austin, TX");
    expect(recapHtml).toContain("Retail Sampling");
  });

  it("wires missing_hours filter & badges in SparkWalkups and safely guards AdminPunchControls in WalkupQuickInspectPane", () => {
    const querySrc = readRepo("src/api/queries/WalkupShiftsQuery.ts");
    expect(querySrc).toContain("ambassadorUuid");

    const walkupsSrc = readRepo("src/components/pages/walkups/SparkWalkups.tsx");
    expect(walkupsSrc).toContain('"missing_hours"');
    expect(walkupsSrc).toContain("Missing hours");
    expect(walkupsSrc).toContain("Recap · no punch");
    expect(walkupsSrc).toContain("Open punch");
    expect(walkupsSrc).toContain("onPunchSaved={bump}");
    expect(walkupsSrc).toContain('<div className="flex items-center gap-2 shrink-0">');

    const paneSrc = readRepo("src/components/pages/walkups/WalkupQuickInspectPane.tsx");
    expect(paneSrc).toContain("Boolean(row.eventUuid && row.ambassadorUuid)");
    expect(paneSrc).toContain("<AdminPunchControls");

    // Rendering WalkupQuickInspectPane without ambassadorUuid must NEVER mount AdminPunchControls
    // (would throw outside RelayEnvironmentProvider).
    const noClockRow: WalkupInspectRow = {
      ambassadorEventUuid: "ae-2",
      eventUuid: "ev-2",
      eventName: "Whole Foods Lamar",
      brandName: "Meadowlark",
      ambassadorName: "Taylor Morgan",
      isApproved: true,
      clockInAt: null,
      clockOutAt: null,
      hasRecap: true,
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WalkupQuickInspectPane
          row={noClockRow}
          index={0}
          total={1}
          busy={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
          onConfirmAndNext={vi.fn()}
          onReject={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Recap · no punch");
    expect(html).not.toContain('data-testid="walkup-inspector-punch-controls"');

    const openPunchHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WalkupQuickInspectPane
          row={{
            ...noClockRow,
            hasRecap: false,
            clockInAt: "2026-12-11T15:00:00Z",
            clockOutAt: null,
          }}
          index={0}
          total={1}
          busy={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
          onConfirmAndNext={vi.fn()}
          onReject={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(openPunchHtml).toContain("Open punch");
  });
});
