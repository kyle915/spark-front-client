import type { ReactNode } from "react";
import { CodeShakeBox } from "@/motion/CopyMorphButton";
import { CheckinDoneCheck } from "./CheckinReceiptCard";
import { ShiftReceiptCard } from "./ShiftReceiptCard";
import {
  buildShiftReceiptMetrics,
  computeRecapSamplesCount,
  readShiftReceiptSnapshot,
} from "./checkinReceiptAndSync";
import { fmtDay, fmtTime } from "./checkinHelpers";
import { card, errText, h2, primaryBtn, secondaryBtn } from "./checkinStyles";
import type { Context } from "./checkinTypes";
import {
  FORGOT_PAST_RECAP_CTA,
  writePastRecapIntent,
} from "./leftoverCheckin";
import {
  clearPendingClock,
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
  const outAt = ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null;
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
      <p style={{ color: "#44403c", fontSize: 14, opacity: 1 }}>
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
  hasQueuedWork,
  photosOnly,
  pastDay,
  secondShiftOk,
  pending,
  busy,
  msg,
  switchNotice,
  onClockIn,
  onClearQueuedClock,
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
  hasQueuedWork: boolean;
  photosOnly: boolean;
  pastDay: boolean;
  secondShiftOk: boolean;
  pending: boolean | undefined;
  busy: "" | "in" | "out";
  msg: string | null;
  switchNotice: ReactNode;
  onClockIn: () => void;
  onClearQueuedClock: () => void;
  onOpenRecap: (asNew: boolean) => void;
  onRequestStartAnother: () => boolean;
  onBlockIfUnsent: () => boolean;
  onStartAnother: () => boolean;
}) {
  const outAt = ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null;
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
    pendingRecapFilesCount: ownQueuedRecap ? ownQueuedRecap.files.length : null,
    pendingRecapSamplesCount: pendingSamples,
    isQueuedOffline: hasQueuedWork,
  });
  const receiptDateAndPlace = ctx.event?.date
    ? `${fmtDay(ctx.event.date)}${ctx.event.address ? ` · ${ctx.event.address}` : ""}`
    : undefined;
  const receiptPunchLine = clockInAt
    ? `In ${fmtTime(clockInAt)}${outAt ? ` · Out ${fmtTime(outAt)}` : ""}`
    : undefined;

  return (
    <div style={{ ...card, textAlign: "center" }}>
      <CheckinDoneCheck />
      <h2 style={{ ...h2, marginBottom: 6 }}>You&apos;re all set</h2>
      <p style={{ color: "#44403c", fontSize: 14, opacity: 1 }}>
        {photosOnly
          ? PHOTOS_ONLY_DONE_BODY
          : `Your recap is in${pending ? " and is pending your lead's confirmation" : ""}. Thanks for the great work!`}
      </p>
      <ShiftReceiptCard
        metrics={receiptMetrics}
        dateAndPlace={receiptDateAndPlace}
        punchLine={receiptPunchLine}
      />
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
                {busy === "in" ? "Clocking in…" : "Clock in"}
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
                  borderRadius: 12,
                  border: "1px solid rgba(0,0,0,0.12)",
                  background: "rgba(0,0,0,0.02)",
                }}
              >
                <p style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px" }}>
                  {SECOND_SHIFT_PROMPT}
                </p>
                <p style={{ color: "#44403c", fontSize: 13, opacity: 1, margin: "0 0 12px" }}>
                  {SECOND_SHIFT_HINT}
                </p>
                {!ctx.recapOnly ? (
                  <button
                    onClick={() => {
                      // Drop any stale offline queue before starting shift 2.
                      clearPendingClock(code);
                      onClearQueuedClock();
                      onClockIn();
                    }}
                    disabled={busy !== ""}
                    style={{ ...primaryBtn(accent), width: "100%", marginBottom: 8 }}
                  >
                    {busy === "in" ? "Clocking in…" : "Yes — start second shift"}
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
                    {busy === "in" ? "Clocking in…" : "Clock in"}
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
                minHeight: 56,
                padding: "14px 16px",
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.35,
                background: "#fff",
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
