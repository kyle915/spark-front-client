import { useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { Calendar, CalendarPlus, Eye, MoreHorizontal, Store } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  formatUpcomingDayHeading as fmtDay,
  formatUpcomingTimeRange as fmtTimeRange,
  groupUpcomingRowsByDay,
  isQuietUpcomingStatus,
  isUpcomingRowReschedulable,
} from "./upcomingHelpers";
import {
  resolveUpcomingStaffingReadiness,
  staffingReadinessLabel,
} from "./upcomingBriefHelpers";

/**
 * The Upcoming schedule: one list per day, a row per event. Time first in a
 * fixed column, then the store, then where it is. Approved is the normal
 * state, so only rows that are not (pending, cancelled, …) carry a status.
 */

export type UpcomingRow = {
  uuid: string;
  name: string;
  /** The venue's day, YYYY-MM-DD. */
  date: string;
  /** Venue wall-clock start, for ordering within a day. */
  sortAt: string;
  /** Venue wall-clock start / end as the API sends them. */
  startRaw: string | null;
  endRaw: string | null;
  /** Retailer and/or address, already de-duplicated against the name. */
  location: string;
  /** Status name as the API sends it. */
  status: string;
  statusSlug: string;
  source: "event" | "request";
  /** False when the event/request has no street address yet. */
  hasAddress?: boolean;
  /** Venue timezone display label for inline rescheduling. */
  timezoneLabel?: string | null;
  /** Raw street address for StoreSheet drill-down. */
  address?: string | null;
  /** Global Relay Request ID for StoreSheet drill-down (zero extra query). */
  globalRequestId?: string | null;
  /** Linked Request UUID for RequestQuickPeekSheet enrichment (zero extra query). */
  requestUuid?: string | null;
  /** Linked Event global ID for RequestQuickPeekSheet roster enrichment. */
  eventId?: string | null;
  /** Linked Event UUID for quick-peek actions. */
  eventUuid?: string | null;
  /** Filed recap count & target event UUID from already-fetched RequestsQuery. */
  recapsFiledCount?: number;
  recapEventUuid?: string | null;
  /** Staffing & scheduling metadata enriched from already-fetched RequestsQuery. */
  assignedBaCount?: number;
  confirmedBaCount?: number;
  openShiftsCount?: number;
  schedulingStatus?: string | null;
  requestType?: string | null;
  market?: string | null;
  stateCode?: string | null;
  productNames?: string[];
};

function StatusPill({ row }: { row: UpcomingRow }) {
  const slug = row.statusSlug;
  const showStatus = !isQuietUpcomingStatus(slug);
  const pending = slug === "pending" || slug === "queue";
  const missingAddress = row.hasAddress === false;
  const readiness = resolveUpcomingStaffingReadiness(row);
  const showReadiness =
    readiness === "confirmed" ||
    readiness === "staffed" ||
    readiness === "unstaffed";
  if (!showStatus && !missingAddress && !showReadiness) return null;
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap justify-end">
      {showReadiness ? (
        <span
          className={`chip chip-sm ${
            readiness === "confirmed"
              ? "chip-lime"
              : readiness === "unstaffed"
                ? "chip-orange"
                : "chip-muted"
          }`}
        >
          {staffingReadinessLabel(row)}
        </span>
      ) : null}
      {showStatus ? (
        <span className={`chip chip-sm ${pending ? "chip-orange" : "chip-muted"}`}>
          {pending ? "Needs approval" : row.status}
        </span>
      ) : null}
      {missingAddress ? (
        <span className="chip chip-sm chip-orange">Needs address</span>
      ) : null}
    </span>
  );
}

