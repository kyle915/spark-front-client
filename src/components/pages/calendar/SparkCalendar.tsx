import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { LeafTabs } from "@/motion/LeafTabs";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import Layout from "@/layout/Layout";
import { useAllEventPages } from "@/hooks/useAllEventPages";
import { venueDayOf } from "@/utils/venueDay";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useMutation } from "react-relay/hooks";
import { RescheduleEventMutation } from "@/api/mutations/RescheduleEventMutation";
import type { RescheduleEventMutation as RescheduleEventMutationType } from "@api/mutations/__generated__/RescheduleEventMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { matchesTerritoryEvent } from "@/shared/usStates";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import {
  fetchCalendarShiftSignals,
  invalidateEventPeekCache,
  type CalendarShiftSignal,
  type EventPeekDetail,
} from "@/components/dashboard/eventPeekClient";
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  List,
  MoreHorizontal,
  PanelRight,
  Plus,
  Search,
  X,
} from "lucide-react";
import CalendarSubscribeModal from "./CalendarSubscribeModal";
import {
  type CalendarViewMode,
  type ShiftOpsState,
  buildScheduleHref,
  calendarQueryWindow,
  cleanCalendarShiftTitle,
  computeCalendarHourBounds,
  deriveShiftOpsState,
  formatGhostSlotLabel,
  stepCalendarAnchor,
  stepCalendarPeekIndex,
  weekDays,
  ymdOf,
} from "./calendarGridUtils";
import {
  type CalendarCoverRequest,
  type CalendarStaffingShift,
} from "./calendarStaffingClient";
import {
  detectDragRescheduleConflicts,
  fetchCalendarStaffingWeekWithConflicts,
  wallClockSlotToMs,
  type CalendarStaffingWeekWithConflicts,
  type DragRescheduleBaEntry,
  type DragRescheduleConflictWarning,
} from "./baConflictHelpers";
import {
  type CoverageRailPref,
  filterStaffingWeekData,
  formatWeekRangeHeading,
  getCalendarViewTabs,
  readCoverageRailPref,
  resolveCoverageRailOpen,
  writeCoverageRailPref,
} from "./calendarStaffingUtils";
import { CanEdit } from "@/shared/ViewOnly";

const InviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const BAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);
const CalendarByBaGrid = lazy(() => import("./CalendarByBaGrid"));
const CalendarCoverageRail = lazy(() => import("./CalendarCoverageRail"));
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const EventQuickPeekSheet = lazy(
  () => import("@/components/dashboard/EventQuickPeekSheet"),
);

/**
 * Spark v2 — Shifts Board, Studio Calendar.
 *
 * Hourly time column on the left, day columns across, concurrent shift packing,
 * live operational micro-badges (LIVE clock-in, UNSTAFFED, RECAP), hover
 * ghost-slot scheduling previews, and in-place EventQuickPeekSheet stepping (j / k).
 */

type ShiftKind = "retail" | "onprem" | "event";

const KIND_COLOR: Record<ShiftKind, string> = {
  retail: "var(--spark-ok-ink)",
  onprem: "var(--spark-purple)",
  event: "var(--spark-sky)",
};

type CalendarAssignTarget = {
  id: string;
  uuid: string;
  date: string | null;
  address: string | null;
};

type BaProfileTarget = {
  uuid: string;
  name?: string;
  autoOpenDm?: boolean;
};

type Shift = {
  id: string;
  uuid: string;
  title: string;
  market: string;
  startHour: number;
  endHour: number;
  startLabel: string;
  endLabel: string;
  kind: ShiftKind;
  dayIndex: number;
  dayYmd: string;
  opsState: ShiftOpsState;
};

const pad2 = (n: number) => String(Math.floor(n)).padStart(2, "0");

const formatHourTo24 = (h: number): string => {
  const clamped = Math.max(0, Math.min(23.75, h));
  const hh = Math.floor(clamped);
  const mm = Math.round((clamped - hh) * 60) % 60;
  return `${pad2(hh)}:${pad2(mm)}`;
};

const isShiftDraggable = (s: Shift): boolean =>
  s.opsState !== "live" && s.opsState !== "recap_filed";

const HOUR_PX = 56;

const monthLabel = (d: Date) =>
  d.toLocaleString("en-US", { month: "long", year: "numeric" });

const dayHeaderLabel = (d: Date) =>
  d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const sentenceCaseWeekHeading = (days: readonly Date[]) =>
  formatWeekRangeHeading(days).replace(
    /\b([A-Z])([A-Z]{2})\b/g,
    (_, first: string, rest: string) => `${first}${rest.toLowerCase()}`,
  );

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const parseHour = (raw: string | null | undefined): number | null => {
  if (!raw) return null;
  const match = String(raw).match(/(?:T|\s|^)(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = parseInt(match[1], 10);
  const mm = parseInt(match[2], 10);
  if (Number.isNaN(hh)) return null;
  return hh + mm / 60;
};

const fmtHour12 = (h: number): string => {
  const wholeH = Math.floor(h);
  const mins = Math.round((h - wholeH) * 60);
  const ampm = wholeH >= 12 ? "p" : "a";
  const h12 = ((wholeH + 11) % 12) + 1;
  return mins === 0 ? `${h12}${ampm}` : `${h12}:${String(mins).padStart(2, "0")}${ampm}`;
};

const fmtHourLabel = (h: number): string => {
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = ((h + 11) % 12) + 1;
  return `${h12} ${ampm}`;
};

const inferKind = (label: string | null | undefined): ShiftKind => {
  const s = (label ?? "").toLowerCase();
  if (
    s.includes("retail") ||
    s.includes("whole foods") ||
    s.includes("trader joe") ||
    s.includes("kroger") ||
    s.includes("walmart") ||
    s.includes("circle k") ||
    s.includes("7 eleven") ||
    s.includes("target")
  )
    return "retail";
  if (s.includes("on-prem") || s.includes("on prem") || s.includes("bar"))
    return "onprem";
  return "event";
};

const CalendarGridSkeleton: React.FC = () => (
  <div
    className="spark-card overflow-hidden p-4 space-y-3"
    aria-busy="true"
    aria-label="Loading shifts"
  >
    <div className="grid grid-cols-7 gap-2">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="skeleton-block" style={{ height: 44 }} />
      ))}
    </div>
    <div className="space-y-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="skeleton-block" style={{ height: 52 }} />
      ))}
    </div>
  </div>
);

const OpsStateBadge: React.FC<{ state: ShiftOpsState }> = ({ state }) => {
  if (state === "live") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full mono text-xs leading-none font-semibold shrink-0"
        style={{
          background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.14))",
          color: "var(--spark-ok-ink)",
        }}
      >
        <span className="spark-live-clock-dot" aria-hidden />
        LIVE
      </span>
    );
  }
  if (state === "unstaffed") {
    return (
      <span
        className="inline-flex items-center px-1.5 py-0.5 rounded-full mono text-xs leading-none font-semibold shrink-0"
        style={{
          background: "rgba(239, 90, 42, 0.14)",
          color: "var(--spark-orange)",
        }}
      >
        OPEN
      </span>
    );
  }
  if (state === "recap_filed") {
    return (
      <span
        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full mono text-xs leading-none font-semibold shrink-0"
        style={{
          background: "rgba(var(--spark-ink-rgb), 0.06)",
          color: "var(--spark-ok-ink, var(--spark-text-secondary))",
        }}
      >
        <Check size={11} strokeWidth={2.2} aria-hidden />
        <span>RECAP</span>
      </span>
    );
  }
  return null;
};

/* ───────────────── cluster packing & slot popover ───────────────── */

const VISIBLE_CLUSTER_LIMIT = 3;

type ShiftCluster = {
  key: string;
  dayIdx: number;
  day: Date;
  startHour: number;
  endHour: number;
  shifts: Shift[];
};

function groupOverlappingClusters(day: Date, dayIdx: number, dayShifts: Shift[]): ShiftCluster[] {
  if (dayShifts.length === 0) return [];
  const sorted = [...dayShifts].sort(
    (a, b) =>
      a.startHour - b.startHour ||
      b.endHour - b.startHour - (a.endHour - a.startHour) ||
      a.title.localeCompare(b.title),
  );
  const clusters: ShiftCluster[] = [];
  let current: Shift[] = [];
  let startHour = 0;
  let endHour = -Infinity;

  const flush = () => {
    if (current.length === 0) return;
    clusters.push({
      key: `${ymdOf(day)}:${startHour}:${current[0].uuid}`,
      dayIdx,
      day,
      startHour,
      endHour,
      shifts: current,
    });
    current = [];
    startHour = 0;
    endHour = -Infinity;
  };

  for (const s of sorted) {
    if (current.length > 0 && s.startHour >= endHour - 1e-9) {
      flush();
    }
    if (current.length === 0) {
      startHour = s.startHour;
    }
    current.push(s);
    endHour = Math.max(endHour, s.endHour);
  }
  flush();
  return clusters;
}

type SlotPopoverState = {
  title: string;
  subtitle: string;
  day: Date;
  shifts: Shift[];
  rect: { top: number; left: number; bottom: number; right: number };
};

