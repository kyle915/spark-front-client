import React, { useMemo, useState } from "react";
import { AlertTriangle, Clock, Plus, RefreshCw, Search, UserPlus, X } from "lucide-react";
import { LeafTabs } from "@/motion/LeafTabs";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { cleanCalendarShiftTitle, ymdOf } from "./calendarGridUtils";
import type {
  CalendarDayLaborTotal,
  CalendarStaffingShift,
  CalendarStaffingWeekData,
} from "./calendarStaffingClient";
import {
  detectBaScheduleConflicts,
  type BaScheduleConflictResult,
  type CalendarBaWeekRowWithConflicts,
  type CalendarStaffingShiftWithConflicts,
  type CalendarStaffingWeekWithConflicts,
  type ShiftConflictDetail,
} from "./baConflictHelpers";
import {
  formatLaborCurrency,
  formatShiftTimeWindow,
  formatStaffingHours,
  initialsForName,
  summarizeStaffingWeek,
} from "./calendarStaffingUtils";

export interface CalendarByBaGridProps {
  days: readonly Date[];
  data: CalendarStaffingWeekWithConflicts | CalendarStaffingWeekData | null;
  loading?: boolean;
  filtersActive?: boolean;
  initialConflictsOnly?: boolean;
  today?: Date;
  onAssignOpenShift: (shift: CalendarStaffingShift) => void;
  onOpenBaProfile: (ambassadorUuid: string, name: string) => void;
  onOpenShift: (eventUuid: string, e: React.MouseEvent) => void;
  onScheduleSlot?: (day: Date) => void;
  onRetry?: () => void;
}

const isSameCalendarDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function shiftStripeColor(shift: CalendarStaffingShift): string {
  if (shift.isLiveNow || shift.status === "clocked_in") {
    return "var(--spark-ok-ink)";
  }
  if (shift.status === "no_show" || shift.status === "missed") {
    return "var(--spark-danger)";
  }
  if (shift.status === "unconfirmed" || shift.status === "awaiting") {
    return "var(--spark-warn-ink)";
  }
  if (shift.status === "confirmed" || shift.status === "clocked_out") {
    return "var(--spark-ok-ink)";
  }
  return "var(--spark-sky)";
}

function shiftStatusMicroTag(
  shift: CalendarStaffingShift,
): { label: string; bg: string; ink: string; border: string } | null {
  if (shift.status === "no_show" || shift.status === "missed") {
    return {
      label: shift.status === "no_show" ? "NO SHOW" : "MISSED",
      bg: "var(--spark-danger-bg)",
      ink: "var(--spark-danger-ink)",
      border: "var(--spark-danger-border)",
    };
  }
  if (shift.status === "unconfirmed") {
    return {
      label: "UNCONFIRMED",
      bg: "var(--spark-warn-bg)",
      ink: "var(--spark-warn-badge-ink)",
      border: "var(--spark-warn-border)",
    };
  }
  return null;
}

