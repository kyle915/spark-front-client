import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Eye, MessageSquare, UserPlus } from "lucide-react";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import ErrorBoundary from "@/components/ErrorBoundary";
import { SheetShiftsQuery } from "@/api/queries/SheetShiftsQuery";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import type { SheetShiftsQuery as SheetShiftsQueryType } from "@api/queries/__generated__/SheetShiftsQuery.graphql";
import { fetchEventPeekDetail, invalidateEventPeekCache, type EventPeekDetail } from "./eventPeekClient";
import { sheetRows, sheetsSummary } from "./sheetStaffing";

const BAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);
const InviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const EventQuickPeekSheet = lazy(() => import("./EventQuickPeekSheet"));
import {
  startsTodayRows,
  type BoardShift,
  type StartsTodayRow,
} from "./todayAttention";

/**
 * Two of the staff dashboard's Today panels: what starts today, and whether
 * the staffing sheets agree with Spark. Clients never mount either one.
 */

const SHOWN = 5;

const toShifts = (
  data: LiveShiftBoardQueryType["response"] | null | undefined,
): BoardShift[] =>
  (data?.liveShiftBoard ?? [])
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .map((row) => ({
      eventUuid: String(row.eventUuid),
      eventName: row.eventName ?? "",
      brandName: row.brandName ?? "",
      store: row.store ?? "",
      // Venue wall-clock when the server sends it; the instant otherwise.
      startTime: row.startLocal ?? row.startTime ?? "",
      endTime: row.endLocal ?? row.endTime ?? "",
      startInstant: row.startTime ?? null,
      lastClockInTapAt: row.lastClockInTapAt ?? null,
      assigned: (row.assigned ?? [])
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((a) => ({
          ambassadorUuid: String(a.ambassadorUuid),
          name: a.name ?? "",
          status: (a.status ?? "").toLowerCase(),
          clockInAt: a.clockInAt ?? null,
          clockOutAt: a.clockOutAt ?? null,
          pendingApproval: Boolean(a.pendingApproval),
          registeredAt: a.registeredAt ?? null,
        })),
    }));

const quickActionBtnStyle: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
};

const quickActionLimeStyle: React.CSSProperties = {
  border: "1px solid var(--spark-lime)",
  background: "rgba(var(--spark-accent-rgb), 0.14)",
  color: "var(--spark-text)",
};