const SlotShiftsPopover: React.FC<{
  state: SlotPopoverState;
  onClose: () => void;
  onOpenShift: (uuid: string, e: React.MouseEvent) => void;
  onOpenDay?: (day: Date) => void;
}> = ({ state, onClose, onOpenShift, onOpenDay }) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(true, onClose, panelRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  if (typeof document === "undefined") return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const width = Math.min(320, Math.max(260, vw - 24));
  const estHeight = Math.min(420, 112 + state.shifts.length * 56);
  const left = Math.max(
    12,
    Math.min(state.rect.left, vw - width - 12),
  );
  const preferBelow = state.rect.bottom + 8 + estHeight <= vh - 12;
  const top = preferBelow
    ? Math.max(12, state.rect.bottom + 6)
    : Math.max(12, Math.min(state.rect.top - estHeight - 6, vh - estHeight - 12));

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`${state.title} shifts`}
      data-testid="calendar-slot-popover"
      className="fixed z-50 rounded-xl overflow-hidden flex flex-col"
      style={{
        top,
        left,
        width,
        maxHeight: Math.min(420, vh - 24),
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2, 0 16px 40px rgba(0,0,0,0.22))",
      }}
    >
      <div
        className="px-3.5 py-2.5 flex items-start justify-between gap-2 shrink-0"
        style={{
          borderBottom: "1px solid var(--spark-border)",
          background: "var(--spark-surface-2)",
        }}
      >
        <div className="min-w-0">
          <p
            className="text-xs font-semibold m-0 truncate"
            style={{ color: "var(--spark-text)" }}
          >
            {state.title}
          </p>
          <p
            className="text-xs mono m-0 mt-0.5 tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {state.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close shift list"
          className="w-6 h-6 rounded-md grid place-items-center shrink-0 hover:bg-[var(--spark-surface)] cursor-pointer"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <X size={14} strokeWidth={2} aria-hidden />
        </button>
      </div>
      <div className="overflow-y-auto flex-1 divide-y divide-[var(--spark-border)]">
        {state.shifts.map((s) => {
          const color =
            s.opsState === "unstaffed"
              ? "var(--spark-orange)"
              : KIND_COLOR[s.kind];
          return (
            <button
              key={s.uuid}
              type="button"
              onClick={(e) => {
                onClose();
                onOpenShift(s.uuid, e);
              }}
              className="w-full text-left px-3.5 py-2.5 spark-row-hover cursor-pointer flex items-start gap-2.5"
              style={{
                borderLeft:
                  s.opsState === "unstaffed"
                    ? "3px dashed var(--spark-orange)"
                    : `3px solid ${color}`,
              }}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span
                    className="mono text-xs tab-num shrink-0"
                    style={{ color }}
                  >
                    {s.startLabel}–{s.endLabel}
                  </span>
                  <OpsStateBadge state={s.opsState} />
                </div>
                <p
                  className="text-xs font-semibold m-0 truncate"
                  style={{ color: "var(--spark-text)" }}
                >
                  {s.title}
                </p>
                {s.market ? (
                  <p
                    className="text-xs m-0 truncate"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {s.market}
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
      {onOpenDay ? (
        <div
          className="px-3.5 py-2 shrink-0 flex justify-end"
          style={{
            borderTop: "1px solid var(--spark-border)",
            background: "var(--spark-surface-2)",
          }}
        >
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDay(state.day);
            }}
            className="text-xs font-semibold hover:underline cursor-pointer"
            style={{ color: "var(--spark-ok-ink)" }}
          >
            Open day view →
          </button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
};

/* ───────────────── agenda ───────────────── */

const CalendarAgendaView: React.FC<{
  days: Date[];
  shifts: Shift[];
  headerBar?: React.ReactNode;
  onScheduleSlot: (day: Date) => void;
  onOpenShift: (uuid: string, e: React.MouseEvent) => void;
}> = ({ days, shifts, headerBar, onScheduleSlot, onOpenShift }) => {
  const today = new Date();
  const dayGroups = useMemo(
    () =>
      days
        .map((day, dayIdx) => ({
          day,
          dayIdx,
          dayShifts: shifts
            .filter((s) => s.dayIndex === dayIdx)
            .sort(
              (a, b) =>
                a.startHour - b.startHour || a.title.localeCompare(b.title),
            ),
        }))
        .filter((g) => g.dayShifts.length > 0),
    [days, shifts],
  );

  return (
    <div className="spark-card overflow-hidden" data-testid="calendar-agenda-view">
      {headerBar}
      {dayGroups.length === 0 ? (
        <SparkEmptyState
          illustration="calendar"
          illustrationSize="sm"
          title="No shifts scheduled"
          body="No activations appear in this window. Pick another date or schedule a demo."
          className="!border-0 !bg-transparent !py-10"
        />
      ) : (
        <div className="divide-y divide-[var(--spark-border)]">
          {dayGroups.map(({ day, dayShifts }) => {
            const isToday = isSameDay(day, today);
            return (
              <section key={ymdOf(day)}>
                <div
                  className="px-4 py-2.5 flex items-center justify-between gap-2"
                  style={{ background: "var(--spark-surface-2)" }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <h2
                      className="text-xs font-semibold m-0 truncate"
                      style={{ color: isToday ? "var(--spark-ok-ink)" : "var(--spark-text)" }}
                    >
                      {day.toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                      })}
                    </h2>
                    {isToday ? (
                      <span
                        className="mono text-xs px-1.5 py-0.5 rounded-full font-semibold"
                        style={{
                          background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.14))",
                          color: "var(--spark-ok-ink)",
                        }}
                      >
                        Today
                      </span>
                    ) : null}
                    <span
                      className="mono text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {dayShifts.length} {dayShifts.length === 1 ? "shift" : "shifts"}
                    </span>
                  </div>
                  <CanEdit>
                  <button
                    type="button"
                    onClick={() => onScheduleSlot(day)}
                    className="text-xs font-medium inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--spark-surface)] cursor-pointer shrink-0"
                    style={{
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <Plus size={12} aria-hidden />
                    <span>Add</span>
                  </button>
                  </CanEdit>
                </div>
                <div className="divide-y divide-[var(--spark-border)]">
                  {dayShifts.map((s) => {
                    const color =
                      s.opsState === "unstaffed"
                        ? "var(--spark-orange)"
                        : KIND_COLOR[s.kind];
                    return (
                      <button
                        key={s.uuid}
                        type="button"
                        onClick={(e) => onOpenShift(s.uuid, e)}
                        className="w-full text-left px-4 py-3 spark-row-hover cursor-pointer flex items-center gap-3 flex-wrap sm:flex-nowrap"
                        style={{
                          borderLeft:
                            s.opsState === "unstaffed"
                              ? "3px dashed var(--spark-orange)"
                              : `3px solid ${color}`,
                        }}
                      >
                        <span
                          className="mono text-xs tab-num shrink-0 sm:w-[96px]"
                          style={{ color }}
                        >
                          {s.startLabel}–{s.endLabel}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-sm font-semibold m-0 truncate"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {s.title}
                          </p>
                          {s.market ? (
                            <p
                              className="text-xs m-0 mt-0.5 truncate"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {s.market}
                            </p>
                          ) : null}
                        </div>
                        <OpsStateBadge state={s.opsState} />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ───────────────── grid ───────────────── */

const TimeGrid: React.FC<{
  shifts: Shift[];
  days: Date[];
  hourStart: number;
  hourEnd: number;
  canReschedule: boolean;
  reschedulingUuid: string | null;
  headerBar?: React.ReactNode;
  onScheduleSlot: (day: Date, hour?: number) => void;
  onOpenShift: (uuid: string, e: React.MouseEvent) => void;
  onSelectDay?: (day: Date) => void;
  onDropShift: (shiftId: string, targetDayYmd: string, targetHour?: number) => void;
}> = ({
  shifts,
  days,
  hourStart,
  hourEnd,
  canReschedule,
  reschedulingUuid,
  headerBar,
  onScheduleSlot,
  onOpenShift,
  onSelectDay,
  onDropShift,
}) => {
  const today = new Date();
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [slotPopover, setSlotPopover] = useState<SlotPopoverState | null>(null);
  const hours = useMemo(
    () =>
      Array.from(
        { length: hourEnd - hourStart + 1 },
        (_, i) => hourStart + i,
      ),
    [hourStart, hourEnd],
  );
  const gridColumns = `56px repeat(${days.length}, minmax(0, 1fr))`;

  return (
    <div className="spark-card overflow-hidden">
      {headerBar}
      <div className="overflow-x-auto">
        <div
          className={
            days.length === 1
              ? "w-full min-w-[320px] sm:min-w-0"
              : "w-full min-w-[640px] lg:min-w-0"
          }
        >
          {/* Day headers — single flat 44px row */}
          <div
            className="grid"
            style={{
              gridTemplateColumns: gridColumns,
              borderBottom: "1px solid var(--spark-border)",
            }}
          >
            <div className="h-[44px]" />
            {days.map((d, i) => {
              const isToday = isSameDay(d, today);
              return (
                <div
                  key={i}
                  aria-current={isToday ? "date" : undefined}
                  className="h-[44px] px-1 flex items-center justify-center gap-1 min-w-0 overflow-hidden relative group"
                  style={{
                    borderLeft: "1px solid var(--spark-border)",
                  }}
                >
                  <span
                    className="text-xs font-medium truncate"
                    style={{
                      color: isToday
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text-meta)",
                    }}
                  >
                    {d.toLocaleDateString("en-US", { weekday: "short" })}
                  </span>
                  <span
                    className={
                      isToday
                        ? "inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full text-xs font-semibold tab-num shrink-0"
                        : "text-xs font-semibold tab-num shrink-0"
                    }
                    style={
                      isToday
                        ? {
                            background:
                              "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.14))",
                            color: "var(--spark-ok-ink)",
                            border:
                              "1px solid var(--spark-ok-border, rgba(var(--spark-accent-rgb), 0.35))",
                          }
                        : { color: "var(--spark-text)" }
                    }
                  >
                    {d.getDate()}
                  </span>
                  <CanEdit>
                  <button
                    type="button"
                    onClick={() => onScheduleSlot(d)}
                    title={`Schedule demo on ${ymdOf(d)}`}
                    aria-label={`Schedule demo on ${ymdOf(d)}`}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full grid place-items-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    <Plus size={11} />
                  </button>
                  </CanEdit>
                </div>
              );
            })}
          </div>

          {/* Time grid + events */}
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: gridColumns,
            }}
          >
            {/* Time column */}
            <div style={{ position: "relative" }}>
              {hours.map((h, idx) => (
                <div
                  key={h}
                  className="text-right pr-2"
                  style={{
                    height: HOUR_PX,
                    paddingTop: idx === 0 ? 0 : "0.25rem",
                    borderTop:
                      idx === 0 ? "none" : "1px solid var(--spark-border)",
                  }}
                >
                  <span
                    className="mono text-xs whitespace-nowrap"
                    style={{
                      letterSpacing: "0.02em",
                      color: "var(--spark-text-meta)",
                      position: "relative",
                      top: -7,
                    }}
                  >
                    {fmtHourLabel(h)}
                  </span>
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((day, dayIdx) => {
              const isToday = isSameDay(day, today);
              const dayShifts = shifts.filter((s) => s.dayIndex === dayIdx);
              const clusters = groupOverlappingClusters(day, dayIdx, dayShifts);
              const nowH = today.getHours() + today.getMinutes() / 60;
              const showNow =
                isToday && nowH >= hourStart && nowH <= hourEnd;
              const nowTop = (nowH - hourStart) * HOUR_PX;

              return (
                <div
                  key={dayIdx}
                  className="min-w-0"
                  style={{
                    position: "relative",
                    borderLeft: "1px solid var(--spark-border)",
                    background: isToday
                      ? "linear-gradient(180deg, rgba(var(--spark-accent-rgb),0.025), transparent)"
                      : "transparent",
                    height: hours.length * HOUR_PX,
                  }}
                >
                  {/* Hour gridlines + ghost-slot hover preview + drop target */}
                  {hours.map((h, idx) => {
                    const dayYmd = ymdOf(day);
                    const slotKey = `${dayYmd}:${h}`;
                    const isDropOver = dragOverKey === slotKey;
                    return (
                      <CanEdit key={h}>
                      <button
                        key={h}
                        type="button"
                        onClick={() => onScheduleSlot(day, h)}
                        onDragOver={(e) => {
                          if (!canReschedule) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverKey !== slotKey) setDragOverKey(slotKey);
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === slotKey) setDragOverKey(null);
                        }}
                        onDrop={(e) => {
                          if (!canReschedule) return;
                          e.preventDefault();
                          setDragOverKey(null);
                          const droppedId = e.dataTransfer.getData("text/spark-shift-id");
                          if (droppedId) onDropShift(droppedId, dayYmd, h);
                        }}
                        title={`Schedule demo on ${dayYmd} at ${fmtHourLabel(h)}`}
                        aria-label={`Schedule demo on ${dayYmd} at ${fmtHourLabel(h)}`}
                        className="group/slot w-full text-left transition-colors"
                        style={{
                          position: "absolute",
                          left: 0,
                          right: 0,
                          top: idx * HOUR_PX,
                          height: HOUR_PX,
                          borderTop:
                            idx === 0 ? "none" : "1px solid var(--spark-border)",
                          background: isDropOver
                            ? "rgba(var(--spark-accent-rgb), 0.14)"
                            : "transparent",
                          outline: isDropOver
                            ? "2px dashed var(--spark-ok-ink)"
                            : undefined,
                          outlineOffset: -2,
                          cursor: "pointer",
                          zIndex: 0,
                        }}
                      >
                        <span
                          aria-hidden
                          className="pointer-events-none opacity-0 group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100 transition-opacity duration-150 block mx-1 mt-1 px-2 py-1 rounded-md mono text-xs font-semibold truncate"
                          style={{
                            border: "1px dashed rgba(var(--spark-ink-rgb), 0.28)",
                            background: "rgba(var(--spark-ink-rgb), 0.04)",
                            color: "var(--spark-text-secondary)",
                          }}
                        >
                          {formatGhostSlotLabel(h)}
                        </span>
                      </button>
                      </CanEdit>
                    );
                  })}

                  {/* Now line */}
                  {showNow && (
                    <>
                      <div
                        style={{
                          position: "absolute",
                          left: -3,
                          top: nowTop - 4,
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          background: "var(--spark-ok-ink)",
                          zIndex: 4,
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          left: 0,
                          right: 0,
                          top: nowTop,
                          borderTop: "1.5px solid var(--spark-ok-ink)",
                          zIndex: 3,
                        }}
                      />
                    </>
                  )}

                  {/* Events — vertically stacked clusters (max 3 visible + interactive "+N more" popover) */}
                  {clusters.map((cluster) => {
                    const top = Math.max(0, (cluster.startHour - hourStart) * HOUR_PX);
                    const clusterHeight = Math.max(
                      28,
                      (cluster.endHour - cluster.startHour) * HOUR_PX - 4,
                    );
                    if (cluster.shifts.length === 1) {
                      const s = cluster.shifts[0];
                      const color =
                        s.opsState === "unstaffed"
                          ? "var(--spark-orange)"
                          : KIND_COLOR[s.kind];
                      const showMarket = clusterHeight > 56 && Boolean(s.market);
                      const titleLines = clusterHeight > 72 ? 2 : 1;
                      const chipTitle = [
                        s.startLabel + "–" + s.endLabel,
                        s.title,
                        s.market,
                        s.opsState === "unstaffed"
                          ? "Unstaffed"
                          : s.opsState === "live"
                            ? "Checked in"
                            : s.opsState === "recap_filed"
                              ? "Recap filed"
                              : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const canDrag =
                        canReschedule && isShiftDraggable(s) && !reschedulingUuid;
                      return (
                        <button
                          key={s.uuid}
                          type="button"
                          draggable={canDrag}
                          onDragStart={(e) => {
                            if (!canDrag) return;
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/spark-shift-id", s.id);
                          }}
                          onDragEnd={() => setDragOverKey(null)}
                          onClick={(e) => onOpenShift(s.uuid, e)}
                          className="bg-[var(--spark-surface)] hover:bg-[var(--spark-surface-2)] focus-visible:bg-[var(--spark-surface-2)] shadow-[inset_0_0_0_1px_var(--spark-border)] hover:shadow-[var(--spark-elev-1),inset_0_0_0_1px_var(--spark-border)] focus-visible:shadow-[var(--spark-elev-1),inset_0_0_0_1px_var(--spark-border)] z-[1] hover:z-[5] focus-visible:z-[5] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--spark-text)] transition-[background-color,box-shadow] duration-150"
                          style={{
                            position: "absolute",
                            top: top + 2,
                            left: 3,
                            right: 3,
                            height: clusterHeight,
                            borderLeft:
                              s.opsState === "unstaffed"
                                ? "3px dashed var(--spark-orange)"
                                : `3px solid ${color}`,
                            borderRadius: 6,
                            padding: "3px 6px 3px 7px",
                            textAlign: "left",
                            color: "var(--spark-text)",
                            cursor: canDrag ? "grab" : "pointer",
                            opacity: reschedulingUuid === s.uuid ? 0.55 : 1,
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "stretch",
                            justifyContent: "flex-start",
                            gap: 1,
                            minWidth: 0,
                          }}
                          title={`${chipTitle} (click to quick-peek, ⌘-click for full page)`}
                        >
                          <div className="flex items-center justify-between gap-1 min-w-0">
                            <span
                              className="mono text-xs"
                              style={{
                                letterSpacing: "0.02em",
                                lineHeight: 1.25,
                                color,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {s.startLabel}–{s.endLabel}
                            </span>
                            <OpsStateBadge state={s.opsState} />
                          </div>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              lineHeight: 1.25,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              ...(titleLines > 1
                                ? {
                                    display: "-webkit-box",
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: "vertical" as const,
                                    whiteSpace: "normal" as const,
                                  }
                                : { whiteSpace: "nowrap" as const }),
                              minWidth: 0,
                            }}
                          >
                            {s.title}
                          </span>
                          {showMarket && (
                            <span
                              className="text-xs"
                              style={{
                                lineHeight: 1.25,
                                color: "var(--spark-text-meta)",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                minWidth: 0,
                                flexShrink: 0,
                              }}
                            >
                              {s.market}
                            </span>
                          )}
                        </button>
                      );
                    }

                    const visibleShifts = cluster.shifts.slice(0, VISIBLE_CLUSTER_LIMIT);
                    const hiddenCount = cluster.shifts.length - visibleShifts.length;
                    const compactMode = clusterHeight < 152;
                    const slotRangeLabel = `${fmtHour12(cluster.startHour)}–${fmtHour12(cluster.endHour)}`;

                    return (
                      <div
                        key={cluster.key}
                        className="flex flex-col gap-[3px] z-[2] hover:z-[6] focus-within:z-[6]"
                        style={{
                          position: "absolute",
                          top: top + 2,
                          left: 3,
                          right: 3,
                          minHeight: Math.min(clusterHeight, 44),
                        }}
                      >
                        {visibleShifts.map((s) => {
                          const color =
                            s.opsState === "unstaffed"
                              ? "var(--spark-orange)"
                              : KIND_COLOR[s.kind];
                          const canDrag =
                            canReschedule && isShiftDraggable(s) && !reschedulingUuid;
                          const chipTitle = [
                            `${s.startLabel}–${s.endLabel}`,
                            s.title,
                            s.market,
                          ]
                            .filter(Boolean)
                            .join(" · ");
                          return (
                            <button
                              key={s.uuid}
                              type="button"
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/spark-shift-id", s.id);
                              }}
                              onDragEnd={() => setDragOverKey(null)}
                              onClick={(e) => onOpenShift(s.uuid, e)}
                              title={`${chipTitle} (click to quick-peek, ⌘-click for full page)`}
                              className="w-full min-w-0 overflow-hidden text-left bg-[var(--spark-surface)] hover:bg-[var(--spark-surface-2)] focus-visible:bg-[var(--spark-surface-2)] shadow-[inset_0_0_0_1px_var(--spark-border)] hover:shadow-[var(--spark-elev-1),inset_0_0_0_1px_var(--spark-border)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--spark-text)] transition-[background-color,box-shadow] duration-150"
                              style={{
                                borderLeft:
                                  s.opsState === "unstaffed"
                                    ? "3px dashed var(--spark-orange)"
                                    : `3px solid ${color}`,
                                borderRadius: 6,
                                padding: compactMode ? "3px 5px" : "4px 6px",
                                color: "var(--spark-text)",
                                cursor: canDrag ? "grab" : "pointer",
                                opacity: reschedulingUuid === s.uuid ? 0.55 : 1,
                              }}
                            >
                              {compactMode ? (
                                <div className="flex items-center gap-1 min-w-0">
                                  <span
                                    className="mono text-xs shrink-0"
                                    style={{ color }}
                                  >
                                    {s.startLabel}
                                  </span>
                                  <span className="text-xs font-semibold truncate min-w-0 flex-1">
                                    {s.title}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col gap-0.5 min-w-0">
                                  <div className="flex items-center justify-between gap-1 min-w-0">
                                    <span
                                      className="mono text-xs truncate"
                                      style={{ color, lineHeight: 1.15 }}
                                    >
                                      {s.startLabel}–{s.endLabel}
                                    </span>
                                    {s.opsState === "live" ? (
                                      <span
                                        className="spark-live-clock-dot shrink-0"
                                        aria-label="Checked in"
                                      />
                                    ) : s.opsState === "unstaffed" ? (
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ background: "var(--spark-orange)" }}
                                        aria-label="Unstaffed"
                                      />
                                    ) : s.opsState === "recap_filed" ? (
                                      <Check
                                        size={10}
                                        strokeWidth={2.4}
                                        aria-label="Recap filed"
                                        className="shrink-0"
                                        style={{ color: "var(--spark-ok-ink)" }}
                                      />
                                    ) : null}
                                  </div>
                                  <span
                                    className="text-xs font-semibold truncate min-w-0"
                                    style={{ lineHeight: 1.2 }}
                                  >
                                    {s.title}
                                  </span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                        {hiddenCount > 0 ? (
                          <button
                            type="button"
                            data-testid="calendar-cluster-more-btn"
                            aria-haspopup="dialog"
                            onClick={(e) => {
                              e.stopPropagation();
                              const r = e.currentTarget.getBoundingClientRect();
                              setSlotPopover({
                                title: cluster.day.toLocaleDateString("en-US", {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                }),
                                subtitle: `${slotRangeLabel} · ${cluster.shifts.length} shifts`,
                                day: cluster.day,
                                shifts: cluster.shifts,
                                rect: {
                                  top: r.top,
                                  left: r.left,
                                  bottom: r.bottom,
                                  right: r.right,
                                },
                              });
                            }}
                            className="w-full min-w-0 rounded-md px-2 py-0.5 text-center mono text-xs font-semibold cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                            style={{
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            +{hiddenCount} more
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {slotPopover ? (
        <SlotShiftsPopover
          state={slotPopover}
          onClose={() => setSlotPopover(null)}
          onOpenShift={onOpenShift}
          onOpenDay={days.length > 1 ? onSelectDay : undefined}
        />
      ) : null}
    </div>
  );
};

const MonthGrid: React.FC<{
  anchor: Date;
  days: Date[];
  shifts: Shift[];
  canReschedule: boolean;
  reschedulingUuid: string | null;
  headerBar?: React.ReactNode;
  onSelectDay: (day: Date) => void;
  onScheduleSlot: (day: Date) => void;
  onOpenShift: (uuid: string, e: React.MouseEvent) => void;
  onDropShift: (shiftId: string, targetDayYmd: string) => void;
}> = ({
  anchor,
  days,
  shifts,
  canReschedule,
  reschedulingUuid,
  headerBar,
  onSelectDay,
  onScheduleSlot,
  onOpenShift,
  onDropShift,
}) => {
  const today = new Date();
  const activeMonth = anchor.getMonth();
  const [dragOverYmd, setDragOverYmd] = useState<string | null>(null);
  const [slotPopover, setSlotPopover] = useState<SlotPopoverState | null>(null);
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div className="spark-card overflow-hidden">
      {headerBar}
      <div className="overflow-x-auto">
        <div className="w-full min-w-[640px] lg:min-w-0">
          <div
            className="grid grid-cols-7"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            {weekdays.map((w, idx) => (
              <div
                key={w}
                className="h-[40px] px-3 flex items-center justify-center text-xs font-medium"
                style={{
                  color: "var(--spark-text-meta)",
                  borderLeft: idx === 0 ? "none" : "1px solid var(--spark-border)",
                }}
              >
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day, dayIdx) => {
              const inMonth = day.getMonth() === activeMonth;
              const isToday = isSameDay(day, today);
              const dayShifts = shifts.filter((s) => s.dayIndex === dayIdx);
              const visibleShifts = dayShifts.slice(0, 3);
              const hiddenCount = dayShifts.length - visibleShifts.length;
              const dayYmd = ymdOf(day);
              const isDropOver = dragOverYmd === dayYmd;
              return (
                <div
                  key={dayIdx}
                  onDragOver={(e) => {
                    if (!canReschedule) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverYmd !== dayYmd) setDragOverYmd(dayYmd);
                  }}
                  onDragLeave={() => {
                    if (dragOverYmd === dayYmd) setDragOverYmd(null);
                  }}
                  onDrop={(e) => {
                    if (!canReschedule) return;
                    e.preventDefault();
                    setDragOverYmd(null);
                    const droppedId = e.dataTransfer.getData("text/spark-shift-id");
                    if (droppedId) onDropShift(droppedId, dayYmd);
                  }}
                  className="min-h-[124px] p-2.5 flex flex-col gap-1 group"
                  style={{
                    borderLeft:
                      dayIdx % 7 === 0 ? "none" : "1px solid var(--spark-border)",
                    borderTop:
                      dayIdx < 7 ? "none" : "1px solid var(--spark-border)",
                    opacity: inMonth ? 1 : 0.45,
                    background: isDropOver
                      ? "rgba(var(--spark-accent-rgb), 0.14)"
                      : isToday
                        ? "rgba(var(--spark-accent-rgb), 0.04)"
                        : "transparent",
                    outline: isDropOver
                      ? "2px dashed var(--spark-ok-ink)"
                      : undefined,
                    outlineOffset: -2,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => onSelectDay(day)}
                      aria-current={isToday ? "date" : undefined}
                      className={
                        isToday
                          ? "inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full text-xs font-semibold tab-num cursor-pointer"
                          : "text-xs font-semibold tab-num hover:underline cursor-pointer"
                      }
                      style={
                        isToday
                          ? {
                              background:
                                "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.14))",
                              color: "var(--spark-ok-ink)",
                              border:
                                "1px solid var(--spark-ok-border, rgba(var(--spark-accent-rgb), 0.35))",
                            }
                          : { color: "var(--spark-text)" }
                      }
                    >
                      {day.getDate()}
                    </button>
                    <CanEdit>
                    <button
                      type="button"
                      onClick={() => onScheduleSlot(day)}
                      title={`Schedule demo on ${ymdOf(day)}`}
                      aria-label={`Schedule demo on ${ymdOf(day)}`}
                      className="w-5 h-5 rounded-full grid place-items-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                      style={{
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      <Plus size={11} />
                    </button>
                    </CanEdit>
                  </div>
                  <div className="space-y-1">
                    {visibleShifts.map((s) => {
                      const canDrag =
                        canReschedule && isShiftDraggable(s) && !reschedulingUuid;
                      return (
                      <button
                        key={s.uuid}
                        type="button"
                        draggable={canDrag}
                        onDragStart={(e) => {
                          if (!canDrag) return;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/spark-shift-id", s.id);
                        }}
                        onDragEnd={() => setDragOverYmd(null)}
                        onClick={(e) => onOpenShift(s.uuid, e)}
                        title={`${s.startLabel} ${s.title}${s.market ? " · " + s.market : ""}${canDrag ? " (drag onto another day to reschedule)" : ""}`}
                        className="w-full text-left px-1.5 py-1 rounded text-xs flex items-center gap-1 bg-[var(--spark-surface)] hover:bg-[var(--spark-surface-2)] focus-visible:bg-[var(--spark-surface-2)] shadow-[inset_0_0_0_1px_var(--spark-border)] hover:shadow-[var(--spark-elev-1),inset_0_0_0_1px_var(--spark-border)] focus-visible:shadow-[var(--spark-elev-1),inset_0_0_0_1px_var(--spark-border)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--spark-text)] transition-[background-color,box-shadow] duration-150 cursor-pointer"
                        style={{
                          borderLeft:
                            s.opsState === "unstaffed"
                              ? "3px dashed var(--spark-orange)"
                              : `3px solid ${KIND_COLOR[s.kind]}`,
                          color: "var(--spark-text)",
                          opacity: reschedulingUuid === s.uuid ? 0.55 : 1,
                        }}
                      >
                        {s.opsState === "live" ? (
                          <span className="spark-live-clock-dot shrink-0" aria-hidden />
                        ) : null}
                        <span
                          className="mono text-xs shrink-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {s.startLabel}
                        </span>
                        <span className="truncate flex-1">{s.title}</span>
                        {s.opsState === "recap_filed" ? (
                          <span
                            className="inline-flex items-center shrink-0"
                            style={{ color: "var(--spark-ok-ink, var(--spark-text-meta))" }}
                            aria-label="Recap filed"
                          >
                            <Check size={11} strokeWidth={2.2} aria-hidden />
                          </span>
                        ) : null}
                      </button>
                      );
                    })}
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setSlotPopover({
                            title: day.toLocaleDateString("en-US", {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                            }),
                            subtitle: `${dayShifts.length} shifts`,
                            day,
                            shifts: [...dayShifts].sort(
                              (a, b) =>
                                a.startHour - b.startHour ||
                                a.title.localeCompare(b.title),
                            ),
                            rect: {
                              top: r.top,
                              left: r.left,
                              bottom: r.bottom,
                              right: r.right,
                            },
                          });
                        }}
                        className="mono text-xs font-semibold hover:underline px-1 cursor-pointer"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        +{hiddenCount} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {slotPopover ? (
        <SlotShiftsPopover
          state={slotPopover}
          onClose={() => setSlotPopover(null)}
          onOpenShift={onOpenShift}
          onOpenDay={onSelectDay}
        />
      ) : null}
    </div>
  );
};

/* ───────────────── inner ───────────────── */

const CalendarCoverageRailSkeleton: React.FC = () => (
  <div
    className="spark-card overflow-hidden p-4 space-y-3"
    aria-busy="true"
    aria-label="Loading coverage rail"
  >
    <div className="skeleton-block" style={{ height: 28 }} />
    <div className="skeleton-block" style={{ height: 64 }} />
    <div className="skeleton-block" style={{ height: 96 }} />
    <div className="skeleton-block" style={{ height: 96 }} />
  </div>
);

const SparkCalendarInner: React.FC<{
  anchor: Date;
  view: Exclude<CalendarViewMode, "by_ba">;
  agendaMode: boolean;
  searchQuery: string;
  unstaffedOnly: boolean;
  refreshKey: number;
  peekUuid: string | null;
  coverageRailOpen: boolean;
  staffingData: CalendarStaffingWeekWithConflicts | null;
  headerBar?: React.ReactNode;
  onPeekUuidChange: (uuid: string | null) => void;
  onAssignTarget: (target: CalendarAssignTarget) => void;
  onOpenBaProfile: (target: BaProfileTarget) => void;
  onBumpRefresh: () => void;
  onSelectDay: (d: Date) => void;
  onVisibleShiftsChange?: (shifts: Shift[]) => void;
}> = ({
  anchor,
  view,
  agendaMode,
  searchQuery,
  unstaffedOnly,
  refreshKey,
  peekUuid,
  coverageRailOpen,
  staffingData,
  headerBar,
  onPeekUuidChange,
  onAssignTarget,
  onOpenBaProfile,
  onBumpRefresh,
  onSelectDay,
  onVisibleShiftsChange,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isClient } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const { visibleDays, startDate, endDate } = useMemo(
    () => calendarQueryWindow(anchor, view),
    [anchor, view],
  );
  const dayKeys = useMemo(() => visibleDays.map(ymdOf), [visibleDays]);
  const todayKey = useMemo(() => ymdOf(new Date()), []);
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitReschedule] = useMutation<RescheduleEventMutationType>(
    RescheduleEventMutation,
  );
  const [reschedulingUuid, setReschedulingUuid] = useState<string | null>(null);
  const [pendingDrop, setPendingDrop] = useState<{
    shift: Shift;
    targetDayYmd: string;
    targetHour?: number;
    bookedCount: number;
    conflictWarnings: DragRescheduleConflictWarning[];
  } | null>(null);

  const { events } = useAllEventPages(
    {
      ...(tenantId ? { tenantId } : {}),
      startDate,
      endDate,
    },
    { fetchKey: refreshKey },
  );

  // Operational shift signals (live clock-in, unstaffed count, recap filed).
  const [signals, setSignals] = useState<Map<string, CalendarShiftSignal>>(
    () => new Map(),
  );
  useEffect(() => {
    let active = true;
    const todayInWindow = dayKeys.includes(todayKey) ? todayKey : null;
    fetchCalendarShiftSignals({
      tenantId: tenantId ? String(tenantId) : null,
      startDate,
      endDate,
      todayYmd: todayInWindow,
      isClient,
    })
      .then((map) => {
        if (active) setSignals(map);
      })
      .catch(() => {
        if (active) setSignals(new Map());
      });
    return () => {
      active = false;
    };
  }, [tenantId, startDate, endDate, dayKeys, todayKey, isClient, refreshKey]);

  const allShifts: Shift[] = useMemo(() => {
    return events
      .filter((n) => !isClient || !scope.active || matchesTerritoryEvent(n, scope))
      .map((n) => {
        const day = venueDayOf(n);
        const dayIndex = day ? dayKeys.indexOf(day) : -1;
        if (dayIndex < 0 || !day) return null;
        let sh = parseHour(n.startTime) ?? 12;
        let eh = parseHour(n.endTime) ?? sh + 1;
        if (eh <= sh) eh = sh + 1;
        sh = Math.max(0, Math.min(23.75, sh));
        eh = Math.max(sh + 0.25, Math.min(24, eh));
        const uuid = String(n.uuid);
        const sig = signals.get(uuid);
        const opsState = deriveShiftOpsState({
          onClock: Boolean(sig?.onClock),
          isClient,
          hasSignal: Boolean(sig),
          ambassadorCount: sig?.ambassadorCount ?? 0,
          recapsFiledCount: sig?.recapsFiledCount ?? 0,
          isPastDay: day < todayKey,
        });
        return {
          id: String(n.id),
          uuid,
          title: cleanCalendarShiftTitle(n.name),
          market: n.request?.retailer?.name ?? n.address ?? "",
          startHour: sh,
          endHour: eh,
          startLabel: fmtHour12(sh),
          endLabel: fmtHour12(eh),
          kind: inferKind(
            n.eventType?.name ?? n.request?.retailer?.name ?? n.name,
          ),
          dayIndex,
          dayYmd: day,
          opsState,
        } as Shift;
      })
      .filter((s): s is Shift => s !== null);
  }, [events, dayKeys, signals, isClient, todayKey, scope]);

  const shifts: Shift[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allShifts.filter((s) => {
      if (unstaffedOnly && s.opsState !== "unstaffed") return false;
      if (q) {
        const hay = `${s.title} ${s.market}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allShifts, searchQuery, unstaffedOnly]);

  // Chronological order for j / k quick-peek stepping.
  const orderedShifts = useMemo(
    () =>
      [...shifts].sort(
        (a, b) =>
          a.dayIndex - b.dayIndex ||
          a.startHour - b.startHour ||
          a.title.localeCompare(b.title),
      ),
    [shifts],
  );

  useEffect(() => {
    onVisibleShiftsChange?.(orderedShifts);
  }, [orderedShifts, onVisibleShiftsChange]);

  const peekIndex = useMemo(
    () =>
      peekUuid
        ? orderedShifts.findIndex((s) => s.uuid === peekUuid)
        : -1,
    [orderedShifts, peekUuid],
  );

  const handleOpenShift = (uuid: string, e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) {
      navigate(`/event/view/${uuid}`, {
        state: {
          from: `${location.pathname}${location.search}`,
          fromLabel: "Calendar",
        },
      });
      return;
    }
    onPeekUuidChange(uuid);
  };

  const handleStepPeek = (delta: -1 | 1) => {
    if (orderedShifts.length === 0) return;
    const cur = peekIndex >= 0 ? peekIndex : 0;
    const next = stepCalendarPeekIndex(cur, orderedShifts.length, delta);
    onPeekUuidChange(orderedShifts[next]?.uuid ?? null);
  };

  const { hourStart, hourEnd } = useMemo(
    () => computeCalendarHourBounds(shifts),
    [shifts],
  );

  const handleScheduleSlot = (day: Date, hour?: number) => {
    navigate(buildScheduleHref(day, hour));
  };

  const executeRescheduleDrop = (
    shift: Shift,
    targetDayYmd: string,
    targetHour?: number,
  ) => {
    const input: {
      eventId: string;
      date: string;
      startTime?: string | null;
      endTime?: string | null;
    } = {
      eventId: shift.id,
      date: targetDayYmd,
    };

    if (targetHour != null) {
      const duration = Math.max(0.5, shift.endHour - shift.startHour);
      const newStart = Math.max(0, Math.min(23, targetHour));
      const newEnd = Math.min(23.75, newStart + duration);
      input.startTime = formatHourTo24(newStart);
      input.endTime = formatHourTo24(newEnd);
    }

    setReschedulingUuid(shift.uuid);
    commitReschedule({
      variables: { input },
      onCompleted: (resp) => {
        setReschedulingUuid(null);
        if (resp.rescheduleEvent?.success) {
          invalidateEventPeekCache(shift.uuid);
          onBumpRefresh();
          showAlert(
            `Moved "${shift.title}" to ${targetDayYmd}${
              input.startTime ? ` (${input.startTime}–${input.endTime})` : ""
            }.`,
            "success",
          );
        } else {
          showAlert(
            resp.rescheduleEvent?.message || "Couldn't reschedule that shift.",
            "error",
          );
        }
      },
      onError: (err) => {
        setReschedulingUuid(null);
        showAlert(err.message || "Couldn't reschedule that shift.", "error");
      },
    });
  };

  const handleDropShift = (
    shiftId: string,
    targetDayYmd: string,
    targetHour?: number,
  ) => {
    if (isClient || reschedulingUuid) return;
    const shift = shifts.find((s) => s.id === shiftId);
    if (!shift) return;
    const sameDay = shift.dayYmd === targetDayYmd;
    const sameHour =
      targetHour == null || Math.abs(shift.startHour - targetHour) < 0.05;
    if (sameDay && sameHour) return;

    const bookedCount = signals.get(shift.uuid)?.ambassadorCount ?? 0;

    // Check if dropping onto the target slot collides with or creates <30m
    // turnaround against any assigned BA's other shifts in the current week.
    const duration = Math.max(0.5, shift.endHour - shift.startHour);
    const targetStartHour =
      targetHour != null ? Math.max(0, Math.min(23, targetHour)) : shift.startHour;
    const targetEndHour = Math.min(23.75, targetStartHour + duration);
    const targetSlot = wallClockSlotToMs(
      targetDayYmd,
      targetStartHour,
      targetEndHour,
    );
    const assignedBasWithShifts: DragRescheduleBaEntry[] = [];
    for (const row of staffingData?.baRows ?? []) {
      if (!row.shifts.some((s) => s.eventUuid === shift.uuid)) continue;
      assignedBasWithShifts.push({
        ambassadorUuid: row.ambassadorUuid,
        ambassadorName: row.name,
        shifts: row.shifts.map((s) => ({
          id: s.eventUuid,
          date: s.date,
          startTime: s.startLocal ?? s.startTime,
          endTime: s.endLocal ?? s.endTime,
          hours: s.hours,
          store: s.store,
          eventName: s.eventName,
          brandName: s.brandName,
        })),
      });
    }
    const conflictWarnings =
      targetSlot && assignedBasWithShifts.length > 0
        ? detectDragRescheduleConflicts(
            targetSlot.startMs,
            targetSlot.endMs,
            shift.market || shift.title,
            assignedBasWithShifts,
            shift.uuid,
          )
        : [];

    if (
      bookedCount > 0 ||
      shift.opsState === "scheduled" ||
      conflictWarnings.length > 0
    ) {
      setPendingDrop({
        shift,
        targetDayYmd,
        targetHour,
        bookedCount: Math.max(bookedCount, assignedBasWithShifts.length),
        conflictWarnings,
      });
      return;
    }
    executeRescheduleDrop(shift, targetDayYmd, targetHour);
  };

  const activeLiveShift = peekUuid ? (signals.get(peekUuid)?.liveShift ?? null) : null;
  const canReschedule = !isClient;
  const hasCalendarFilters = Boolean(searchQuery.trim()) || unstaffedOnly;

  return (
    <>
      {hasCalendarFilters && orderedShifts.length === 0 ? (
        <div className="mb-4">
          <SparkEmptyState
            illustration="calendar"
            illustrationSize="sm"
            title="No shifts match these filters"
            body="Clear your search or unstaffed filter to see every scheduled activation in this window."
          />
        </div>
      ) : null}
      {agendaMode ? (
        <CalendarAgendaView
          days={visibleDays}
          shifts={shifts}
          headerBar={headerBar}
          onScheduleSlot={handleScheduleSlot}
          onOpenShift={handleOpenShift}
        />
      ) : view === "month" ? (
        <MonthGrid
          anchor={anchor}
          days={visibleDays}
          shifts={shifts}
          canReschedule={canReschedule}
          reschedulingUuid={reschedulingUuid}
          headerBar={headerBar}
          onSelectDay={onSelectDay}
          onScheduleSlot={handleScheduleSlot}
          onOpenShift={handleOpenShift}
          onDropShift={handleDropShift}
        />
      ) : view === "day" ? (
        <div
          className={
            coverageRailOpen
              ? "grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start"
              : "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start"
          }
        >
          <TimeGrid
            shifts={shifts}
            days={visibleDays}
            hourStart={hourStart}
            hourEnd={hourEnd}
            canReschedule={canReschedule}
            reschedulingUuid={reschedulingUuid}
            headerBar={headerBar}
            onScheduleSlot={handleScheduleSlot}
            onOpenShift={handleOpenShift}
            onSelectDay={onSelectDay}
            onDropShift={handleDropShift}
          />
          <aside
            className="spark-card overflow-hidden xl:sticky xl:top-4"
            aria-label="Day agenda summary"
          >
            <div
              className="px-4 py-3 flex items-center justify-between gap-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div>
                <h3
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Day agenda
                </h3>
                <p
                  className="text-xs mt-0.5 m-0 tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {orderedShifts.length}{" "}
                  {orderedShifts.length === 1 ? "shift" : "shifts"} scheduled
                </p>
              </div>
              <CanEdit>
              <button
                type="button"
                onClick={() => handleScheduleSlot(anchor)}
                className="spark-btn-ghost text-xs px-2.5 py-1 rounded-lg cursor-pointer"
              >
                + Add shift
              </button>
              </CanEdit>
            </div>
            {orderedShifts.length === 0 ? (
              <SparkEmptyState
                illustration="calendar"
                illustrationSize="xs"
                title="No activations scheduled"
                body={
                  <>
                    No activations scheduled on this day yet.{" "}
                    <CanEdit>Click any time slot to schedule a demo.</CanEdit>
                  </>
                }
                className="!border-0 !bg-transparent !py-6 !px-4"
                action={
                  <CanEdit>
                  <button
                    type="button"
                    onClick={() => handleScheduleSlot(anchor)}
                    className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    + Schedule demo
                  </button>
                  </CanEdit>
                }
              />
            ) : (
              <ul className="m-0 p-0 list-none max-h-[620px] overflow-y-auto">
                {orderedShifts.map((s, idx) => (
                  <li
                    key={s.uuid}
                    style={
                      idx > 0
                        ? { borderTop: "1px solid var(--spark-border)" }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={(e) => handleOpenShift(s.uuid, e)}
                      className="w-full text-left px-4 py-3 spark-row-hover cursor-pointer flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p
                          className="text-xs font-semibold m-0 truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {s.title}
                        </p>
                        {s.market ? (
                          <p
                            className="text-xs mt-0.5 m-0 truncate"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {s.market}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className="text-xs font-medium tab-num"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {s.startLabel}–{s.endLabel}
                        </span>
                        <OpsStateBadge state={s.opsState} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      ) : (
        <TimeGrid
          shifts={shifts}
          days={visibleDays}
          hourStart={hourStart}
          hourEnd={hourEnd}
          canReschedule={canReschedule}
          reschedulingUuid={reschedulingUuid}
          headerBar={headerBar}
          onScheduleSlot={handleScheduleSlot}
          onOpenShift={handleOpenShift}
          onSelectDay={onSelectDay}
          onDropShift={handleDropShift}
        />
      )}

      {pendingDrop ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="default"
            kicker={
              pendingDrop.conflictWarnings.length > 0
                ? "Schedule conflict warning"
                : "Reschedule booked shift"
            }
            title={`Move "${pendingDrop.shift.title}" to ${pendingDrop.targetDayYmd}?`}
            body={
              <div className="space-y-2.5">
                <p className="m-0">
                  {pendingDrop.bookedCount > 0
                    ? `${pendingDrop.bookedCount} booked ${pendingDrop.bookedCount === 1 ? "BA is" : "BAs are"} assigned to this shift. Rescheduling updates the shift date/time for everyone booked.`
                    : "This shift is already scheduled. Confirm to move it to the new slot."}
                </p>
                {pendingDrop.conflictWarnings.length > 0 ? (
                  <div
                    data-testid="calendar-reschedule-conflict-warning"
                    className="rounded-lg p-2.5 text-xs space-y-1.5"
                    style={{
                      background: "var(--spark-warn-bg)",
                      border: "1px solid var(--spark-warn-border)",
                      color: "var(--spark-warn-badge-ink)",
                    }}
                  >
                    <p
                      className="font-semibold m-0 inline-flex items-center gap-1.5"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      <AlertTriangle size={13} strokeWidth={2.2} aria-hidden />
                      <span>
                        {pendingDrop.conflictWarnings.some(
                          (w) => w.kind === "overlap",
                        )
                          ? "Double-booking warning"
                          : "Tight turnaround (<30m) warning"}
                      </span>
                    </p>
                    <ul className="m-0 pl-4 space-y-0.5 list-disc">
                      {pendingDrop.conflictWarnings.map((w) => (
                        <li key={`${w.ambassadorUuid}-${w.otherShiftId}`}>
                          {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            }
            confirmLabel={
              pendingDrop.conflictWarnings.length > 0
                ? "Move anyway"
                : "Move shift"
            }
            onCancel={() => setPendingDrop(null)}
            onConfirm={() => {
              const next = pendingDrop;
              setPendingDrop(null);
              executeRescheduleDrop(
                next.shift,
                next.targetDayYmd,
                next.targetHour,
              );
            }}
          />
        </Suspense>
      ) : null}

      {peekUuid !== null ? (
        <Suspense fallback={null}>
          <EventQuickPeekSheet
            open={peekUuid !== null}
            onOpenChange={(next) => {
              if (!next) onPeekUuidChange(null);
            }}
            shift={activeLiveShift}
            eventUuid={peekUuid}
            index={peekIndex >= 0 ? peekIndex : 0}
            total={orderedShifts.length}
            onStep={handleStepPeek}
            onNudgeBa={
              !isClient
                ? (uuid, name) =>
                    onOpenBaProfile({ uuid, name, autoOpenDm: true })
                : undefined
            }
            onAssignBa={
              !isClient
                ? (detail: EventPeekDetail) => {
                    onPeekUuidChange(null);
                    onAssignTarget(detail);
                  }
                : undefined
            }
          />
        </Suspense>
      ) : null}
    </>
  );
};

/* ───────────────── page ───────────────── */

export default function SparkCalendar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin, isClient } = useSparkRole();
  const tenantId = useAuthStore((s) => s.tenantId);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [view, setView] = useState<CalendarViewMode>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? "day" : "week",
  );
  const [agendaMode, setAgendaMode] = useState(false);
  const [anchor, setAnchor] = useState(new Date());
  const [searchQuery, setSearchQuery] = useState("");
  const [unstaffedOnly, setUnstaffedOnly] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [visibleGridShifts, setVisibleGridShifts] = useState<Shift[]>([]);
  const [briefCopied, setBriefCopied] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const showAlert = useAlertStore((s) => s.showAlert);

  useDismissableLayer(moreMenuOpen, () => setMoreMenuOpen(false), moreMenuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const [refreshKey, setRefreshKey] = useState(0);
  const [peekUuid, setPeekUuid] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<CalendarAssignTarget | null>(
    null,
  );
  const [baProfileTarget, setBaProfileTarget] =
    useState<BaProfileTarget | null>(null);

  const [staffingData, setStaffingData] =
    useState<CalendarStaffingWeekWithConflicts | null>(null);
  const [staffingLoading, setStaffingLoading] = useState(false);
  const [coverageRailPref, setCoverageRailPref] = useState<CoverageRailPref>(
    () => readCoverageRailPref(),
  );

  // Clients stay on Day / Week / Month — never expose admin-only By BA.
  const effectiveView: CalendarViewMode =
    !isAdmin && view === "by_ba" ? "week" : view;

  useEffect(() => {
    if (!isAdmin && view === "by_ba") {
      setView("week");
    }
  }, [isAdmin, view]);

  const viewTabs = useMemo(() => getCalendarViewTabs(isAdmin), [isAdmin]);
  const byBaWeekDays = useMemo(() => weekDays(anchor), [anchor]);
  const staffingStartDate = useMemo(
    () => ymdOf(byBaWeekDays[0]),
    [byBaWeekDays],
  );
  const staffingEndDate = useMemo(
    () => ymdOf(byBaWeekDays[byBaWeekDays.length - 1]),
    [byBaWeekDays],
  );

  useEffect(() => {
    if (!isAdmin) {
      setStaffingData(null);
      setStaffingLoading(false);
      return;
    }
    let active = true;
    setStaffingLoading(true);
    fetchCalendarStaffingWeekWithConflicts({
      startDate: staffingStartDate,
      endDate: staffingEndDate,
      tenantId: tenantId ? String(tenantId) : null,
      bypassCache: true,
    })
      .then((payload) => {
        if (!active) return;
        setStaffingData(payload);
        setStaffingLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setStaffingData(null);
        setStaffingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, staffingStartDate, staffingEndDate, tenantId, refreshKey]);

  const filteredStaffingData = useMemo(() => {
    if (!staffingData) return null;
    const base = filterStaffingWeekData(staffingData, {
      searchQuery,
      unstaffedOnly: !isClient && unstaffedOnly,
    });
    if (!scope.active) return base;
    const matchShift = (s: { store?: string | null; address?: string | null; eventName?: string | null }) =>
      matchesTerritoryScope(scope, {
        storeLabel: s.store ?? s.eventName ?? "",
        market: s.address ?? "",
        text: s.address ?? "",
      });
    return {
      ...base,
      baRows: base.baRows
        .map((row) => ({ ...row, shifts: row.shifts.filter(matchShift) }))
        .filter((row) => row.shifts.length > 0),
      openShifts: base.openShifts.filter(matchShift),
    };
  }, [staffingData, searchQuery, isClient, unstaffedOnly, scope]);

  const orderedByBaShiftUuids = useMemo(() => {
    if (!filteredStaffingData) return [];
    const seen = new Set<string>();
    const all: CalendarStaffingShift[] = [];
    for (const row of filteredStaffingData.baRows) {
      for (const s of row.shifts) {
        if (seen.has(s.eventUuid)) continue;
        seen.add(s.eventUuid);
        all.push(s);
      }
    }
    all.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
        a.eventName.localeCompare(b.eventName),
    );
    return all.map((s) => s.eventUuid);
  }, [filteredStaffingData]);

  const byBaPeekIndex = useMemo(
    () => (peekUuid ? orderedByBaShiftUuids.indexOf(peekUuid) : -1),
    [orderedByBaShiftUuids, peekUuid],
  );

  const openCoverCount = staffingData?.openCoverRequests.length ?? 0;
  const urgentCoverCount = useMemo(
    () =>
      (staffingData?.openCoverRequests ?? []).filter((r) => r.isUrgent).length,
    [staffingData],
  );

  const coverageRailOpen =
    isAdmin &&
    resolveCoverageRailOpen({
      userPref: coverageRailPref,
      view: effectiveView,
      openCoverRequestsCount: openCoverCount,
    });

  const handleToggleCoverageRail = () => {
    const nextPref = coverageRailOpen ? "closed" : "open";
    setCoverageRailPref(nextPref);
    writeCoverageRailPref(nextPref);
  };

  const handleViewChange = (next: CalendarViewMode) => {
    if (!isAdmin && next === "by_ba") return;
    setPeekUuid(null);
    setAgendaMode(false);
    setView(next);
  };

  const handleOpenExternalShift = (eventUuid: string, e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) {
      navigate(`/event/view/${eventUuid}`, {
        state: {
          from: `${location.pathname}${location.search}`,
          fromLabel: "Calendar",
        },
      });
      return;
    }
    setPeekUuid(eventUuid);
  };

  const handleStepByBaPeek = (delta: -1 | 1) => {
    if (orderedByBaShiftUuids.length === 0) return;
    const cur = byBaPeekIndex >= 0 ? byBaPeekIndex : 0;
    const next = stepCalendarPeekIndex(cur, orderedByBaShiftUuids.length, delta);
    setPeekUuid(orderedByBaShiftUuids[next] ?? null);
  };

  const handleAssignOpenShift = (shift: CalendarStaffingShift) => {
    setAssignTarget({
      id: shift.eventId,
      uuid: shift.eventUuid,
      date: shift.date || null,
      address: shift.store,
    });
  };

  const handleAssignCoverRequest = (req: CalendarCoverRequest) => {
    setAssignTarget({
      id: req.eventId,
      uuid: req.eventUuid,
      date: req.date || null,
      address: null,
    });
  };

  const stepAnchor = (delta: number) => {
    setAnchor((cur) => stepCalendarAnchor(cur, effectiveView, delta));
  };

  const rangeHeading =
    effectiveView === "day"
      ? dayHeaderLabel(anchor)
      : effectiveView === "by_ba"
        ? sentenceCaseWeekHeading(byBaWeekDays)
        : monthLabel(anchor);
  const stepUnitLabel = effectiveView === "by_ba" ? "week" : effectiveView;
  const filtersActive = Boolean(searchQuery.trim() || unstaffedOnly);

  const exportRows = useMemo(() => {
    if (effectiveView === "by_ba" && filteredStaffingData) {
      const byUuid = new Map<
        string,
        { date: string; time: string; title: string; market: string; status: string }
      >();
      for (const row of filteredStaffingData.baRows) {
        for (const s of row.shifts) {
          if (byUuid.has(s.eventUuid)) continue;
          byUuid.set(s.eventUuid, {
            date: s.date,
            time: [s.startTime, s.endTime].filter(Boolean).join("–"),
            title: s.eventName,
            market: s.store ?? "",
            status: row.name || "Assigned",
          });
        }
      }
      for (const s of filteredStaffingData.openShifts) {
        if (byUuid.has(s.eventUuid)) continue;
        byUuid.set(s.eventUuid, {
          date: s.date,
          time: [s.startTime, s.endTime].filter(Boolean).join("–"),
          title: s.eventName,
          market: s.store ?? "",
          status: "Unstaffed",
        });
      }
      return Array.from(byUuid.values()).sort((a, b) => a.date.localeCompare(b.date));
    }
    return visibleGridShifts.map((s) => ({
      date: s.dayYmd,
      time: `${s.startLabel}–${s.endLabel}`,
      title: s.title,
      market: s.market,
      status: s.opsState,
    }));
  }, [effectiveView, filteredStaffingData, visibleGridShifts]);

  const handleCopyCalendarBrief = useCallback(() => {
    const lines = [
      `Calendar Brief · ${rangeHeading} (${exportRows.length} shifts)`,
      ...exportRows
        .slice(0, 25)
        .map(
          (r) =>
            `- ${r.date} ${r.time} · ${r.title}${r.market ? ` (${r.market})` : ""} [${r.status}]`,
        ),
    ];
    if (exportRows.length > 25) {
      lines.push(`…and ${exportRows.length - 25} more shifts`);
    }
    void navigator.clipboard?.writeText(lines.join("\n"));
    setBriefCopied(true);
    showAlert("Calendar brief copied.", "success");
    window.setTimeout(() => setBriefCopied(false), 2000);
  }, [rangeHeading, exportRows, showAlert]);

  const handleExportCalendarCsv = useCallback(() => {
    const esc = (v: string) => {
      const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = [
      ["Date", "Time", "Shift", "Store / Market", "Status"].join(","),
      ...exportRows.map((r) =>
        [r.date, r.time, r.title, r.market, r.status].map(esc).join(","),
      ),
    ].join("\n");
    downloadCsvFile(`spark-calendar-${ymdOf(anchor)}.csv`, `\uFEFF${csv}`);
    showAlert(`Exported ${exportRows.length} shifts to CSV.`, "success");
  }, [exportRows, anchor, showAlert]);

  const calendarFilterSubBar = (
    <div
      className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap"
      style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
    >
      <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-1 sm:flex-none min-w-[210px] max-w-[320px]">
          <div className="relative flex-1 min-w-0">
            <Search
              size={13}
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                effectiveView === "by_ba"
                  ? "Search BA, store, or brand"
                  : "Search store or event"
              }
              aria-label="Search calendar by store or event"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs"
              style={{
                background: "var(--spark-field-bg, var(--spark-bg))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
          </div>
          <kbd
            aria-hidden="true"
            title="Press / to focus search"
            className="hidden sm:inline-flex items-center justify-center h-6 min-w-[22px] px-1.5 rounded-md mono text-xs font-medium shrink-0 select-none"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-meta)",
            }}
          >
            /
          </kbd>
        </div>
        {!isClient ? (
          <button
            type="button"
            onClick={() => setUnstaffedOnly((v) => !v)}
            aria-pressed={unstaffedOnly}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
            style={{
              background: unstaffedOnly
                ? "var(--spark-orange)"
                : "transparent",
              color: unstaffedOnly
                ? "var(--spark-on-accent)"
                : "var(--spark-text-secondary)",
              border: `1px solid ${unstaffedOnly ? "var(--spark-orange)" : "var(--spark-border)"}`,
            }}
          >
            Unstaffed only
          </button>
        ) : null}
        {filtersActive ? (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setUnstaffedOnly(false);
            }}
            className="text-xs underline px-1.5 py-1 cursor-pointer"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Reset
          </button>
        ) : null}
      </div>
      <span
        className="mono text-xs tab-num shrink-0"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {exportRows.length} {exportRows.length === 1 ? "shift" : "shifts"}
      </span>
    </div>
  );

  return (
    <Layout>
      <div className="space-y-5 w-full spark-scale">
        <SparkHubTabs tabs={SCHEDULE_HUB_TABS} ariaLabel="Schedule views" />

        {/* Unified control bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <div
              className="inline-flex items-center rounded-lg overflow-hidden shrink-0"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <button
                type="button"
                onClick={() => stepAnchor(-1)}
                className="w-8 h-8 grid place-items-center transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                style={{ color: "var(--spark-text)" }}
                title={`Previous ${stepUnitLabel}`}
                aria-label={`Previous ${stepUnitLabel}`}
              >
                <ChevronLeft size={15} strokeWidth={1.85} />
              </button>
              <button
                type="button"
                onClick={() => setAnchor(new Date())}
                className="h-8 px-3 text-xs font-semibold transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                style={{
                  color: "var(--spark-text)",
                  borderLeft: "1px solid var(--spark-border)",
                  borderRight: "1px solid var(--spark-border)",
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => stepAnchor(1)}
                className="w-8 h-8 grid place-items-center transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                style={{ color: "var(--spark-text)" }}
                title={`Next ${stepUnitLabel}`}
                aria-label={`Next ${stepUnitLabel}`}
              >
                <ChevronRight size={15} strokeWidth={1.85} />
              </button>
            </div>
            <h1 className="spark-title font-semibold tab-num truncate">
              {rangeHeading}
            </h1>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <LeafTabs
              options={viewTabs}
              value={effectiveView}
              onChange={handleViewChange}
              ariaLabel="Calendar grid view"
            />
            {effectiveView !== "by_ba" ? (
              <button
                type="button"
                data-testid="calendar-agenda-toggle"
                aria-pressed={agendaMode}
                onClick={() => setAgendaMode((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  background: agendaMode
                    ? "var(--spark-text)"
                    : "var(--spark-surface)",
                  border: `1px solid ${agendaMode ? "var(--spark-text)" : "var(--spark-border)"}`,
                  color: agendaMode
                    ? "var(--spark-surface)"
                    : "var(--spark-text)",
                }}
              >
                <List size={14} strokeWidth={1.8} aria-hidden />
                <span>Agenda</span>
              </button>
            ) : null}
            {isAdmin ? (
              <button
                type="button"
                onClick={handleToggleCoverageRail}
                aria-expanded={coverageRailOpen}
                aria-controls="calendar-coverage-rail-slot"
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  background: coverageRailOpen
                    ? "var(--spark-surface-2)"
                    : "var(--spark-surface)",
                  border: `1px solid ${coverageRailOpen ? "var(--spark-text-meta)" : "var(--spark-border)"}`,
                  color: "var(--spark-text)",
                }}
              >
                <PanelRight size={14} strokeWidth={1.8} aria-hidden />
                <span>Coverage</span>
                {openCoverCount > 0 ? (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-bold tab-num"
                    style={
                      urgentCoverCount > 0
                        ? {
                            background: "var(--spark-badge-alert-bg)",
                            color: "var(--spark-badge-alert-ink)",
                          }
                        : {
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-badge-ink)",
                            border: "1px solid var(--spark-warn-border)",
                          }
                    }
                  >
                    {openCoverCount}
                  </span>
                ) : null}
              </button>
            ) : null}
            <CanEdit>
            <button
              type="button"
              onClick={() => navigate(buildScheduleHref(anchor))}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
              style={{
                background: "var(--spark-text)",
                color: "var(--spark-surface)",
              }}
            >
              <Plus size={14} strokeWidth={1.85} />
              Schedule demo
            </button>
            </CanEdit>
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                aria-label="More calendar actions"
                title="Calendar actions & export"
                className="w-8 h-8 rounded-lg grid place-items-center transition-colors cursor-pointer"
                style={{
                  background: moreMenuOpen
                    ? "var(--spark-surface-2)"
                    : "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <MoreHorizontal size={15} strokeWidth={1.85} aria-hidden />
              </button>
              {moreMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Calendar actions"
                  className="spark-row-overflow-menu absolute right-0 top-full mt-1.5 z-30 min-w-[220px]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setSubscribeOpen(true);
                    }}
                    className="spark-row-overflow-item"
                  >
                    <CalendarPlus size={13} strokeWidth={1.85} aria-hidden />
                    <span>Subscribe / Sync Calendar</span>
                  </button>
                  <div className="spark-row-overflow-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exportRows.length === 0}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleCopyCalendarBrief();
                    }}
                    className="spark-row-overflow-item disabled:opacity-45"
                  >
                    {briefCopied ? (
                      <Check size={13} strokeWidth={2.1} aria-hidden />
                    ) : (
                      <Copy size={13} strokeWidth={1.85} aria-hidden />
                    )}
                    <span>{briefCopied ? "Brief copied" : "Copy Calendar Brief"}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exportRows.length === 0}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleExportCalendarCsv();
                    }}
                    className="spark-row-overflow-item disabled:opacity-45"
                  >
                    <Download size={13} strokeWidth={1.85} aria-hidden />
                    <span>Export CSV</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Grid + optional admin Coverage rail */}
        <TerritoryScopeBadge
          scope={scope}
          onResetToNational={() => setMode("national")}
        />
        <div
          className={
            coverageRailOpen
              ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_304px] gap-5 items-start"
              : "min-w-0"
          }
        >
          <div className="min-w-0">
            {effectiveView === "by_ba" ? (
              <>
                <div className="spark-card overflow-hidden">
                  {calendarFilterSubBar}
                  <div className="[&>.spark-card]:border-0 [&>.spark-card]:shadow-none [&>.spark-card]:rounded-none">
                    <Suspense fallback={<CalendarGridSkeleton />}>
                      <CalendarByBaGrid
                        days={byBaWeekDays}
                        data={filteredStaffingData}
                        loading={staffingLoading}
                        filtersActive={filtersActive}
                        onAssignOpenShift={handleAssignOpenShift}
                        onOpenBaProfile={(uuid, name) =>
                          setBaProfileTarget({ uuid, name, autoOpenDm: false })
                        }
                        onOpenShift={handleOpenExternalShift}
                        onScheduleSlot={(day) => navigate(buildScheduleHref(day))}
                        onRetry={() => setRefreshKey((k) => k + 1)}
                      />
                    </Suspense>
                  </div>
                </div>
                {peekUuid !== null ? (
                  <Suspense fallback={null}>
                    <EventQuickPeekSheet
                      open={peekUuid !== null}
                      onOpenChange={(next) => {
                        if (!next) setPeekUuid(null);
                      }}
                      shift={null}
                      eventUuid={peekUuid}
                      index={byBaPeekIndex >= 0 ? byBaPeekIndex : 0}
                      total={orderedByBaShiftUuids.length}
                      onStep={handleStepByBaPeek}
                      onNudgeBa={
                        !isClient
                          ? (uuid, name) =>
                              setBaProfileTarget({ uuid, name, autoOpenDm: true })
                          : undefined
                      }
                      onAssignBa={
                        !isClient
                          ? (detail: EventPeekDetail) => {
                              setPeekUuid(null);
                              setAssignTarget(detail);
                            }
                          : undefined
                      }
                    />
                  </Suspense>
                ) : null}
              </>
            ) : (
              <Suspense fallback={<CalendarGridSkeleton />}>
                <SparkCalendarInner
                  anchor={anchor}
                  view={effectiveView}
                  agendaMode={agendaMode}
                  searchQuery={searchQuery}
                  unstaffedOnly={!isClient && unstaffedOnly}
                  refreshKey={refreshKey}
                  peekUuid={peekUuid}
                  coverageRailOpen={coverageRailOpen}
                  staffingData={staffingData}
                  headerBar={calendarFilterSubBar}
                  onPeekUuidChange={setPeekUuid}
                  onAssignTarget={setAssignTarget}
                  onOpenBaProfile={setBaProfileTarget}
                  onBumpRefresh={() => setRefreshKey((k) => k + 1)}
                  onVisibleShiftsChange={setVisibleGridShifts}
                  onSelectDay={(d) => {
                    setAnchor(d);
                    setAgendaMode(false);
                    setView("day");
                  }}
                />
              </Suspense>
            )}
          </div>

          {coverageRailOpen ? (
            <div
              id="calendar-coverage-rail-slot"
              className="hidden lg:block min-w-0"
            >
              <Suspense fallback={<CalendarCoverageRailSkeleton />}>
                <CalendarCoverageRail
                  data={staffingData}
                  loading={staffingLoading}
                  anchorDate={anchor}
                  onAssignCover={handleAssignCoverRequest}
                  onOpenShift={handleOpenExternalShift}
                  onClose={() => {
                    setCoverageRailPref("closed");
                    writeCoverageRailPref("closed");
                  }}
                />
              </Suspense>
            </div>
          ) : null}
        </div>

        {!isClient && assignTarget ? (
          <Suspense fallback={null}>
            <InviteBAModal
              eventId={assignTarget.id}
              eventDate={assignTarget.date}
              eventAddress={assignTarget.address}
              onClose={() => setAssignTarget(null)}
              onInvited={() => {
                invalidateEventPeekCache(assignTarget.uuid);
                setRefreshKey((k) => k + 1);
              }}
            />
          </Suspense>
        ) : null}

        {!isClient && baProfileTarget ? (
          <Suspense fallback={null}>
            <BAProfileModal
              ambassadorUuid={baProfileTarget.uuid}
              fallbackName={baProfileTarget.name}
              autoOpenDm={baProfileTarget.autoOpenDm}
              onClose={() => setBaProfileTarget(null)}
            />
          </Suspense>
        ) : null}

        {/* Quiet borderless inline dot-legend footer */}
        <footer
          aria-label="Calendar legend"
          className="flex items-center gap-x-4 gap-y-1.5 px-1 flex-wrap text-xs"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {(
            [
              { label: "Retail", color: KIND_COLOR.retail },
              { label: "On-prem", color: KIND_COLOR.onprem },
              { label: "Event", color: KIND_COLOR.event },
            ] as const
          ).map((k) => (
            <span key={k.label} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ background: k.color }}
              />
              <span>{k.label}</span>
            </span>
          ))}
          {!isClient ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="spark-live-clock-dot" aria-hidden />
                <span>Checked in</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="w-2 h-2 rounded-full inline-block shrink-0"
                  style={{
                    border: "1.5px dashed var(--spark-orange)",
                  }}
                />
                <span>Open / Unstaffed</span>
              </span>
            </>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <Check
              size={11}
              strokeWidth={2.2}
              style={{ color: "var(--spark-ok-ink, var(--spark-text-secondary))" }}
              aria-hidden
            />
            <span>Recap filed</span>
          </span>
        </footer>

        <CalendarSubscribeModal
          open={subscribeOpen}
          onClose={() => setSubscribeOpen(false)}
          tenantId={tenantId ? String(tenantId) : null}
        />
      </div>
    </Layout>
  );
}