export const OpenShiftPill: React.FC<{
  shift: CalendarStaffingShift;
  onAssignOpenShift: (shift: CalendarStaffingShift) => void;
}> = ({ shift, onAssignOpenShift }) => {
  const title = cleanCalendarShiftTitle(shift.store || shift.eventName);
  const spotsLeft = Math.max(1, shift.neededCount - shift.assignedCount);
  return (
    <button
      type="button"
      onClick={() => onAssignOpenShift(shift)}
      title={`Assign BA to ${title} (${formatShiftTimeWindow(shift)})`}
      className="w-full text-left rounded-lg px-2 py-1.5 transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
      style={{
        background: "var(--spark-warn-bg)",
        color: "var(--spark-warn-badge-ink)",
        border: "1px solid var(--spark-warn-border)",
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="mono text-xs font-semibold tab-num truncate">
          {formatShiftTimeWindow(shift)}
        </span>
        <span className="mono text-xs font-semibold uppercase shrink-0">
          {spotsLeft > 1 ? `${spotsLeft} open` : "Assign"}
        </span>
      </div>
      <p className="text-xs font-semibold m-0 mt-0.5 leading-snug line-clamp-2">
        {title}
      </p>
      {shift.brandName ? (
        <p className="text-xs m-0 mt-0.5 truncate opacity-90">
          {shift.brandName}
        </p>
      ) : null}
    </button>
  );
};

export const BaShiftCard: React.FC<{
  shift: CalendarStaffingShiftWithConflicts;
  conflicts?: readonly ShiftConflictDetail[];
  onOpenShift: (eventUuid: string, e: React.MouseEvent) => void;
}> = ({ shift, conflicts = [], onOpenShift }) => {
  const title = cleanCalendarShiftTitle(shift.store || shift.eventName);
  const overlapDetails = conflicts.filter((c) => c.kind === "overlap");
  const tightDetails = conflicts.filter((c) => c.kind === "tight_turnaround");
  const hasOverlap =
    overlapDetails.length > 0 ||
    ((shift.crossBrandConflictCount ?? 0) > 0 && tightDetails.length === 0);
  const hasTightGap = tightDetails.length > 0;
  const conflictSummary =
    conflicts.map((c) => c.summary).filter(Boolean).join(" · ") ||
    shift.crossBrandConflictSummary?.trim() ||
    "";
  const stripe = hasOverlap
    ? "var(--spark-badge-alert-bg)"
    : hasTightGap
      ? "var(--spark-warn-ink)"
      : shiftStripeColor(shift);
  const statusTag = !shift.isLiveNow ? shiftStatusMicroTag(shift) : null;
  const fullTooltip = [
    formatShiftTimeWindow(shift),
    title,
    shift.brandName || "",
    conflictSummary,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      onClick={(e) => onOpenShift(shift.eventUuid, e)}
      title={fullTooltip}
      className="w-full text-left rounded-md px-2 py-1.5 transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
      style={{
        background: "var(--spark-surface-2)",
        borderLeft: `3px solid ${stripe}`,
        boxShadow: hasOverlap
          ? "inset 0 0 0 1px var(--spark-danger-border)"
          : "inset 0 0 0 1px var(--spark-border)",
        color: "var(--spark-text)",
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className="mono text-xs font-medium tab-num truncate"
          style={{
            color: "var(--spark-text-secondary)",
          }}
        >
          {formatShiftTimeWindow(shift)}
        </span>
        {shift.isLiveNow ? (
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
            style={{ color: "var(--spark-ok-ink)" }}
          >
            <span className="spark-live-clock-dot" aria-hidden />
            LIVE
          </span>
        ) : statusTag ? (
          <span
            className="inline-flex items-center px-1 py-0.5 rounded mono text-xs font-semibold shrink-0"
            style={{
              background: statusTag.bg,
              color: statusTag.ink,
              border: `1px solid ${statusTag.border}`,
            }}
          >
            {statusTag.label}
          </span>
        ) : null}
      </div>
      <p
        className="text-xs font-semibold m-0 mt-0.5 leading-snug line-clamp-2"
        style={{ color: "var(--spark-text)" }}
      >
        {title}
      </p>
      {shift.brandName ? (
        <p
          className="text-xs m-0 mt-0.5 truncate"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {shift.brandName}
        </p>
      ) : null}
      {hasOverlap || hasTightGap ? (
        <div className="flex items-center gap-1 flex-wrap mt-1">
          {hasOverlap ? (
            <span
              data-testid="ba-shift-conflict-badge"
              title={
                conflictSummary ||
                "Double-booked schedule conflict"
              }
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded mono text-xs font-semibold shrink-0"
              style={{
                background: "var(--spark-badge-alert-bg)",
                color: "var(--spark-badge-alert-ink)",
              }}
            >
              <AlertTriangle size={9} strokeWidth={2.2} aria-hidden />
              CONFLICT
            </span>
          ) : null}
          {hasTightGap ? (
            <span
              data-testid="ba-shift-tight-gap-badge"
              title={
                tightDetails.map((d) => d.summary).join(" · ") ||
                "Tight turnaround (<30m)"
              }
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded mono text-xs font-semibold shrink-0"
              style={{
                background: "var(--spark-warn-bg)",
                color: "var(--spark-warn-badge-ink)",
                border: "1px solid var(--spark-warn-border)",
              }}
            >
              &lt;30m gap
            </span>
          ) : null}
        </div>
      ) : null}
    </button>
  );
};

const ByBaSkeleton: React.FC = () => (
  <div
    className="spark-card overflow-hidden p-4 space-y-3"
    aria-busy="true"
    aria-label="Loading weekly staffing by ambassador"
  >
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div className="skeleton-block" style={{ width: 260, height: 18 }} />
      <div className="skeleton-block" style={{ width: 280, height: 18 }} />
    </div>
    <div className="space-y-2">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="skeleton-block" style={{ height: 58 }} />
      ))}
    </div>
  </div>
);

type BaFilterMode = "all" | "conflicts" | "live" | "compliance";

const matchesShiftQuery = (shift: CalendarStaffingShift, query: string): boolean =>
  (shift.store ?? "").toLowerCase().includes(query) ||
  (shift.eventName ?? "").toLowerCase().includes(query) ||
  (shift.brandName ?? "").toLowerCase().includes(query);

export const CalendarByBaGrid: React.FC<CalendarByBaGridProps> = ({
  days,
  data,
  loading = false,
  filtersActive = false,
  initialConflictsOnly = false,
  today,
  onAssignOpenShift,
  onOpenBaProfile,
  onOpenShift,
  onScheduleSlot,
  onRetry,
}) => {
  const todayDate = useMemo(() => today ?? new Date(), [today]);
  const dayKeys = useMemo(() => days.map(ymdOf), [days]);
  const [baFilter, setBaFilter] = useState<BaFilterMode>(
    initialConflictsOnly ? "conflicts" : "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const conflictsOnly = baFilter === "conflicts";

  const filteredOpenShifts = useMemo(() => {
    const raw = (data?.openShifts ?? []) as CalendarStaffingShiftWithConflicts[];
    if (!normalizedSearch) return raw;
    return raw.filter((s) => matchesShiftQuery(s, normalizedSearch));
  }, [data, normalizedSearch]);

  const openShiftsByDay = useMemo(() => {
    const map = new Map<string, CalendarStaffingShiftWithConflicts[]>();
    for (const s of filteredOpenShifts) {
      const bucket = map.get(s.date);
      if (bucket) bucket.push(s);
      else map.set(s.date, [s]);
    }
    return map;
  }, [filteredOpenShifts]);

  const dailyTotalsByDay = useMemo(() => {
    const map = new Map<string, CalendarDayLaborTotal>();
    for (const row of data?.dailyTotals ?? []) {
      map.set(row.date, row);
    }
    return map;
  }, [data]);

  const { rowConflicts, conflictCount } = useMemo(() => {
    const map = new Map<string, BaScheduleConflictResult>();
    let total = 0;
    for (const rawRow of (data?.baRows ?? []) as CalendarBaWeekRowWithConflicts[]) {
      const result = detectBaScheduleConflicts(
        rawRow.shifts.map((s) => ({
          id: s.eventUuid,
          date: s.date,
          startIso: s.startTime,
          endIso: s.endTime,
          startLocal: s.startLocal,
          endLocal: s.endLocal,
          hours: s.hours,
          store: s.store,
          eventName: s.eventName,
          brandName: s.brandName,
          crossBrandConflictCount: s.crossBrandConflictCount,
          crossBrandConflictSummary: s.crossBrandConflictSummary,
        })),
        {
          visibleWeeklyHours: rawRow.totalHours,
          crossBrandWeeklyHours: rawRow.crossBrandWeeklyHours,
          crossBrandConflictCount: rawRow.crossBrandConflictCount,
          crossBrandConflictSummary: rawRow.crossBrandConflictSummary,
        },
      );
      map.set(rawRow.ambassadorUuid, result);
      total += result.totalConflictCount;
    }
    return { rowConflicts: map, conflictCount: total };
  }, [data]);

  const summary = useMemo(
    () =>
      data
        ? summarizeStaffingWeek(data)
        : {
            totalShifts: 0,
            openCount: 0,
            openHours: 0,
            totalHours: 0,
            totalEstimatedPay: 0,
          },
    [data],
  );

  const filterCounts = useMemo(() => {
    const allRows = (data?.baRows ?? []) as CalendarBaWeekRowWithConflicts[];
    let conflicts = 0;
    let live = 0;
    let compliance = 0;
    for (const row of allRows) {
      if (rowConflicts.get(row.ambassadorUuid)?.hasConflict) conflicts += 1;
      if (row.shifts.some((s) => s.isLiveNow || s.status === "clocked_in")) {
        live += 1;
      }
      if (!row.isComplianceReady) compliance += 1;
    }
    return { all: allRows.length, conflicts, live, compliance };
  }, [data, rowConflicts]);

  const baRows = useMemo(() => {
    const allRows = (data?.baRows ?? []) as CalendarBaWeekRowWithConflicts[];
    return allRows.filter((row) => {
      if (baFilter === "conflicts") {
        if (!rowConflicts.get(row.ambassadorUuid)?.hasConflict) return false;
      } else if (baFilter === "live") {
        if (!row.shifts.some((s) => s.isLiveNow || s.status === "clocked_in")) {
          return false;
        }
      } else if (baFilter === "compliance") {
        if (row.isComplianceReady) return false;
      }
      if (!normalizedSearch) return true;
      if (row.name.toLowerCase().includes(normalizedSearch)) return true;
      return row.shifts.some((s) => matchesShiftQuery(s, normalizedSearch));
    });
  }, [data, baFilter, rowConflicts, normalizedSearch]);

  const filteredOpenHours = useMemo(() => {
    if (!normalizedSearch) return summary.openHours;
    return filteredOpenShifts.reduce((acc, s) => acc + (s.hours || 0), 0);
  }, [normalizedSearch, summary.openHours, filteredOpenShifts]);

  if (loading && !data) {
    return <ByBaSkeleton />;
  }

  if (!data) {
    return (
      <div
        className="spark-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        role="status"
      >
        <div>
          <p
            className="text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Staffing schedule unavailable
          </p>
          <p
            className="text-xs mt-1 m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Couldn&apos;t load the weekly BA staffing matrix for this window. You can
            retry or switch back to Week view.
          </p>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="spark-btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <RefreshCw size={12} strokeWidth={1.8} />
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  const effectiveConflictsOnly = conflictsOnly && conflictCount > 0;
  const hasLocalFilter = baFilter !== "all" || Boolean(normalizedSearch);
  const anyFiltersActive = filtersActive || hasLocalFilter;

  return (
    <div
      className="spark-card overflow-hidden"
      data-testid="calendar-by-ba-grid"
    >
      {/* Square pattern: venue timezone hint + weekly labor summary strip */}
      <div
        className="px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap"
        style={{
          background: "var(--spark-surface-2)",
          borderBottom: "1px solid var(--spark-border)",
        }}
      >
        <p
          className="inline-flex items-center gap-1.5 text-xs m-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <Clock size={13} strokeWidth={1.8} aria-hidden />
          <span>Times shown in each venue&apos;s local time zone</span>
        </p>

        <div
          className="flex items-center gap-2 flex-wrap text-xs tab-num"
          style={{ color: "var(--spark-text-secondary)" }}
          aria-label="Weekly staffing summary"
        >
          {summary.totalShifts > 0 ? (
            <>
              <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                {summary.totalShifts} {summary.totalShifts === 1 ? "shift" : "shifts"}
              </span>
              <span aria-hidden style={{ color: "var(--spark-text-meta)" }}>
                ·
              </span>
              <span>{formatStaffingHours(summary.totalHours)}</span>
              <span aria-hidden style={{ color: "var(--spark-text-meta)" }}>
                ·
              </span>
              <span>{formatLaborCurrency(summary.totalEstimatedPay)} est. labor</span>
              <span aria-hidden style={{ color: "var(--spark-text-meta)" }}>
                ·
              </span>
              {summary.openCount > 0 ? (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
                  style={{
                    background: "var(--spark-warn-bg)",
                    color: "var(--spark-warn-badge-ink)",
                    border: "1px solid var(--spark-warn-border)",
                  }}
                >
                  {summary.openCount} open
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: "var(--spark-ok-ink)" }}
                    aria-hidden
                  />
                  {summary.openCount} open
                </span>
              )}
            </>
          ) : null}
          {conflictCount > 0 ? (
            <button
              type="button"
              data-testid="calendar-ba-conflicts-filter"
              aria-pressed={effectiveConflictsOnly}
              onClick={() =>
                setBaFilter((v) => (v === "conflicts" ? "all" : "conflicts"))
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold tab-num cursor-pointer transition"
              style={
                effectiveConflictsOnly
                  ? {
                      background: "var(--spark-badge-alert-bg)",
                      color: "var(--spark-badge-alert-ink)",
                      border: "1px solid var(--spark-badge-alert-bg)",
                    }
                  : {
                      background: "var(--spark-danger-bg)",
                      color: "var(--spark-danger-ink)",
                      border: "1px solid var(--spark-danger-border)",
                    }
              }
              title={
                effectiveConflictsOnly
                  ? "Showing conflicted BAs only. Click to show all."
                  : "Isolate BAs with double-bookings or tight turnarounds"
              }
            >
              <AlertTriangle size={11} strokeWidth={2.2} aria-hidden />
              <span>
                {conflictCount} {conflictCount === 1 ? "conflict" : "conflicts"}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Secondary filter toolbar: quick BA status lens + inline search */}
      <div
        data-testid="calendar-by-ba-toolbar"
        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
        style={{
          background: "var(--spark-surface)",
          borderBottom: "1px solid var(--spark-border)",
        }}
      >
        <LeafTabs<BaFilterMode>
          size="sm"
          ariaLabel="Filter ambassadors on schedule"
          value={baFilter}
          onChange={setBaFilter}
          options={[
            { key: "all", label: "All BAs", count: filterCounts.all },
            {
              key: "conflicts",
              label: "Conflicts & <30m",
              count: filterCounts.conflicts,
            },
            { key: "live", label: "Live now", count: filterCounts.live },
            {
              key: "compliance",
              label: "Missing docs",
              count: filterCounts.compliance,
            },
          ]}
        />

        <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search
              size={13}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              data-testid="calendar-by-ba-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter BA, store, or brand…"
              aria-label="Filter BA, store, or brand"
              className="spark-input w-full rounded-lg pl-8 pr-7 py-1.5 text-xs"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear schedule filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                style={{
                  background: "transparent",
                  border: 0,
                  padding: 0,
                  color: "var(--spark-text-meta)",
                }}
              >
                <X size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {hasLocalFilter ? (
            <button
              type="button"
              onClick={() => {
                setBaFilter("all");
                setSearchQuery("");
              }}
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs shrink-0 cursor-pointer"
            >
              Reset
            </button>
          ) : null}
        </div>
      </div>

      {/* Horizontal scroll wrapper with sticky left Team member column */}
      <div className="hidden md:block overflow-x-auto">
        <table
          className="w-full"
          style={{
            minWidth: 920,
            borderCollapse: "separate",
            borderSpacing: 0,
            tableLayout: "fixed",
          }}
        >
          <thead>
            <tr>
              <th
                scope="col"
                className="text-left px-3.5 py-3 align-bottom"
                style={{
                  position: "sticky",
                  left: 0,
                  zIndex: 3,
                  width: 224,
                  background: "var(--spark-surface)",
                  borderBottom: "1px solid var(--spark-border)",
                  borderRight: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="mono text-xs uppercase font-semibold block"
                  style={{
                    letterSpacing: "0.16em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Team member
                </span>
                <span
                  className="text-xs font-normal mt-0.5 block tab-num"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {baRows.length} scheduled
                </span>
              </th>

              {days.map((d, idx) => {
                const isToday = isSameCalendarDay(d, todayDate);
                const dayYmd = dayKeys[idx];
                return (
                  <th
                    key={dayYmd}
                    scope="col"
                    className="px-2.5 py-2.5 text-center align-bottom relative group"
                    style={{
                      background: isToday
                        ? "var(--spark-ok-bg)"
                        : "var(--spark-surface)",
                      borderBottom: "1px solid var(--spark-border)",
                      borderLeft: idx === 0 ? "none" : "1px solid var(--spark-border)",
                    }}
                  >
                    {onScheduleSlot ? (
                      <button
                        type="button"
                        onClick={() => onScheduleSlot(d)}
                        title={`Schedule demo on ${dayYmd}`}
                        aria-label={`Schedule demo on ${dayYmd}`}
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full grid place-items-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                        style={{
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        <Plus size={11} />
                      </button>
                    ) : null}
                    <span
                      className="mono block"
                      style={{
                        fontSize: 12,
                        letterSpacing: "0.16em",
                        color: isToday
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-meta)",
                      }}
                    >
                      {d
                        .toLocaleDateString("en-US", { weekday: "short" })
                        .toUpperCase()}
                    </span>
                    <span
                      className="display tab-num font-bold block mt-0.5"
                      style={{
                        fontSize: 18,
                        letterSpacing: "-0.02em",
                        color: isToday ? "var(--spark-ok-ink)" : "var(--spark-text)",
                      }}
                    >
                      {d.getDate()}
                    </span>
                    {isToday ? (
                      <span
                        className="mono block mt-0.5"
                        style={{
                          fontSize: 12,
                          letterSpacing: "0.16em",
                          color: "var(--spark-ok-ink)",
                        }}
                      >
                        TODAY
                      </span>
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {/* Pinned Top Row — Open shifts */}
            <tr data-testid="by-ba-open-shifts-row">
              <th
                scope="row"
                className="text-left px-3.5 py-3 align-top"
                style={{
                  position: "sticky",
                  left: 0,
                  zIndex: 2,
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                  borderRight: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center justify-center w-6 h-6 rounded-md shrink-0"
                    style={{
                      background: "var(--spark-warn-bg)",
                      color: "var(--spark-warn-badge-ink)",
                      border: "1px solid var(--spark-warn-border)",
                    }}
                    aria-hidden
                  >
                    <UserPlus size={12} strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold m-0 truncate"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Open shifts
                    </p>
                    <p
                      className="text-xs m-0 mt-0.5 tab-num"
                      style={{
                        color:
                          filteredOpenShifts.length > 0
                            ? "var(--spark-warn-badge-ink)"
                            : "var(--spark-text-meta)",
                      }}
                    >
                      {filteredOpenShifts.length > 0
                        ? `${filteredOpenShifts.length} open · ${formatStaffingHours(filteredOpenHours)}`
                        : normalizedSearch
                          ? "No matching open shifts"
                          : summary.totalShifts > 0
                            ? "All shifts staffed"
                            : "No shifts this week"}
                    </p>
                  </div>
                </div>
              </th>

              {dayKeys.map((dayYmd, idx) => {
                const dayOpen = openShiftsByDay.get(dayYmd) ?? [];
                return (
                  <td
                    key={dayYmd}
                    className="p-2 align-top"
                    style={{
                      background: "var(--spark-surface-2)",
                      borderBottom: "1px solid var(--spark-border)",
                      borderLeft: idx === 0 ? "none" : "1px solid var(--spark-border)",
                    }}
                  >
                    {dayOpen.length === 0 ? (
                      <div
                        className="min-h-[44px] flex items-center justify-center text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                        aria-label="No open shifts"
                      >
                        —
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {dayOpen.map((shift) => (
                          <OpenShiftPill
                            key={shift.eventUuid}
                            shift={shift}
                            onAssignOpenShift={onAssignOpenShift}
                          />
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Ambassador Rows */}
            {baRows.length === 0 ? (
              <tr>
                <td
                  colSpan={days.length + 1}
                  className="px-4 py-8 text-center text-xs"
                  style={{
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  {anyFiltersActive ? (
                    <div className="space-y-1.5 py-2">
                      <p
                        className="text-sm font-semibold m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        No team members match these filters
                      </p>
                      <p className="text-xs m-0">
                        Reset the search or status tab to see the full week.
                      </p>
                      {hasLocalFilter ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBaFilter("all");
                            setSearchQuery("");
                          }}
                          className="spark-btn-ghost !py-1.5 !px-3 !text-xs mt-2 cursor-pointer"
                        >
                          Clear filters
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <SparkIllustration
                        kind="calendar"
                        size="sm"
                        className="mx-auto mb-2.5"
                      />
                      No ambassadors scheduled for this week yet. Click an open shift above to assign a BA.
                    </>
                  )}
                </td>
              </tr>
            ) : (
              baRows.map((row) => {
                const shiftsByDay = new Map<string, CalendarStaffingShift[]>();
                for (const s of row.shifts) {
                  const list = shiftsByDay.get(s.date);
                  if (list) list.push(s);
                  else shiftsByDay.set(s.date, [s]);
                }
                const firstMissing = row.readinessMissing[0] || "Compliance pending";
                const missingTooltip = row.readinessMissing.length
                  ? `Missing readiness: ${row.readinessMissing.join(", ")}`
                  : "Compliance documents incomplete";

                return (
                  <tr
                    key={row.ambassadorUuid}
                    data-testid={`by-ba-row-${row.ambassadorUuid}`}
                  >
                    {(() => {
                      const conflictInfo = rowConflicts.get(row.ambassadorUuid);
                      const otTooltip =
                        conflictInfo && conflictInfo.crossBrandWeeklyHours > 0
                          ? `${formatStaffingHours(conflictInfo.totalCombinedWeeklyHours)} total this week (${formatStaffingHours(conflictInfo.visibleWeeklyHours)} here + ${formatStaffingHours(conflictInfo.crossBrandWeeklyHours)} other brands). 40h+ OT.`
                          : conflictInfo
                            ? `${formatStaffingHours(conflictInfo.totalCombinedWeeklyHours)} scheduled this week. 40h+ OT.`
                            : undefined;
                      return (
                    <th
                      scope="row"
                      className="text-left px-3.5 py-3 align-top"
                      style={{
                        position: "sticky",
                        left: 0,
                        zIndex: 2,
                        background: "var(--spark-surface)",
                        borderBottom: "1px solid var(--spark-border)",
                        borderRight: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold shrink-0 mt-0.5"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                          aria-hidden
                        >
                          {initialsForName(row.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBaProfile(row.ambassadorUuid, row.name)
                            }
                            className="text-xs font-semibold text-left hover:underline cursor-pointer truncate block max-w-full"
                            style={{ color: "var(--spark-text)" }}
                            title={`Open profile for ${row.name}`}
                          >
                            {row.name}
                          </button>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <p
                              className="text-xs m-0 tab-num"
                              style={{ color: "var(--spark-text-secondary)" }}
                              title={
                                row.hourlyRate > 0
                                  ? `${formatLaborCurrency(row.hourlyRate)}/hr`
                                  : undefined
                              }
                            >
                              {formatStaffingHours(row.totalHours)} ·{" "}
                              {formatLaborCurrency(row.estimatedPay)}
                            </p>
                            {conflictInfo?.isOvertime ? (
                              <span
                                data-testid="ba-overtime-badge"
                                title={otTooltip}
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold tab-num shrink-0"
                                style={{
                                  background: "var(--spark-warn-bg)",
                                  color: "var(--spark-warn-badge-ink)",
                                  border: "1px solid var(--spark-warn-border)",
                                }}
                              >
                                {formatStaffingHours(
                                  conflictInfo.totalCombinedWeeklyHours,
                                )}{" "}
                                OT
                              </span>
                            ) : null}
                          </div>
                          {conflictInfo?.hasConflict ? (
                            <div className="flex items-center gap-1 flex-wrap mt-1">
                              {conflictInfo.hasOverlap ? (
                                <span
                                  data-testid="ba-row-conflict-badge"
                                  title={
                                    conflictInfo.summaryTooltip ||
                                    row.crossBrandConflictSummary ||
                                    "Double-booked schedule conflict"
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold max-w-full"
                                  style={{
                                    background: "var(--spark-badge-alert-bg)",
                                    color: "var(--spark-badge-alert-ink)",
                                  }}
                                >
                                  <AlertTriangle
                                    size={10}
                                    strokeWidth={2.2}
                                    className="shrink-0"
                                    aria-hidden
                                  />
                                  <span className="truncate">
                                    {conflictInfo.overlapCount > 1
                                      ? `${conflictInfo.overlapCount} conflicts`
                                      : "Conflict"}
                                  </span>
                                </span>
                              ) : null}
                              {conflictInfo.hasTightTurnaround ? (
                                <span
                                  data-testid="ba-row-tight-gap-badge"
                                  title={
                                    conflictInfo.summaryTooltip ||
                                    "Tight turnaround (<30m) between stores"
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold max-w-full"
                                  style={{
                                    background: "var(--spark-warn-bg)",
                                    color: "var(--spark-warn-badge-ink)",
                                    border: "1px solid var(--spark-warn-border)",
                                  }}
                                >
                                  <Clock
                                    size={10}
                                    strokeWidth={2}
                                    className="shrink-0"
                                    aria-hidden
                                  />
                                  <span className="truncate">&lt;30m gap</span>
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                          {!row.isComplianceReady ? (
                            <span
                              title={missingTooltip}
                              className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-xs font-semibold max-w-full"
                              style={{
                                background: "var(--spark-danger-bg)",
                                color: "var(--spark-danger-ink)",
                                border: "1px solid var(--spark-danger-border)",
                              }}
                            >
                              <AlertTriangle
                                size={10}
                                strokeWidth={2}
                                className="shrink-0"
                                aria-hidden
                              />
                              <span className="truncate">{firstMissing}</span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </th>
                      );
                    })()}

                    {dayKeys.map((dayYmd, idx) => {
                      const cellShifts = shiftsByDay.get(dayYmd) ?? [];
                      const conflictInfo = rowConflicts.get(row.ambassadorUuid);
                      return (
                        <td
                          key={dayYmd}
                          className="p-2 align-top"
                          style={{
                            background: "var(--spark-surface)",
                            borderBottom: "1px solid var(--spark-border)",
                            borderLeft:
                              idx === 0 ? "none" : "1px solid var(--spark-border)",
                          }}
                        >
                          {cellShifts.length === 0 ? (
                            <div className="min-h-[44px]" aria-hidden />
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              {cellShifts.map((shift) => (
                                <BaShiftCard
                                  key={`${row.ambassadorUuid}-${shift.eventUuid}`}
                                  shift={shift}
                                  conflicts={conflictInfo?.byShiftId.get(
                                    shift.eventUuid,
                                  )}
                                  onOpenShift={onOpenShift}
                                />
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>

          {/* Footer Daily Rollup Row (Square pattern) */}
          <tfoot>
            <tr data-testid="by-ba-daily-totals-row">
              <th
                scope="row"
                className="text-left px-3.5 py-3 align-middle"
                style={{
                  position: "sticky",
                  left: 0,
                  zIndex: 2,
                  background: "var(--spark-surface-2)",
                  borderTop: "2px solid var(--spark-border)",
                  borderRight: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="mono text-xs uppercase font-semibold block"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Weekly total
                </span>
                <p
                  className="text-xs font-bold m-0 mt-0.5 tab-num"
                  style={{ color: "var(--spark-text)" }}
                >
                  {formatLaborCurrency(summary.totalEstimatedPay)} ·{" "}
                  {formatStaffingHours(summary.totalHours)}
                </p>
              </th>

              {dayKeys.map((dayYmd, idx) => {
                const total = dailyTotalsByDay.get(dayYmd) ?? {
                  date: dayYmd,
                  shiftCount: 0,
                  openCount: openShiftsByDay.get(dayYmd)?.length ?? 0,
                  totalHours: 0,
                  estimatedPay: 0,
                };
                return (
                  <td
                    key={dayYmd}
                    className="px-2.5 py-2.5 align-middle text-center"
                    style={{
                      background: "var(--spark-surface-2)",
                      borderTop: "2px solid var(--spark-border)",
                      borderLeft:
                        idx === 0 ? "none" : "1px solid var(--spark-border)",
                    }}
                  >
                    <p
                      className="text-xs font-semibold m-0 tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {formatLaborCurrency(total.estimatedPay)}
                    </p>
                    <p
                      className="text-xs m-0 mt-0.5 tab-num"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {formatStaffingHours(total.totalHours)}
                    </p>
                    {total.openCount > 0 ? (
                      <span
                        className="inline-flex items-center mt-1 px-1.5 py-0.5 rounded-full text-xs font-semibold tab-num"
                        style={{
                          background: "var(--spark-warn-bg)",
                          color: "var(--spark-warn-badge-ink)",
                          border: "1px solid var(--spark-warn-border)",
                        }}
                      >
                        {total.openCount} open
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Mobile day-by-day staffing agenda (<md) — placed after desktop table so
          desktop `getByText(...).first()` queries resolve visible table cells first */}
      <div
        data-testid="calendar-by-ba-mobile-agenda"
        className="md:hidden divide-y divide-spark-border"
      >
        {days.map((d, idx) => {
          const dayYmd = dayKeys[idx];
          const isToday = isSameCalendarDay(d, todayDate);
          const dayOpen = openShiftsByDay.get(dayYmd) ?? [];
          const dayTotal = dailyTotalsByDay.get(dayYmd);
          const dayBaShifts = baRows.flatMap((row) => {
            const conflictInfo = rowConflicts.get(row.ambassadorUuid);
            return row.shifts
              .filter((s) => s.date === dayYmd)
              .map((shift) => ({ row, shift, conflictInfo }));
          });
          return (
            <section
              key={dayYmd}
              className="p-3.5 space-y-2.5"
              style={{
                background: isToday
                  ? "color-mix(in srgb, var(--spark-ok-bg) 35%, var(--spark-surface))"
                  : "var(--spark-surface)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-xs font-bold"
                    style={{
                      color: isToday ? "var(--spark-ok-ink)" : "var(--spark-text)",
                    }}
                  >
                    {d.toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  {isToday ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: "var(--spark-ok-ink)" }}
                        aria-hidden
                      />
                      TODAY
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {dayOpen.length > 0 ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-xs font-semibold tab-num"
                      style={{
                        background: "var(--spark-warn-bg)",
                        color: "var(--spark-warn-badge-ink)",
                        border: "1px solid var(--spark-warn-border)",
                      }}
                    >
                      {dayOpen.length} open
                    </span>
                  ) : null}
                  {dayTotal && (dayTotal.totalHours > 0 || dayTotal.estimatedPay > 0) ? (
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {formatLaborCurrency(dayTotal.estimatedPay)} ·{" "}
                      {formatStaffingHours(dayTotal.totalHours)}
                    </span>
                  ) : null}
                  {onScheduleSlot ? (
                    <button
                      type="button"
                      onClick={() => onScheduleSlot(d)}
                      title={`Schedule demo on ${dayYmd}`}
                      aria-label={`Schedule demo on ${dayYmd}`}
                      className="w-6 h-6 rounded-full grid place-items-center cursor-pointer"
                      style={{
                        border: "1px solid var(--spark-border)",
                        background: "var(--spark-surface)",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      <Plus size={12} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              {dayOpen.length === 0 && dayBaShifts.length === 0 ? (
                <p
                  className="text-xs m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {anyFiltersActive ? "No matching shifts" : "No shifts scheduled"}
                </p>
              ) : (
                <div className="space-y-2">
                  {dayOpen.length > 0 ? (
                    <div className="space-y-1.5">
                      <p
                        className="label-mini m-0"
                        style={{ color: "var(--spark-warn-badge-ink)" }}
                      >
                        OPEN SHIFTS
                      </p>
                      {dayOpen.map((shift) => (
                        <OpenShiftPill
                          key={`mobile-open-${shift.eventUuid}`}
                          shift={shift}
                          onAssignOpenShift={onAssignOpenShift}
                        />
                      ))}
                    </div>
                  ) : null}

                  {dayBaShifts.length > 0 ? (
                    <div className="space-y-2">
                      {dayBaShifts.map(({ row, shift, conflictInfo }) => (
                        <div
                          key={`mobile-ba-${row.ambassadorUuid}-${shift.eventUuid}`}
                          className="space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenBaProfile(row.ambassadorUuid, row.name)
                              }
                              className="text-xs font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-left"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {row.name}
                            </button>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="text-xs tab-num"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {formatStaffingHours(row.totalHours)} ·{" "}
                                {formatLaborCurrency(row.estimatedPay)}
                              </span>
                              {!row.isComplianceReady ? (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold"
                                  style={{
                                    background: "var(--spark-danger-bg)",
                                    color: "var(--spark-danger-ink)",
                                    border: "1px solid var(--spark-danger-border)",
                                  }}
                                >
                                  {row.readinessMissing[0] || "Compliance pending"}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <BaShiftCard
                            shift={shift}
                            conflicts={conflictInfo?.byShiftId.get(shift.eventUuid)}
                            onOpenShift={onOpenShift}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default CalendarByBaGrid;