const StartsToday: React.FC<{
  rows: StartsTodayRow[];
  /** Sits at the foot of the card, below the list. */
  footer?: React.ReactNode;
  failed?: boolean;
  onNudgeBa?: (ambassadorUuid: string, name?: string) => void;
  onAssignEvent?: (eventUuid: string) => void;
  onPeekEvent?: (eventUuid: string) => void;
}> = ({ rows, footer, failed = false, onNudgeBa, onAssignEvent, onPeekEvent }) => {
  const navigate = useNavigate();
  useFoldNumber(
    rows.length > 0 ? `${rows.length} ${rows.length === 1 ? "shift" : "shifts"} today` : null,
  );
  return (
    <section
      className={`spark-card spark-panel flex flex-col${rows.length === 0 ? " is-quiet" : ""}`}
      aria-label="Starts today"
      data-rail-card=""
    >
      <div className="spark-panel-head">
        <h2 className="spark-section-title" data-fold-title>
          Starts today
          {rows.length > 0 ? (
            <span className="spark-panel-count">{rows.length}</span>
          ) : null}
        </h2>
        <Link to="/today" className="dash-btn-text spark-panel-link">
          Open Today
        </Link>
      </div>
      {failed ? (
        <p className="spark-panel-empty">Today's shifts did not load.</p>
      ) : rows.length === 0 ? (
        <p className="spark-panel-empty !border-t-0 !pt-0">
          Nothing starts today.{" "}
          <Link to="/upcoming">See upcoming events</Link>
        </p>
      ) : (
        <>
          {rows.slice(0, SHOWN).map((r) => {
            const eventUuid = r.eventUuid ?? r.key;
            const canAssign = Boolean(r.unbooked && onAssignEvent);
            const canNudge = Boolean(
              !r.unbooked && r.primaryAmbassadorUuid && onNudgeBa,
            );
            const canPeek = Boolean(eventUuid && onPeekEvent);
            return (
              <div
                key={r.key}
                role="link"
                tabIndex={0}
                onClick={() => navigate(r.to)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(r.to);
                  }
                }}
                className="spark-panel-row group cursor-pointer"
              >
                <span className="spark-panel-row-main">
                  <span className="spark-panel-row-title">{r.title}</span>
                  <span
                    className={`spark-panel-row-sub${r.flagged ? " is-flagged" : ""}`}
                  >
                    {r.detail}
                  </span>
                </span>
                <span className="inline-flex items-center justify-end gap-1.5">
                  {(canAssign || canNudge || canPeek) && (
                    <span
                      className="hidden sm:group-hover:inline-flex sm:group-focus-within:inline-flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canAssign ? (
                        <button
                          type="button"
                          onClick={() => onAssignEvent?.(eventUuid)}
                          title="Assign an ambassador right from the dashboard"
                          className="px-2 py-0.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          style={quickActionLimeStyle}
                        >
                          <UserPlus size={11} strokeWidth={2} />
                          Assign BA
                        </button>
                      ) : null}
                      {canNudge && r.primaryAmbassadorUuid ? (
                        <button
                          type="button"
                          onClick={() =>
                            onNudgeBa?.(
                              r.primaryAmbassadorUuid!,
                              r.primaryAmbassadorName ?? undefined,
                            )
                          }
                          title="See this ambassador's phone and email"
                          className="px-2 py-0.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          style={quickActionBtnStyle}
                        >
                          <MessageSquare size={11} strokeWidth={1.9} />
                          Contact
                        </button>
                      ) : null}
                      {canPeek ? (
                        <button
                          type="button"
                          onClick={() => onPeekEvent?.(eventUuid)}
                          title="Peek shift details without leaving the dashboard"
                          className="px-2 py-0.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          style={quickActionBtnStyle}
                        >
                          <Eye size={11} strokeWidth={1.9} />
                          Peek
                        </button>
                      ) : null}
                    </span>
                  )}
                  <span className="spark-panel-row-aside">
                    {r.time || "No time set"}
                  </span>
                </span>
              </div>
            );
          })}
          {rows.length > SHOWN ? (
            <Link to="/today" className="spark-panel-row spark-panel-more">
              {rows.length - SHOWN} more {rows.length - SHOWN === 1 ? "event" : "events"}
            </Link>
          ) : null}
        </>
      )}
      {footer ? <div className="mt-auto">{footer}</div> : null}
    </section>
  );
};

type RefreshablePanelProps = {
  tenantId: string | null;
  /** Raise to fetch again without losing what is open or expanded. */
  refreshKey?: number;
};

/**
 * One line on who the Google staffing sheets have on today's shifts, and how
 * many rows Spark's bookings do not match. It opens to the rows, each linked to
 * its sheet row. Spark only reads the sheets, and with nobody on them today
 * there is nothing to say.
 */
const OnTheSheetsBody: React.FC<RefreshablePanelProps & { attempt: number }> = ({
  tenantId,
  refreshKey = 0,
  attempt,
}) => {
  const [expanded, setExpanded] = useState(false);
  const data = useLazyLoadQuery<SheetShiftsQueryType>(
    SheetShiftsQuery,
    { tenantId },
    {
      fetchPolicy: attempt > 0 ? "network-only" : "store-and-network",
      fetchKey: `${refreshKey}:${attempt}`,
    },
  );
  const rows = useMemo(
    () => sheetRows(data?.sheetShifts ?? [], { showBrand: !tenantId }),
    [data, tenantId],
  );
  if (rows.length === 0) return null;
  return (
    <section
      aria-label="On the sheets today"
      data-testid="sheets-today"
      className="spark-card spark-panel"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-left text-sm cursor-pointer bg-transparent border-0 hover:bg-[rgba(var(--spark-ink-rgb),0.04)]"
      >
        <span className="text-spark-secondary">
          <span className="font-semibold text-spark-text">On the sheets today</span>
          {" · "}
          {sheetsSummary(rows)}
        </span>
        <span className="text-xs font-medium text-spark-secondary">
          {expanded ? "Hide" : "Show"}
        </span>
      </button>
      {expanded
        ? rows.map((r) => (
            <a
              key={r.key}
              href={r.href}
              target="_blank"
              rel="noopener noreferrer"
              className="spark-panel-row spark-panel-row--reason"
              title="Open this row in the sheet"
            >
              <span className="spark-panel-row-main">
                <span className="spark-panel-row-title">{r.title}</span>
                <span className="spark-panel-row-sub">{r.detail}</span>
              </span>
              <span
                className={`spark-panel-row-aside${r.flagged ? " is-flagged" : ""}`}
              >
                {r.verdict}
              </span>
            </a>
          ))
        : null}
    </section>
  );
};

