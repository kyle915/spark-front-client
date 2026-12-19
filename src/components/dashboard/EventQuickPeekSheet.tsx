import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { routeContextLabel } from "@/components/ai/routeAskSparkPrompts";
import {
  CalendarPlus,
  Check,
  MessageSquare,
  UserPlus,
} from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import QuickPeekQueueStepper from "@/shared/QuickPeekQueueStepper";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { checkinUrl } from "@/utils/publicHosts";
import {
  fetchEventIcsUrl,
  triggerCalendarIcsDownload,
} from "@/components/pages/calendar/calendarFeedClient";
import {
  fetchEventPeekDetail,
  getCachedEventPeekDetail,
  type EventPeekDetail,
} from "./eventPeekClient";
import { punchTime, shiftTime, type BoardShift } from "./todayAttention";

export type { EventPeekDetail };

export const EventQuickPeekSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shift: BoardShift | null;
  eventUuid: string | null;
  onNudgeBa?: (ambassadorUuid: string, name?: string) => void;
  onAssignBa?: (detail: EventPeekDetail) => void;
  index?: number;
  total?: number;
  onStep?: (delta: -1 | 1) => void;
}> = ({
  open,
  onOpenChange,
  shift,
  eventUuid,
  onNudgeBa,
  onAssignBa,
  index,
  total,
  onStep,
}) => {
  const location = useLocation();
  const tenantMeta = useAuthStore((s) => s.tenantMeta);
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isClient } = useSparkRole();
  const [detail, setDetail] = useState<EventPeekDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingIcs, setDownloadingIcs] = useState(false);

  const handleDownloadIcs = async () => {
    if (!detail?.id || downloadingIcs) return;
    setDownloadingIcs(true);
    try {
      const url = await fetchEventIcsUrl(detail.id);
      const slug = (detail.retailerName || detail.name || "shift")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48);
      triggerCalendarIcsDownload(url, `${slug || "spark-event"}.ics`);
    } catch (e) {
      showAlert(
        e instanceof Error ? e.message : "Couldn't download calendar invite.",
        "error",
      );
    } finally {
      setDownloadingIcs(false);
    }
  };

  const activeUuid = shift?.eventUuid ?? eventUuid ?? "";

  useEffect(() => {
    if (!open || !activeUuid) return;
    let cancelled = false;
    const cached = getCachedEventPeekDetail(activeUuid);
    if (cached) {
      setDetail(cached);
      setLoading(false);
      return;
    }
    setDetail(null);
    setLoading(true);
    fetchEventPeekDetail(activeUuid)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeUuid]);

  // j / k keyboard stepping across calendar or attention queue shifts.
  useEffect(() => {
    if (!open || !onStep || !total || total <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "j" || e.key === "ArrowRight") {
        e.preventDefault();
        onStep(1);
      } else if (e.key === "k" || e.key === "ArrowLeft") {
        e.preventDefault();
        onStep(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onStep, total]);

  const assigned = useMemo(() => {
    if (isClient) return [];
    if (shift?.assigned && shift.assigned.length > 0) return shift.assigned;
    if (detail?.ambassadors && detail.ambassadors.length > 0) {
      return detail.ambassadors.map((a) => ({
        ambassadorUuid: a.uuid,
        name: a.name,
        status: a.isApproved ? "approved" : "invited",
        clockInAt: null,
        clockOutAt: null,
        pendingApproval: !a.isApproved,
        registeredAt: null,
      }));
    }
    return [];
  }, [isClient, shift?.assigned, detail?.ambassadors]);

  if (!activeUuid) return null;

  const title =
    shift?.store ||
    detail?.retailerName ||
    shift?.eventName ||
    detail?.name ||
    "Shift preview";
  const hours = [
    shiftTime(shift?.startTime ?? detail?.startTime),
    shiftTime(shift?.endTime ?? detail?.endTime),
  ]
    .filter(Boolean)
    .join(" – ");
  const standingCheckin =
    !isClient && tenantMeta?.checkinCode
      ? checkinUrl(tenantMeta.checkinCode)
      : null;

  const canStep = Boolean(onStep && total && total > 1 && index != null);
  const canAssign = Boolean(!isClient && detail && onAssignBa);

  const stickyFooter = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canAssign && detail && onAssignBa ? (
          <button
            type="button"
            onClick={() => onAssignBa(detail)}
            className="spark-btn-primary !py-2 !px-3.5 !text-xs"
          >
            <UserPlus size={13.5} strokeWidth={2} aria-hidden="true" />
            Assign BA
          </button>
        ) : null}
        {standingCheckin ? (
          <CopyMorphButton
            text={standingCheckin}
            label="Copy check-in link"
            copiedLabel="Copied"
            className="spark-btn-ghost !py-2 !px-3 !text-xs"
          />
        ) : null}
        {detail?.id ? (
          <button
            type="button"
            onClick={() => void handleDownloadIcs()}
            disabled={downloadingIcs}
            className="spark-btn-ghost !py-2 !px-3 !text-xs disabled:opacity-65"
          >
            <CalendarPlus size={13.5} strokeWidth={1.9} aria-hidden="true" />
            {downloadingIcs ? "Preparing .ics…" : "Add to Calendar (.ics)"}
          </button>
        ) : null}
      </div>
      <Link
        to={`/event/view/${activeUuid}`}
        state={{
          from: `${location.pathname}${location.search}`,
          fromLabel: routeContextLabel(location.pathname),
        }}
        onClick={() => onOpenChange(false)}
        className={
          canAssign
            ? "spark-btn-ghost !py-2 !px-3 !text-xs no-underline ml-auto"
            : "spark-btn-primary !py-2 !px-3.5 !text-xs no-underline ml-auto"
        }
      >
        Open full event ↗
      </Link>
    </div>
  );

  return (
    <SparkSheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      eyebrow={
        isClient
          ? "Activation quick peek"
          : shift?.brandName
            ? `Ops quick peek · ${shift.brandName}`
            : "Ops quick peek"
      }
      title={title}
      headerActions={
        canStep ? (
          <QuickPeekQueueStepper
            index={index ?? 0}
            total={total ?? 0}
            onPrev={() => onStep?.(-1)}
            onNext={() => onStep?.(1)}
            prevAriaLabel="Previous shift (k)"
            nextAriaLabel="Next shift (j)"
          />
        ) : undefined
      }
      footer={stickyFooter}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          {!isClient ? (
            assigned.length === 0 ? (
              <span className="chip chip-orange">Unstaffed</span>
            ) : assigned.some(
                (a) => a.status === "no_show" || a.status === "missed",
              ) ? (
              <span className="chip chip-orange">No-show flagged</span>
            ) : assigned.some((a) => a.clockInAt && !a.clockOutAt) ? (
              <span className="chip chip-lime inline-flex items-center gap-1.5">
                <span className="spark-live-clock-dot" aria-hidden />
                On the clock
              </span>
            ) : (
              <span className="chip chip-muted">{assigned.length} booked</span>
            )
          ) : null}
          {detail && detail.recapsFiledCount > 0 ? (
            <span className="chip chip-lime inline-flex items-center gap-1">
              <Check size={12} strokeWidth={2.2} aria-hidden="true" />
              Recap filed
            </span>
          ) : null}
          {hours ? (
            <span className="chip chip-muted tab-num">{hours}</span>
          ) : null}
        </div>

        <dl
          className="text-sm m-0"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {detail?.address ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Address
              </dt>
              <dd
                className="min-w-0 m-0 font-medium break-words"
                style={{ color: "var(--spark-text)" }}
              >
                {detail.address}
              </dd>
            </div>
          ) : null}

          {detail?.onsitePoc || detail?.storeManagerName ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Store contact
              </dt>
              <dd
                className="min-w-0 m-0 font-medium"
                style={{ color: "var(--spark-text)" }}
              >
                {[
                  detail.onsitePoc || detail.storeManagerName,
                  detail.storeManagerPhone,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            </div>
          ) : null}

          {detail?.requestUuid ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Request
              </dt>
              <dd className="min-w-0 m-0">
                <Link
                  to={`/request/view/${detail.requestUuid}`}
                  onClick={() => onOpenChange(false)}
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--spark-text)" }}
                >
                  Open request ↗
                </Link>
              </dd>
            </div>
          ) : null}

          {detail?.approvedRecapHref ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Recap
              </dt>
              <dd className="min-w-0 m-0">
                <Link
                  to={detail.approvedRecapHref}
                  onClick={() => onOpenChange(false)}
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
                >
                  Open approved recap ↗
                </Link>
              </dd>
            </div>
          ) : null}

          {!isClient ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5 tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Ambassadors ({assigned.length})
              </dt>
              <dd className="min-w-0 m-0">
                {assigned.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span style={{ color: "var(--spark-text-meta)" }}>
                      Nobody is booked on this shift yet.
                    </span>
                    {detail && onAssignBa ? (
                      <button
                        type="button"
                        onClick={() => onAssignBa(detail)}
                        className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                      >
                        <UserPlus size={12} strokeWidth={1.9} aria-hidden="true" />
                        Assign BA
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <ul
                    className="m-0 p-0 list-none divide-y"
                    style={{
                      borderColor: "var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    {assigned.map((a) => {
                      const inTime = punchTime(a.clockInAt);
                      const outTime = punchTime(a.clockOutAt);
                      const stateLabel =
                        a.clockInAt && !a.clockOutAt
                          ? `Checked in ${inTime}`
                          : a.clockOutAt
                            ? `${inTime}–${outTime}`
                            : a.status === "no_show" || a.status === "missed"
                              ? "No-show"
                              : a.status === "invited"
                                ? "Invited · awaiting confirm"
                                : "Booked";
                      const flagged =
                        a.status === "no_show" ||
                        a.status === "missed" ||
                        (!a.clockInAt && Boolean(a.registeredAt));
                      return (
                        <li
                          key={a.ambassadorUuid}
                          className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p
                              className="text-sm font-semibold truncate m-0"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {a.name || "Unnamed ambassador"}
                            </p>
                            <p
                              className="text-xs tab-num m-0"
                              style={{
                                color: flagged
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              {stateLabel}
                            </p>
                          </div>
                          {onNudgeBa ? (
                            <button
                              type="button"
                              onClick={() =>
                                onNudgeBa(
                                  a.ambassadorUuid,
                                  a.name || "Ambassador",
                                )
                              }
                              className="spark-btn-ghost !py-1 !px-2.5 !text-xs shrink-0"
                            >
                              <MessageSquare size={12} strokeWidth={1.9} aria-hidden="true" />
                              Nudge BA
                            </button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </dd>
            </div>
          ) : null}

          {detail?.notes ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Shift notes
              </dt>
              <dd
                className="min-w-0 m-0 text-xs leading-relaxed whitespace-pre-wrap"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {detail.notes}
              </dd>
            </div>
          ) : null}
        </dl>

        {loading && !detail ? (
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            Loading venue details…
          </p>
        ) : null}
      </div>
    </SparkSheet>
  );
};

export default EventQuickPeekSheet;
