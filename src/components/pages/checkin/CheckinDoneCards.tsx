import { useState, type ReactNode } from "react";
import { CodeShakeBox } from "@/motion/CopyMorphButton";
import { CheckinDoneCheck } from "./CheckinReceiptCard";
import { ShiftReceiptCard } from "./ShiftReceiptCard";
import {
  buildShiftReceiptMetrics,
  computeRecapSamplesCount,
  readShiftReceiptSnapshot,
} from "./checkinReceiptAndSync";
import { apiOrigin, fetchWithTimeout, fmtDay, fmtTime } from "./checkinHelpers";
import { card, errText, h2, input, primaryBtn, secondaryBtn } from "./checkinStyles";
import type { Context } from "./checkinTypes";
import { reportFieldIssue } from "./fieldIssues";
import {
  FORGOT_PAST_RECAP_CTA,
  writePastRecapIntent,
} from "./leftoverCheckin";
import {
  offlineClockOutBanner,
  type PendingClockIn,
  type PendingClockOut,
} from "./offlineClock";
import type { PendingRecap } from "./offlineRecap";
import { PHOTOS_ONLY_DONE_BODY } from "./photosOnlyCheckin";
import {
  SECOND_SHIFT_HINT,
  SECOND_SHIFT_LABEL,
  SECOND_SHIFT_PROMPT,
} from "./secondShift";
import {
  TIMESHEET_DONE_BODY,
  TIMESHEET_DONE_TITLE,
  workedHours,
} from "./timesheetOnly";

const NOT_SENT = "Not sent. Check your signal and try again.";

export function TimesheetDoneCard({
  ctx,
  clockInAt,
  queuedClock,
  queuedClockOut,
  msg,
  switchNotice,
  onStartAnother,
}: {
  ctx: Context;
  clockInAt: string | null;
  queuedClock: PendingClockIn | null;
  queuedClockOut: PendingClockOut | null;
  msg: string | null;
  switchNotice: ReactNode;
  onStartAnother: () => boolean;
}) {
  const outAt = queuedClockOut?.clockedOutAt ?? ctx.session?.clock.clockOutAt ?? null;
  const hours = workedHours(clockInAt, outAt);
  const tsMetrics = buildShiftReceiptMetrics({
    workedHoursValue: hours,
    clockInAt,
    clockOutAt: outAt,
    timesheetOnly: true,
    snapshot: null,
    isQueuedOffline: Boolean(queuedClock || queuedClockOut),
  });
  const tsDateAndPlace = ctx.event?.date
    ? `${fmtDay(ctx.event.date)}${ctx.event.address ? ` · ${ctx.event.address}` : ""}`
    : undefined;
  const tsPunchLine = clockInAt
    ? `In ${fmtTime(clockInAt)}${outAt ? ` · Out ${fmtTime(outAt)}` : ""}`
    : undefined;

  return (
    <div style={{ ...card, textAlign: "center" }}>
      <CheckinDoneCheck />
      <h2 style={{ ...h2, marginBottom: 6 }}>{TIMESHEET_DONE_TITLE}</h2>
      <p style={{ color: "#434a4e", fontSize: 14, opacity: 1 }}>
        {queuedClockOut
          ? offlineClockOutBanner(queuedClockOut.clockedOutAt)
          : TIMESHEET_DONE_BODY}
      </p>
      <ShiftReceiptCard
        metrics={tsMetrics}
        dateAndPlace={tsDateAndPlace}
        punchLine={tsPunchLine}
      />
      {ctx.mode === "tenant" ? (
        <button
          type="button"
          onClick={() => onStartAnother()}
          style={{ ...secondaryBtn, marginTop: 18, width: "100%" }}
        >
          Start another shift
        </button>
      ) : null}
      {msg ? <p style={{ ...errText, marginTop: 12 }}>{msg}</p> : null}
      {switchNotice}
    </div>
  );
}

