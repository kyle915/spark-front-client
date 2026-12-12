import { useMemo, useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import {
  byPersonRows,
  staffingFooter,
  type BoardShiftLike,
} from "./staffingByPerson";
import {
  detectBoardConflictsByAmbassador,
  type BaScheduleConflictResult,
} from "@/components/pages/calendar/baConflictHelpers";

/**
 * The week by person: "Needs someone" on top, then one row per ambassador,
 * each shift a card with its venue and hours. Tapping a card opens the same
 * assign sheet the by-venue grid uses.
 */

const SHOWN_PER_CELL = 3;

const ymd = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export type RosterShiftLike = BoardShiftLike & {
  readonly eventName?: string | null;
  readonly store?: string | null;
  readonly address?: string | null;
  readonly startTime?: string | null;
  readonly endTime?: string | null;
  readonly startLocal?: string | null;
  readonly endLocal?: string | null;
};

type Props<T extends RosterShiftLike> = {
  days: ReadonlyArray<Date>;
  shifts: ReadonlyArray<T>;
  showBrand: boolean;
  venueOf: (shift: T) => string;
  hoursOf: (shift: T) => string;
  onOpen: (shift: T) => void;
  /** Optional precomputed per-BA conflict/OT map from parent board scope. */
  conflictsByBa?: ReadonlyMap<string, BaScheduleConflictResult>;
};

export function StaffingRoster<T extends RosterShiftLike>({
  days,
  shifts,
  showBrand,
  venueOf,
  hoursOf,
  onOpen,
  conflictsByBa,
}: Props<T>) {
  const { rows, counts } = useMemo(() => byPersonRows(shifts), [shifts]);
  const computedConflicts = useMemo(
    () =>
      conflictsByBa ?? detectBoardConflictsByAmbassador(shifts).byAmbassadorUuid,
    [conflictsByBa, shifts],
  );
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <>
      <div className="overflow-x-auto">
        <div className="spark-roster" role="table" aria-label="Shifts this week by person">
          <div className="spark-roster-row spark-roster-head" role="row">
            <div className="spark-roster-who" role="columnheader">
              Person
            </div>
            {days.map((d) => (
              <div key={ymd(d)} className="spark-roster-day" role="columnheader">
                {d.toLocaleDateString(undefined, { weekday: "short" })}{" "}
                {d.toLocaleDateString(undefined, { month: "numeric", day: "numeric" })}
              </div>
            ))}
          </div>

          {rows.map((row) => {
            const baConflict = !row.unassigned
              ? computedConflicts.get(row.key)
              : undefined;
            return (
              <div key={row.key} className="spark-roster-row" role="row">
                <div className="spark-roster-who" role="rowheader">
                  <p className={`spark-roster-name${row.unassigned ? " is-flagged" : ""}`}>
                    {row.name}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="spark-roster-sub tab-num">
                      {row.total} {row.total === 1 ? "shift" : "shifts"}
                      {baConflict && baConflict.visibleWeeklyHours > 0
                        ? ` · ${baConflict.visibleWeeklyHours.toFixed(1)}h`
                        : ""}
                    </p>
                    {baConflict?.isOvertime ? (
                      <span
                        data-testid="roster-overtime-badge"
                        title={`${baConflict.totalCombinedWeeklyHours.toFixed(1)}h scheduled this week (40h+ OT)`}
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-semibold tab-num"
                        style={{
                          background: "var(--spark-warn-bg)",
                          color: "var(--spark-warn-badge-ink)",
                          border: "1px solid var(--spark-warn-border)",
                        }}
                      >
                        {baConflict.totalCombinedWeeklyHours.toFixed(1)}h OT
                      </span>
                    ) : null}
                  </div>
                  {baConflict?.hasConflict ? (
                    <div className="flex items-center gap-1 flex-wrap mt-1">
                      {baConflict.hasOverlap ? (
                        <span
                          data-testid="roster-conflict-badge"
                          title={baConflict.summaryTooltip || "Double-booked shift conflict"}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                          style={{
                            background: "var(--spark-badge-alert-bg)",
                            color: "var(--spark-badge-alert-ink)",
                          }}
                        >
                          <AlertTriangle size={10} strokeWidth={2.2} aria-hidden />
                          <span>
                            {baConflict.overlapCount > 1
                              ? `${baConflict.overlapCount} conflicts`
                              : "Conflict"}
                          </span>
                        </span>
                      ) : null}
                      {baConflict.hasTightTurnaround ? (
                        <span
                          data-testid="roster-tight-gap-badge"
                          title={baConflict.summaryTooltip || "Tight turnaround (<30m)"}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                          style={{
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-badge-ink)",
                            border: "1px solid var(--spark-warn-border)",
                          }}
                        >
                          <Clock size={10} strokeWidth={2} aria-hidden />
                          <span>&lt;30m gap</span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {days.map((d) => {
                  const day = ymd(d);
                  const cellKey = `${row.key}|${day}`;
                  const all = row.byDay.get(day) ?? [];
                  const open = expanded.has(cellKey);
                  const shown = open ? all : all.slice(0, SHOWN_PER_CELL);
                  return (
                    <div key={day} className="spark-roster-cell" role="cell">
                      {shown.map((s) => {
                        const hours = hoursOf(s);
                        const pending = row.pending.has(s.eventUuid);
                        const shiftConflicts =
                          baConflict?.byShiftId.get(s.eventUuid) ?? [];
                        const hasOverlap = shiftConflicts.some(
                          (c) => c.kind === "overlap",
                        );
                        const hasTightGap = shiftConflicts.some(
                          (c) => c.kind === "tight_turnaround",
                        );
                        const conflictTip = shiftConflicts
                          .map((c) => c.summary)
                          .join(" · ");
                        return (
                          <button
                            key={s.eventUuid}
                            type="button"
                            onClick={() => onOpen(s)}
                            className={`spark-shiftcard${row.unassigned ? " is-open" : ""}`}
                            style={
                              hasOverlap
                                ? {
                                    borderLeft: "3px solid var(--spark-badge-alert-bg)",
                                    borderColor: "var(--spark-danger-border)",
                                  }
                                : hasTightGap
                                  ? {
                                      borderLeft: "3px solid var(--spark-warn-ink)",
                                      borderColor: "var(--spark-warn-border)",
                                    }
                                  : undefined
                            }
                            title={
                              conflictTip ||
                              (row.unassigned
                                ? "Assign someone to this shift"
                                : "Open this shift")
                            }
                          >
                            <span className="spark-shiftcard-venue">{venueOf(s)}</span>
                            {hours ? <span className="spark-shiftcard-meta">{hours}</span> : null}
                            {showBrand && s.brandName ? (
                              <span className="spark-shiftcard-meta">{s.brandName}</span>
                            ) : null}
                            {pending ? (
                              <span className="spark-shiftcard-meta is-flagged">
                                Waiting for approval
                              </span>
                            ) : null}
                            {hasOverlap || hasTightGap ? (
                              <span className="inline-flex items-center gap-1 flex-wrap mt-0.5">
                                {hasOverlap ? (
                                  <span
                                    data-testid="roster-shift-conflict-badge"
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded mono text-[8.5px] font-semibold"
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
                                    data-testid="roster-shift-tight-gap-badge"
                                    className="inline-flex items-center px-1.5 py-0.5 rounded mono text-[8.5px] font-semibold"
                                    style={{
                                      background: "var(--spark-warn-bg)",
                                      color: "var(--spark-warn-badge-ink)",
                                      border: "1px solid var(--spark-warn-border)",
                                    }}
                                  >
                                    &lt;30m gap
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {all.length > SHOWN_PER_CELL ? (
                        <button
                          type="button"
                          className="spark-roster-more"
                          onClick={() => toggle(cellKey)}
                          aria-expanded={open}
                        >
                          {open ? "Show fewer" : `${all.length - SHOWN_PER_CELL} more`}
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
      <p className="spark-roster-foot">{staffingFooter(counts)}</p>
    </>
  );
}

export default StaffingRoster;
