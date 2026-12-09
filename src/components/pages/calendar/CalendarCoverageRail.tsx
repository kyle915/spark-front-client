import React, { useMemo } from "react";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  PanelRightClose,
  UserPlus,
} from "lucide-react";
import { cleanCalendarShiftTitle } from "./calendarGridUtils";
import type {
  CalendarCoverRequest,
  CalendarStaffingShift,
  CalendarStaffingWeekData,
} from "./calendarStaffingClient";
import {
  formatCoverDateTime,
  formatDaysAwayLabel,
  formatLaborCurrency,
  formatShiftTimeWindow,
  upcomingRetailHolidays,
} from "./calendarStaffingUtils";

export interface CalendarCoverageRailProps {
  data: CalendarStaffingWeekData | null;
  loading?: boolean;
  anchorDate?: Date;
  onAssignCover: (request: CalendarCoverRequest) => void;
  onOpenShift: (eventUuid: string, e: React.MouseEvent) => void;
  onClose?: () => void;
}

export const CoverRequestCard: React.FC<{
  request: CalendarCoverRequest;
  onAssignCover: (request: CalendarCoverRequest) => void;
  onOpenShift: (eventUuid: string, e: React.MouseEvent) => void;
}> = ({ request, onAssignCover, onOpenShift }) => {
  const title = cleanCalendarShiftTitle(request.eventName);
  return (
    <li
      className="rounded-lg p-2.5 space-y-2"
      style={{
        background: "var(--spark-surface-2)",
        border: request.isUrgent
          ? "1px solid var(--spark-danger-border)"
          : "1px solid var(--spark-border)",
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={(e) => onOpenShift(request.eventUuid, e)}
          className="text-left min-w-0 flex-1 hover:underline cursor-pointer"
        >
          <p
            className="text-xs font-semibold m-0 leading-snug line-clamp-2"
            style={{ color: "var(--spark-text)" }}
          >
            {title}
          </p>
          {request.brandName ? (
            <p
              className="text-[11px] m-0 mt-0.5 truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {request.brandName}
            </p>
          ) : null}
        </button>
        {request.isUrgent ? (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
            style={{
              background: "var(--spark-danger-bg)",
              color: "var(--spark-danger-ink)",
              border: "1px solid var(--spark-danger-border)",
            }}
          >
            <AlertCircle size={10} strokeWidth={2} aria-hidden />
            Urgent
          </span>
        ) : null}
      </div>

      <div
        className="flex items-center justify-between gap-2 text-[11px] tab-num"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        <span className="truncate">
          {formatCoverDateTime(request.date, request.startTime)}
        </span>
        <span className="font-semibold shrink-0">
          {formatLaborCurrency(request.hourlyRate)}/hr
        </span>
      </div>

      {request.reason ? (
        <p
          className="text-[11px] m-0 leading-snug"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {request.reason}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => onAssignCover(request)}
        className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
        style={{
          background: "var(--spark-text)",
          color: "var(--spark-surface)",
        }}
      >
        <UserPlus size={12} strokeWidth={2} aria-hidden />
        Assign BA
      </button>
    </li>
  );
};

export const CalendarCoverageRail: React.FC<CalendarCoverageRailProps> = ({
  data,
  loading = false,
  anchorDate,
  onAssignCover,
  onOpenShift,
  onClose,
}) => {
  const activeShiftsNow: CalendarStaffingShift[] = useMemo(
    () => data?.activeShiftsNow ?? [],
    [data],
  );
  const openCoverRequests: CalendarCoverRequest[] = useMemo(
    () => data?.openCoverRequests ?? [],
    [data],
  );
  const urgentCount = useMemo(
    () => openCoverRequests.filter((r) => r.isUrgent).length,
    [openCoverRequests],
  );

  const holidays = useMemo(
    () => upcomingRetailHolidays(anchorDate ?? new Date(), 4),
    [anchorDate],
  );

  return (
    <aside
      className="spark-card overflow-hidden lg:sticky lg:top-4"
      aria-label="Coverage rail"
      data-testid="calendar-coverage-rail"
    >
      {/* Rail Header */}
      <div
        className="px-4 py-3 flex items-center justify-between gap-2"
        style={{
          background: "var(--spark-surface-2)",
          borderBottom: "1px solid var(--spark-border)",
        }}
      >
        <div className="min-w-0">
          <h3
            className="text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Coverage
          </h3>
          <p
            className="text-[11px] m-0 mt-0.5 tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {activeShiftsNow.length} live · {openCoverRequests.length} open
          </p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide coverage rail"
            title="Hide coverage rail"
            className="w-7 h-7 rounded-lg grid place-items-center transition cursor-pointer"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            <PanelRightClose size={14} strokeWidth={1.8} />
          </button>
        ) : null}
      </div>

      {/* Section 1: Live on Shift */}
      <section
        className="px-4 py-3.5"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
        aria-label="Live on shift"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h4
            className="mono text-[10px] uppercase font-semibold m-0"
            style={{
              letterSpacing: "0.14em",
              color: "var(--spark-text-meta)",
            }}
          >
            Live on Shift
          </h4>
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num"
            style={
              activeShiftsNow.length > 0
                ? {
                    background: "var(--spark-ok-bg)",
                    color: "var(--spark-ok-ink)",
                    border: "1px solid var(--spark-ok-border)",
                  }
                : {
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                    border: "1px solid var(--spark-border)",
                  }
            }
          >
            {activeShiftsNow.length > 0 ? (
              <span className="spark-live-clock-dot" aria-hidden />
            ) : null}
            {activeShiftsNow.length}
          </span>
        </div>

        {loading && !data ? (
          <div className="space-y-2" aria-busy="true">
            <div className="skeleton-block" style={{ height: 42 }} />
          </div>
        ) : activeShiftsNow.length === 0 ? (
          <p
            className="text-xs m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            No shifts live right now
          </p>
        ) : (
          <ul className="m-0 p-0 list-none space-y-2 max-h-[220px] overflow-y-auto">
            {activeShiftsNow.map((shift) => {
              const title = cleanCalendarShiftTitle(
                shift.store || shift.eventName,
              );
              return (
                <li key={shift.eventUuid}>
                  <button
                    type="button"
                    onClick={(e) => onOpenShift(shift.eventUuid, e)}
                    className="w-full text-left rounded-lg px-2.5 py-2 transition spark-row-hover cursor-pointer"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className="spark-live-clock-dot shrink-0 mt-1.5"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-xs font-semibold m-0 truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {title}
                        </p>
                        <p
                          className="text-[11px] m-0 mt-0.5 truncate"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {shift.brandName ? `${shift.brandName} · ` : ""}
                          <span className="tab-num">
                            {formatShiftTimeWindow(shift)}
                          </span>
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Section 2: Open & Cover Requests */}
      <section
        className="px-4 py-3.5"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
        aria-label="Open and cover requests"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h4
            className="mono text-[10px] uppercase font-semibold m-0"
            style={{
              letterSpacing: "0.14em",
              color: "var(--spark-text-meta)",
            }}
          >
            Open &amp; Cover Requests
          </h4>
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num"
            style={
              urgentCount > 0
                ? {
                    background: "var(--spark-danger-bg)",
                    color: "var(--spark-danger-ink)",
                    border: "1px solid var(--spark-danger-border)",
                  }
                : openCoverRequests.length > 0
                  ? {
                      background: "var(--spark-warn-bg)",
                      color: "var(--spark-warn-badge-ink)",
                      border: "1px solid var(--spark-warn-border)",
                    }
                  : {
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-meta)",
                      border: "1px solid var(--spark-border)",
                    }
            }
          >
            {openCoverRequests.length}
          </span>
        </div>

        {loading && !data ? (
          <div className="space-y-2" aria-busy="true">
            <div className="skeleton-block" style={{ height: 64 }} />
            <div className="skeleton-block" style={{ height: 64 }} />
          </div>
        ) : openCoverRequests.length === 0 ? (
          <p
            className="text-xs m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            All upcoming shifts covered
          </p>
        ) : (
          <ul className="m-0 p-0 list-none space-y-2.5 max-h-[340px] overflow-y-auto">
            {openCoverRequests.map((req) => (
              <CoverRequestCard
                key={req.eventUuid}
                request={req}
                onAssignCover={onAssignCover}
                onOpenShift={onOpenShift}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Section 3: Upcoming Retail Holidays */}
      <section className="px-4 py-3.5" aria-label="Upcoming retail holidays">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h4
            className="mono text-[10px] uppercase font-semibold m-0 inline-flex items-center gap-1.5"
            style={{
              letterSpacing: "0.14em",
              color: "var(--spark-text-meta)",
            }}
          >
            <CalendarIcon size={11} strokeWidth={1.8} aria-hidden />
            Upcoming Retail Holidays
          </h4>
        </div>

        <ul className="m-0 p-0 list-none space-y-2">
          {holidays.map((holiday) => {
            const isSoon = holiday.daysAway <= 7;
            return (
              <li
                key={holiday.id}
                className="flex items-center justify-between gap-2 py-1"
              >
                <div className="min-w-0">
                  <p
                    className="text-xs font-semibold m-0 truncate"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {holiday.name}
                  </p>
                  <p
                    className="text-[11px] m-0 mt-0.5 tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {holiday.label}
                  </p>
                </div>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num shrink-0"
                  style={
                    isSoon
                      ? {
                          background: "var(--spark-warn-bg)",
                          color: "var(--spark-warn-badge-ink)",
                          border: "1px solid var(--spark-warn-border)",
                        }
                      : {
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-secondary)",
                          border: "1px solid var(--spark-border)",
                        }
                  }
                >
                  {formatDaysAwayLabel(holiday.daysAway)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </aside>
  );
};

export default CalendarCoverageRail;