export function ShiftCompleteCard({
  code,
  token,
  ctx,
  accent,
  clockInAt,
  queuedClockOut,
  ownQueuedRecap,
  savedWork,
  hasQueuedWork,
  photosOnly,
  pastDay,
  secondShiftOk,
  pending,
  busy,
  msg,
  switchNotice,
  onClockIn,
  onOpenRecap,
  onRequestStartAnother,
  onBlockIfUnsent,
  onStartAnother,
}: {
  code: string;
  token: string;
  ctx: Context;
  accent: string;
  clockInAt: string | null;
  queuedClockOut: PendingClockOut | null;
  ownQueuedRecap: PendingRecap | null;
  /** Cards for what is still on this phone: waiting or refused. */
  savedWork?: ReactNode;
  hasQueuedWork: boolean;
  photosOnly: boolean;
  pastDay: boolean;
  secondShiftOk: boolean;
  pending: boolean | undefined;
  busy: "" | "in" | "out";
  msg: string | null;
  switchNotice: ReactNode;
  onClockIn: () => void;
  onOpenRecap: (asNew: boolean) => void;
  onRequestStartAnother: () => boolean;
  onBlockIfUnsent: () => boolean;
  onStartAnother: () => boolean;
}) {
  const outAt = queuedClockOut?.clockedOutAt ?? ctx.session?.clock.clockOutAt ?? null;
  const hours = workedHours(clockInAt, outAt);
  const receiptSnap = readShiftReceiptSnapshot(code, token);
  const pendingSamples = ownQueuedRecap
    ? computeRecapSamplesCount({
        productSamples: ownQueuedRecap.productSamples,
        totalEngagements: ownQueuedRecap.totalEngagements,
      })
    : null;
  const receiptMetrics = buildShiftReceiptMetrics({
    workedHoursValue: hours,
    clockInAt,
    clockOutAt: outAt,
    recapOnly: Boolean(ctx.recapOnly),
    photosOnly,
    snapshot: receiptSnap,
    pendingRecapFilesCount: ownQueuedRecap
      ? ownQueuedRecap.files.filter((f) => f.blobName).length
      : null,
    pendingRecapSamplesCount: pendingSamples,
    isQueuedOffline: hasQueuedWork,
  });
  const receiptDateAndPlace = ctx.event?.date
    ? `${fmtDay(ctx.event.date)}${ctx.event.address ? ` · ${ctx.event.address}` : ""}`
    : undefined;
  const receiptPunchLine = clockInAt
    ? `In ${fmtTime(clockInAt)}${outAt ? ` · Out ${fmtTime(outAt)}` : ""}`
    : undefined;

  const showReportHours = !ctx.recapOnly && !photosOnly && !clockInAt;
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [hoursNote, setHoursNote] = useState("");
  const [hoursBusy, setHoursBusy] = useState(false);
  const [hoursErr, setHoursErr] = useState<string | null>(null);
  const [hoursSent, setHoursSent] = useState(false);

  const showWrongStoreFlag = !photosOnly && Boolean(ctx.event?.address);
  const [wrongStoreOpen, setWrongStoreOpen] = useState(false);
  const [actualStore, setActualStore] = useState("");
  const [wrongStoreErr, setWrongStoreErr] = useState<string | null>(null);
  const [wrongStoreBusy, setWrongStoreBusy] = useState(false);
  const [wrongStoreSent, setWrongStoreSent] = useState(false);

  const submitReportedHours = async () => {
    setHoursErr(null);
    if (!startTime || !endTime) {
      setHoursErr("Enter both a start time and end time.");
      return;
    }
    setHoursBusy(true);
    const origin = apiOrigin();
    const note = hoursNote.trim();
    let sent = false;
    try {
      const res = await fetchWithTimeout(
        `${origin}/api/public/checkin/${encodeURIComponent(code)}/report-hours`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session: token,
            startTime,
            endTime,
            note,
          }),
        },
        15_000,
      );
      sent = res.ok;
    } catch {
      /* no answer: the note below is the second way to reach the lead */
    }
    if (!sent) {
      sent = await reportFieldIssue({
        origin,
        code,
        kind: "hours_reported",
        detail: `Shift hours ${startTime}-${endTime}${note ? ` · ${note}` : ""}`,
        session: token,
      });
    }
    setHoursBusy(false);
    if (sent) setHoursSent(true);
    else setHoursErr(NOT_SENT);
  };

  const submitWrongStore = async () => {
    setWrongStoreErr(null);
    const typed = actualStore.trim();
    if (!typed) {
      setWrongStoreErr("Enter the actual store or address.");
      return;
    }
    setWrongStoreBusy(true);
    const sent = await reportFieldIssue({
      origin: apiOrigin(),
      code,
      kind: "wrong_store_flagged",
      detail: `Receipt: ${ctx.event?.address ?? ""}; actual: ${typed}`,
      session: token,
    });
    setWrongStoreBusy(false);
    if (!sent) {
      setWrongStoreErr(NOT_SENT);
      return;
    }
    setWrongStoreSent(true);
    setWrongStoreOpen(false);
  };

  return (
    <div style={{ ...card, textAlign: "center" }}>
      <CheckinDoneCheck />
      <h2 style={{ ...h2, marginBottom: 6 }}>You&apos;re all set</h2>
      <p style={{ color: "#434a4e", fontSize: 14, opacity: 1 }}>
        {photosOnly
          ? PHOTOS_ONLY_DONE_BODY
          : `Your recap is in${pending ? " and is pending your lead's confirmation" : ""}. Thanks for the great work!`}
      </p>
      <ShiftReceiptCard
        metrics={receiptMetrics}
        dateAndPlace={receiptDateAndPlace}
        punchLine={receiptPunchLine}
      />
      {savedWork ? <div style={{ textAlign: "left" }}>{savedWork}</div> : null}
      {showReportHours ? (
        <div
          data-testid="checkin-report-hours-card"
          style={{
            marginTop: 14,
            padding: 14,
            borderRadius: "var(--spark-radius-control)",
            background: "#fffbeb",
            border: "1px solid rgba(180, 83, 9, 0.35)",
            textAlign: "left",
          }}
        >
          {hoursSent ? (
            <div role="status" style={{ color: "#14532d" }}>
              <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                Hours sent to your lead
              </div>
              <div style={{ fontSize: 13, color: "#166534", marginTop: 3 }}>
                Reported {startTime} – {endTime}. Your lead will log them for payroll.
              </div>
            </div>
          ) : (
            <>
              <p
                style={{
                  margin: "0 0 10px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  lineHeight: 1.45,
                  color: "#78350f",
                }}
              >
                No check-in was recorded for this shift. Send your shift hours so your lead can log them:
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 10,
                }}
              >
                <div>
                  <label
                    htmlFor="checkin-report-start-time"
                    style={{
                      display: "block",
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "#78350f",
                    }}
                  >
                    Start time
                  </label>
                  <input
                    id="checkin-report-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    style={{
                      ...input,
                      marginTop: 4,
                      minHeight: 46,
                      padding: "10px 10px",
                      background: "#ffffff",
                      borderColor: "rgba(180, 83, 9, 0.3)",
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="checkin-report-end-time"
                    style={{
                      display: "block",
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "#78350f",
                    }}
                  >
                    End time
                  </label>
                  <input
                    id="checkin-report-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    style={{
                      ...input,
                      marginTop: 4,
                      minHeight: 46,
                      padding: "10px 10px",
                      background: "#ffffff",
                      borderColor: "rgba(180, 83, 9, 0.3)",
                    }}
                  />
                </div>
              </div>
              <div style={{ marginTop: 10 }}>
                <label
                  htmlFor="checkin-report-hours-note"
                  style={{
                    display: "block",
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#78350f",
                  }}
                >
                  Note (optional)
                </label>
                <input
                  id="checkin-report-hours-note"
                  type="text"
                  value={hoursNote}
                  onChange={(e) => setHoursNote(e.target.value)}
                  placeholder="e.g. No signal at start of shift"
                  style={{
                    ...input,
                    marginTop: 4,
                    minHeight: 44,
                    padding: "10px 12px",
                    borderColor: "rgba(180, 83, 9, 0.3)",
                  }}
                />
              </div>
              {hoursErr ? (
                <p role="alert" style={{ ...errText, marginTop: 8 }}>
                  {hoursErr}
                </p>
              ) : null}
              <button
                type="button"
                disabled={hoursBusy}
                onClick={() => void submitReportedHours()}
                style={{
                  marginTop: 10,
                  width: "100%",
                  minHeight: 46,
                  padding: "11px 14px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "none",
                  background: "#92400e",
                  color: "#ffffff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: hoursBusy ? "wait" : "pointer",
                  opacity: hoursBusy ? 0.7 : 1,
                }}
              >
                {hoursBusy ? "Sending hours…" : "Send hours to lead"}
              </button>
            </>
          )}
        </div>
      ) : null}
      {showWrongStoreFlag ? (
        <div style={{ marginTop: 10, textAlign: "left" }}>
          {wrongStoreSent ? (
            <p
              role="status"
              style={{
                margin: 0,
                textAlign: "center",
                fontSize: 13,
                fontWeight: 600,
                color: "#166534",
              }}
            >
              Flagged for your lead
            </p>
          ) : (
            <>
              <div style={{ textAlign: "center" }}>
                <button
                  type="button"
                  data-testid="checkin-flag-wrong-store"
                  aria-expanded={wrongStoreOpen}
                  onClick={() => {
                    setWrongStoreOpen((prev) => !prev);
                    setWrongStoreErr(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    padding: "6px 4px",
                    minHeight: 44,
                    fontSize: 13,
                    fontWeight: 600,
                    color: "#5b6469",
                    textDecoration: "underline",
                    textUnderlineOffset: 3,
                    cursor: "pointer",
                  }}
                >
                  Wrong store on receipt? Flag for lead
                </button>
              </div>
              {wrongStoreOpen ? (
                <div
                  style={{
                    marginTop: 6,
                    padding: 12,
                    borderRadius: "var(--spark-radius-control)",
                    background: "#f8f9f9",
                    border: "1px solid #e1e5e6",
                  }}
                >
                  <label
                    htmlFor="checkin-actual-store"
                    style={{
                      display: "block",
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "#171a1c",
                    }}
                  >
                    Actual store or address
                  </label>
                  <input
                    id="checkin-actual-store"
                    type="text"
                    value={actualStore}
                    onChange={(e) => setActualStore(e.target.value)}
                    placeholder="e.g. Whole Foods Lamar, 525 N Lamar Blvd"
                    style={{
                      ...input,
                      marginTop: 4,
                      minHeight: 44,
                      padding: "10px 12px",
                    }}
                  />
                  {wrongStoreErr ? (
                    <p role="alert" style={{ ...errText, marginTop: 6 }}>
                      {wrongStoreErr}
                    </p>
                  ) : null}
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      disabled={wrongStoreBusy}
                      onClick={() => void submitWrongStore()}
                      style={{
                        ...primaryBtn(accent),
                        minHeight: 44,
                        padding: "10px 14px",
                        fontSize: 14,
                      }}
                    >
                      {wrongStoreBusy ? "Sending…" : "Flag for lead"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWrongStoreOpen(false);
                        setWrongStoreErr(null);
                      }}
                      style={{
                        ...secondaryBtn,
                        flex: "none",
                        minHeight: 44,
                        padding: "10px 14px",
                        fontSize: 14,
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {/* Standing clock links share one event per place/day. Gloria (Feel
          Free Tampa) was stuck here after a 12-minute morning punch + recap:
          "You're all set" hid Clock in, so the riverwalk shift could not
          start or end. Clock in again on the same event. Recap-only stays
          recap-only. Per-event codes stay done. */}
      {ctx.mode === "tenant" ? (
        photosOnly ? (
          <>
            {!pastDay ? (
              <button
                onClick={onClockIn}
                disabled={busy !== ""}
                style={{ ...primaryBtn(accent), marginTop: 18, width: "100%" }}
              >
                {busy === "in" ? "Checking in…" : "Check in"}
              </button>
            ) : null}
            <button
              onClick={() => onOpenRecap(false)}
              style={{ ...secondaryBtn, marginTop: pastDay ? 18 : 10, width: "100%" }}
            >
              Add more photos
            </button>
            <button
              onClick={() => onRequestStartAnother()}
              style={{ ...secondaryBtn, marginTop: 10, width: "100%" }}
            >
              Start another shift
            </button>
            {msg ? (
              <CodeShakeBox trigger={msg}>
                <p style={{ ...errText, marginTop: 12 }}>{msg}</p>
              </CodeShakeBox>
            ) : null}
            {switchNotice}
          </>
        ) : (
          <>
            {secondShiftOk ? (
              <div
                style={{
                  marginTop: 18,
                  textAlign: "left",
                  padding: "14px 14px 4px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "1px solid rgba(0,0,0,0.12)",
                  background: "rgba(0,0,0,0.02)",
                }}
              >
                <p style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px" }}>
                  {SECOND_SHIFT_PROMPT}
                </p>
                <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "0 0 12px" }}>
                  {SECOND_SHIFT_HINT}
                </p>
                {!ctx.recapOnly ? (
                  <button
                    onClick={onClockIn}
                    disabled={busy !== ""}
                    style={{ ...primaryBtn(accent), width: "100%", marginBottom: 8 }}
                  >
                    {busy === "in" ? "Checking in…" : "Yes — start second shift"}
                  </button>
                ) : null}
                <button
                  onClick={() => onOpenRecap(true)}
                  style={{
                    ...(ctx.recapOnly ? primaryBtn(accent) : secondaryBtn),
                    width: "100%",
                    marginBottom: 8,
                  }}
                >
                  {ctx.recapOnly
                    ? `Yes — file ${SECOND_SHIFT_LABEL.toLowerCase()} recap`
                    : `File ${SECOND_SHIFT_LABEL.toLowerCase()} recap`}
                </button>
              </div>
            ) : (
              <>
                {!ctx.recapOnly && !pastDay ? (
                  <button
                    onClick={onClockIn}
                    disabled={busy !== ""}
                    style={{ ...primaryBtn(accent), marginTop: 18, width: "100%" }}
                  >
                    {busy === "in" ? "Checking in…" : "Check in"}
                  </button>
                ) : null}
                <button
                  onClick={() => onOpenRecap(true)}
                  style={{
                    ...(ctx.recapOnly || pastDay ? primaryBtn(accent) : secondaryBtn),
                    marginTop: ctx.recapOnly || pastDay ? 18 : 10,
                    width: "100%",
                  }}
                >
                  {ctx.recapOnly ? "File another recap" : "File another recap (same store)"}
                </button>
                {!ctx.recapOnly && !pastDay ? (
                  <p
                    style={{
                      fontSize: 12,
                      lineHeight: 1.4,
                      color: "#5b6469",
                      margin: "6px 2px 0",
                      textAlign: "left",
                    }}
                  >
                    Creates a separate recap labeled {SECOND_SHIFT_LABEL} so it won&apos;t overwrite your first.
                  </p>
                ) : null}
              </>
            )}
            <button
              onClick={() => onRequestStartAnother()}
              style={{ ...secondaryBtn, marginTop: 10, width: "100%" }}
            >
              {ctx.recapOnly
                ? "File for another store / date"
                : secondShiftOk
                  ? "Different market? Start over"
                  : "Check in at a different store"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (onBlockIfUnsent()) return;
                writePastRecapIntent(code);
                onStartAnother();
              }}
              style={{
                ...secondaryBtn,
                marginTop: 10,
                width: "100%",
                minHeight: 48,
                padding: "12px 16px",
                fontSize: 14,
                fontWeight: 600,
                lineHeight: 1.35,
                background: "#f8f9f9",
                border: "1px solid rgba(23, 26, 28, 0.14)",
                color: "#434a4e",
                whiteSpace: "normal",
              }}
            >
              {FORGOT_PAST_RECAP_CTA}
            </button>
            {msg ? (
              <CodeShakeBox trigger={msg}>
                <p style={{ ...errText, marginTop: 12 }}>{msg}</p>
              </CodeShakeBox>
            ) : null}
            {switchNotice}
          </>
        )
      ) : null}
    </div>
  );
}