type StartsTodayPanelProps = RefreshablePanelProps & { footer?: React.ReactNode };

const StartsTodayPanelBody: React.FC<StartsTodayPanelProps> = ({
  tenantId,
  refreshKey = 0,
  footer,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [invitedKey, setInvitedKey] = useState(0);
  const [nudgeTarget, setNudgeTarget] = useState<{
    uuid: string;
    name?: string;
  } | null>(null);
  const [peekEventUuid, setPeekEventUuid] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<EventPeekDetail | null>(
    null,
  );

  const todayData = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId },
    // Never "network-only": the panel is also read again by the clock, and
    // waiting for the answer would hide an open Assign window along with it.
    { fetchPolicy: "store-and-network", fetchKey: `${refreshKey}:${invitedKey}` },
  );
  const today = useMemo(() => toShifts(todayData), [todayData]);
  const starts = useMemo(
    () => startsTodayRows(today, { showBrand: !tenantId }),
    [today, tenantId],
  );

  const openAssignByEventUuid = useCallback(
    async (eventUuid: string) => {
      try {
        const detail = await fetchEventPeekDetail(eventUuid);
        if (!detail) {
          showAlert("Couldn't load shift details for assignment.", "error");
          return;
        }
        setAssignTarget(detail);
      } catch {
        showAlert("Couldn't load shift details for assignment.", "error");
      }
    },
    [showAlert],
  );

  const peekShift = useMemo(
    () =>
      peekEventUuid
        ? (today.find((s) => s.eventUuid === peekEventUuid) ?? null)
        : null,
    [today, peekEventUuid],
  );

  return (
    <>
      <StartsToday
        rows={starts}
        footer={footer}
        onNudgeBa={(uuid, name) => setNudgeTarget({ uuid, name })}
        onAssignEvent={(uuid) => void openAssignByEventUuid(uuid)}
        onPeekEvent={(uuid) => setPeekEventUuid(uuid)}
      />

      {peekEventUuid !== null ? (
        <Suspense fallback={null}>
          <EventQuickPeekSheet
            open={peekEventUuid !== null}
            onOpenChange={(next) => {
              if (!next) setPeekEventUuid(null);
            }}
            shift={peekShift}
            eventUuid={peekEventUuid}
            onNudgeBa={(uuid, name) => setNudgeTarget({ uuid, name })}
            onAssignBa={(detail) => {
              setPeekEventUuid(null);
              setAssignTarget(detail);
            }}
          />
        </Suspense>
      ) : null}

      {assignTarget ? (
        <Suspense fallback={null}>
          <InviteBAModal
            eventId={assignTarget.id}
            eventDate={assignTarget.date}
            eventAddress={assignTarget.address}
            onClose={() => setAssignTarget(null)}
            onInvited={() => {
              invalidateEventPeekCache(assignTarget.uuid);
              setInvitedKey((k) => k + 1);
            }}
          />
        </Suspense>
      ) : null}

      {nudgeTarget ? (
        <Suspense fallback={null}>
          <BAProfileModal
            ambassadorUuid={nudgeTarget.uuid}
            fallbackName={nudgeTarget.name}
            autoOpenDm
            onClose={() => setNudgeTarget(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export const StartsTodayPanel: React.FC<StartsTodayPanelProps> = (props) => {
  const user = useAuthStore((s) => s.user);
  if (!user) return null;
  return (
    <ErrorBoundary
      resetKey={String(props.refreshKey ?? 0)}
      fallback={<StartsToday rows={[]} failed footer={props.footer} />}
    >
      <StartsTodayPanelBody {...props} />
    </ErrorBoundary>
  );
};

export const OnTheSheets: React.FC<RefreshablePanelProps> = (props) => {
  const user = useAuthStore((s) => s.user);
  if (!user) return null;
  return (
    <RetryOnFailure
      what="Shifts on the sheets"
      resetKey={`${props.tenantId ?? ""}|${props.refreshKey ?? 0}`}
      className="spark-card px-5 py-4"
    >
      {(attempt, waiting) => (
        <Suspense fallback={waiting}>
          <OnTheSheetsBody {...props} attempt={attempt} />
        </Suspense>
      )}
    </RetryOnFailure>
  );
};