function Row({
  row,
  isActive,
  onPeek,
  onDownloadIcs,
  onReschedule,
  onPeekStore,
}: {
  row: UpcomingRow;
  isActive?: boolean;
  onPeek?: (row: UpcomingRow) => void;
  onDownloadIcs?: (row: UpcomingRow) => void;
  onReschedule?: (row: UpcomingRow) => void;
  onPeekStore?: (row: UpcomingRow) => void;
}) {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    mobileMenuOpen,
    () => setMobileMenuOpen(false),
    mobileMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  const t = fmtTimeRange(row.startRaw, row.endRaw);
  const to =
    row.source === "event" ? `/event/view/${row.uuid}` : `/request/view/${row.uuid}`;
  const name = row.name.trim() || "Untitled";
  const canReschedule = Boolean(onReschedule) && isUpcomingRowReschedulable(row);
  const hasAnyAction = Boolean(onPeek || onDownloadIcs || onPeekStore || canReschedule);
  return (
    <li
      className="flex items-center justify-between gap-2 transition-colors"
      style={
        isActive
          ? { background: "var(--spark-selected-row, rgba(var(--spark-ink-rgb), 0.05))" }
          : undefined
      }
    >
      <Link
        to={to}
        state={{
          from: `${location.pathname}${location.search}`,
          fromLabel: "Upcoming",
        }}
        onClick={(e) => {
          if (
            onPeek &&
            !e.metaKey &&
            !e.ctrlKey &&
            !e.shiftKey &&
            !e.altKey &&
            e.button === 0
          ) {
            e.preventDefault();
            onPeek(row);
          }
        }}
        className="spark-upcoming-row flex-1 min-w-0"
      >
        <span className="spark-upcoming-time">
          {t.start === t.startFull ? (
            <span>{t.start}</span>
          ) : (
            <>
              <span className="spark-upcoming-start-short">{t.start}</span>
              <span className="spark-upcoming-start-full">{t.startFull}</span>
            </>
          )}
          {t.end ? (
            <>
              <span className="spark-upcoming-dash" aria-hidden>
                {" – "}
              </span>
              <span className="sr-only"> to </span>
              <span className="spark-upcoming-end">{t.end}</span>
            </>
          ) : null}
        </span>
        <span className="spark-upcoming-what">
          <span className="spark-upcoming-name">{name}</span>
          {row.location ? (
            <span className="spark-upcoming-where">{row.location}</span>
          ) : null}
        </span>
        <span className="spark-upcoming-status">
          <StatusPill row={row} />
        </span>
      </Link>
      <div className="shrink-0 mr-3 flex items-center gap-1.5">
        {/* Inline actions where the row has the room, else one menu */}
        <div className="hidden @min-[50rem]/schedule:flex items-center gap-1.5">
          {onPeek ? (
            <button
              type="button"
              onClick={() => onPeek(row)}
              className="p-1.5 rounded-lg text-xs transition hover:opacity-80 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
              aria-label={`Quick peek ${name}`}
              title="Quick peek (J/K to step)"
            >
              <Eye size={14} strokeWidth={1.8} />
            </button>
          ) : null}
          {onDownloadIcs ? (
            <button
              type="button"
              onClick={() => onDownloadIcs(row)}
              className="p-1.5 rounded-lg text-xs transition hover:opacity-80 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
              aria-label={`Download .ics calendar invite for ${name}`}
              title="Download .ics invite"
            >
              <CalendarPlus size={14} strokeWidth={1.8} />
            </button>
          ) : null}
          {onPeekStore ? (
            <button
              type="button"
              onClick={() => onPeekStore(row)}
              className="p-1.5 rounded-lg text-xs transition hover:opacity-80 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
              aria-label={`Peek store profile for ${name}`}
              title="Store profile & history"
            >
              <Store size={14} strokeWidth={1.8} />
            </button>
          ) : null}
          {canReschedule ? (
            <button
              type="button"
              onClick={() => onReschedule?.(row)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium transition hover:opacity-80 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
            >
              Change date
            </button>
          ) : null}
        </div>

        {hasAnyAction ? (
          <div ref={mobileMenuRef} className="@min-[50rem]/schedule:hidden relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={mobileMenuOpen}
              aria-label={`More actions for ${name}`}
              className="p-1.5 rounded-lg text-xs transition hover:opacity-80 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: mobileMenuOpen ? "var(--spark-surface-2)" : "transparent",
              }}
            >
              <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden="true" />
            </button>
            {mobileMenuOpen ? (
              <div
                role="menu"
                aria-label={`Actions for ${name}`}
                className="absolute right-0 top-full mt-1.5 w-44 rounded-xl p-1.5 z-30 flex flex-col gap-0.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 12px 28px rgba(0,0,0,0.2))",
                }}
              >
                {onPeek ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onPeek(row);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer bg-transparent border-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Eye size={13.5} strokeWidth={1.8} aria-hidden="true" />
                    <span>Quick peek</span>
                  </button>
                ) : null}
                {onDownloadIcs ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onDownloadIcs(row);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer bg-transparent border-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <CalendarPlus size={13.5} strokeWidth={1.8} aria-hidden="true" />
                    <span>Download .ics</span>
                  </button>
                ) : null}
                {onPeekStore ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onPeekStore(row);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer bg-transparent border-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Store size={13.5} strokeWidth={1.8} aria-hidden="true" />
                    <span>Store profile</span>
                  </button>
                ) : null}
                {canReschedule ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onReschedule?.(row);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer bg-transparent border-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Calendar size={13.5} strokeWidth={1.8} aria-hidden="true" />
                    <span>Change date</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function UpcomingList({
  rows,
  today,
  activeKey,
  onPeek,
  onDownloadIcs,
  onReschedule,
  onPeekStore,
}: {
  rows: UpcomingRow[];
  today: string;
  activeKey?: string | null;
  onPeek?: (row: UpcomingRow) => void;
  onDownloadIcs?: (row: UpcomingRow) => void;
  onReschedule?: (row: UpcomingRow) => void;
  onPeekStore?: (row: UpcomingRow) => void;
}) {
  const days = groupUpcomingRowsByDay(rows);

  return (
    <div className="space-y-6">
      {days.map(([key, items]) => {
        const headingId = `upcoming-day-${key}`;
        return (
          <section key={key} aria-labelledby={headingId}>
            <h2 id={headingId} className="spark-upcoming-day">
              {fmtDay(key)}
              <span className="spark-upcoming-day-meta">
                {key === today ? " · Today" : ""} · {items.length}{" "}
                {items.length === 1 ? "event" : "events"}
              </span>
            </h2>
            <ul className="spark-upcoming-list">
              {items.map((r) => {
                const rowKey = `${r.source}-${r.uuid}`;
                return (
                  <Row
                    key={rowKey}
                    row={r}
                    isActive={activeKey === rowKey}
                    onPeek={onPeek}
                    onDownloadIcs={onDownloadIcs}
                    onReschedule={onReschedule}
                    onPeekStore={onPeekStore}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Loading placeholder with the same shape as the list. */
export function UpcomingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading upcoming events">
      {[4, 3].map((n, g) => (
        <div key={g}>
          <div className="skeleton-block h-4 w-48 mb-3" />
          <div className="spark-upcoming-list">
            {Array.from({ length: n }).map((_, i) => (
              <div key={i} className="spark-upcoming-row" aria-hidden>
                <span className="skeleton-block h-3.5 w-24" />
                <span className="skeleton-block h-3.5 w-3/5" />
                <span />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default UpcomingList;
