import { Fragment, Suspense, useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link } from "react-router";
import { Pencil, X } from "lucide-react";
import { PayrollTimesheetShiftsQuery } from "@/api/queries/PayrollTimesheetShiftsQuery";
import type { PayrollTimesheetShiftsQuery as ShiftsQueryType } from "@api/queries/__generated__/PayrollTimesheetShiftsQuery.graphql";
import {
  PAYROLL_RATE_PRESETS,
  SetShiftPayrollRateMutation,
  commitShiftPayrollRate,
  formatHourlyRateLabel,
  formatHourlyRateNumber,
} from "@/api/mutations/SetShiftPayrollRateMutation";
import type { SetShiftPayrollRateMutation as SetShiftPayrollRateMutationType } from "@api/mutations/__generated__/SetShiftPayrollRateMutation.graphql";
import AdminPunchControls from "@/components/staffing/AdminPunchControls";
import GeofenceBadge from "@/components/staffing/GeofenceBadge";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useAlertStore } from "@/store/alertStore";
import { fmtTimeInZone, zoneShortName } from "@/utils/venueDay";
import { ShiftFlagChip, ShiftFlagList } from "./HoursCheck";
import type { HoursShift } from "./hoursCheckData";

// Punch times on the venue's clock: a 9 PM Eastern clock-out reads 9 PM for a
// Pacific admin too.
const fmtTime = (iso: string | null | undefined, timeZone: string | null | undefined) =>
  fmtTimeInZone(iso, timeZone);
const fmtDay = (ymd: string | null | undefined) => {
  if (!ymd) return "—";
  const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? ymd
    : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};
/** "ET" after a venue time, so nobody reads it as their own clock. */
const ZoneTag: React.FC<{ iso: string | null | undefined; timeZone: string | null | undefined }> = ({
  iso,
  timeZone,
}) =>
  iso && timeZone ? (
    <span style={{ color: "var(--spark-text-meta)" }}>
      {" "}
      {zoneShortName(timeZone, new Date(iso))}
    </span>
  ) : null;

const money = (v: number | null | undefined) =>
  typeof v === "number" ? `$${v.toFixed(2)}` : "—";

export interface ShiftRateEditorCellProps {
  eventUuid: string;
  ambassadorUuid: string;
  rate: number | null | undefined;
  onRateSaved: () => void;
  /** Optional initial open state for deterministic rendering tests. */
  initialOpen?: boolean;
}

const POPOVER_WIDTH = 228;
const POPOVER_EST_HEIGHT = 156;

export const ShiftRateEditorCell: React.FC<ShiftRateEditorCellProps> = ({
  eventUuid,
  ambassadorUuid,
  rate,
  onRateSaved,
  initialOpen = false,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitRate, inFlight] = useMutation<SetShiftPayrollRateMutationType>(
    SetShiftPayrollRateMutation,
  );
  const [open, setOpen] = useState(initialOpen);
  const [draft, setDraft] = useState(() =>
    typeof rate === "number" && rate > 0 ? formatHourlyRateNumber(rate) : "",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const hasRate = typeof rate === "number" && Number.isFinite(rate) && rate > 0;

  const closePopover = useCallback(() => {
    setOpen(false);
    setErrorMsg(null);
  }, []);

  useDismissableLayer(open, closePopover, popoverRef, {
    priority: LAYER_PRIORITY.POPOVER,
    ignoreRefs: [triggerRef],
    saving: inFlight,
  });

  const openPopover = () => {
    if (open) {
      closePopover();
      return;
    }
    setDraft(hasRate ? formatHourlyRateNumber(rate) : "");
    setErrorMsg(null);
    const btn = triggerRef.current;
    if (btn && typeof window !== "undefined") {
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < POPOVER_EST_HEIGHT && rect.top > POPOVER_EST_HEIGHT
          ? Math.max(8, rect.top - POPOVER_EST_HEIGHT - 6)
          : rect.bottom + 6;
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 12),
      );
      setCoords({ top, left });
    } else {
      setCoords(null);
    }
    setOpen(true);
  };

  const submitRate = (rawValue: string | number) => {
    if (inFlight) return;
    setErrorMsg(null);
    commitShiftPayrollRate({
      rawValue,
      eventUuid,
      ambassadorUuid,
      commit: commitRate,
      onSuccess: (appliedRate) => {
        closePopover();
        showAlert(
          `Saved ${formatHourlyRateLabel(appliedRate)} for shift`,
          "success",
        );
        onRateSaved();
      },
      onError: (msg) => {
        setErrorMsg(msg);
        showAlert(msg, "error");
      },
    });
  };

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Edit shift hourly rate"
      data-testid="payroll-rate-popover"
      className="rounded-[10px] p-2.5 space-y-2"
      style={{
        position: coords ? "fixed" : "absolute",
        top: coords ? coords.top : "calc(100% + 4px)",
        left: coords ? coords.left : 0,
        zIndex: 60,
        width: POPOVER_WIDTH,
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2)",
        color: "var(--spark-text)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[11px] font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          Shift hourly rate
        </span>
        <button
          type="button"
          disabled={inFlight}
          onClick={closePopover}
          aria-label="Close rate editor"
          className="inline-flex items-center justify-center w-5 h-5 rounded bg-transparent border-0 cursor-pointer disabled:opacity-50"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <X size={12} strokeWidth={2} aria-hidden />
        </button>
      </div>

      <div
        className="grid grid-cols-4 gap-1"
        role="group"
        aria-label="Quick hourly rate presets"
      >
        {PAYROLL_RATE_PRESETS.map((preset) => {
          const isCurrent = hasRate && Math.abs(rate - preset) < 0.005;
          return (
            <button
              key={preset}
              type="button"
              disabled={inFlight}
              data-testid={`payroll-rate-preset-${preset}`}
              onClick={() => {
                setDraft(String(preset));
                submitRate(preset);
              }}
              className="px-1.5 py-1 rounded-[6px] text-xs font-semibold tab-num cursor-pointer transition disabled:opacity-50"
              style={
                isCurrent
                  ? {
                      background: "var(--spark-lime)",
                      color: "var(--spark-on-accent)",
                      border: "1px solid var(--spark-lime)",
                    }
                  : {
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text)",
                      border: "1px solid var(--spark-border)",
                    }
              }
            >
              ${preset}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5">
        <div
          className="flex items-center flex-1 rounded-[8px] px-2"
          style={{
            minHeight: 32,
            background: "var(--spark-field-bg, var(--spark-surface-2))",
            border: "1px solid var(--spark-border)",
          }}
        >
          <span
            className="text-xs select-none mr-1"
            style={{ color: "var(--spark-text-meta)" }}
          >
            $
          </span>
          <input
            type="number"
            min="0.01"
            max="500"
            step="0.5"
            inputMode="decimal"
            autoFocus
            disabled={inFlight}
            aria-label="Hourly rate in dollars"
            data-testid="payroll-rate-input"
            value={draft}
            placeholder="30"
            onChange={(e) => {
              setDraft(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitRate(draft);
              } else if (e.key === "Escape") {
                e.preventDefault();
                closePopover();
              }
            }}
            className="w-full bg-transparent border-0 outline-none text-xs tab-num py-1"
            style={{ color: "var(--spark-text)" }}
          />
          <span
            className="text-[11px] select-none ml-1"
            style={{ color: "var(--spark-text-meta)" }}
          >
            /hr
          </span>
        </div>
        <button
          type="button"
          disabled={inFlight}
          data-testid="payroll-rate-save-btn"
          onClick={() => submitRate(draft)}
          className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
          style={{
            minHeight: 32,
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
            border: "none",
          }}
        >
          {inFlight ? "…" : "Save"}
        </button>
      </div>

      {errorMsg ? (
        <p
          role="alert"
          className="text-[11px] m-0 leading-snug"
          style={{ color: "var(--spark-orange)" }}
        >
          {errorMsg}
        </p>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        data-testid="payroll-shift-rate-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          hasRate
            ? `Edit hourly rate (${formatHourlyRateLabel(rate)})`
            : "Set hourly rate for shift"
        }
        title={
          hasRate
            ? `Click to edit rate (${formatHourlyRateLabel(rate)})`
            : "No rate set — click to set hourly rate"
        }
        onClick={openPopover}
        className={
          hasRate
            ? "group/rate inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-sm tab-num cursor-pointer transition hover:bg-[var(--spark-surface-2)] bg-transparent border-0"
            : "inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-xs font-semibold cursor-pointer transition hover:opacity-90"
        }
        style={
          hasRate
            ? { color: "var(--spark-text)" }
            : {
                border: "1px dashed var(--spark-orange)",
                color: "var(--spark-orange)",
                background: "rgba(239, 90, 42, 0.08)",
              }
        }
      >
        {hasRate ? (
          <>
            <span>{formatHourlyRateLabel(rate)}</span>
            <Pencil
              size={11}
              strokeWidth={1.85}
              className="opacity-35 group-hover/rate:opacity-100 transition-opacity"
              aria-hidden
            />
          </>
        ) : (
          <span>Set rate</span>
        )}
      </button>
      {popoverNode
        ? coords && typeof document !== "undefined"
          ? createPortal(popoverNode, document.body)
          : popoverNode
        : null}
    </div>
  );
};

type Props = {
  startDate: string;
  endDate: string;
  tenantId: string | null;
  ambassadorUuid: string;
  /** This BA's flagged shifts from the hours check (absent = none flagged). */
  hoursShifts?: readonly HoursShift[];
  /** Called after a punch edit or rate edit so the parent totals refetch. */
  onChanged: () => void;
  /** Optional explicit callback invoked after an inline shift rate save. */
  onRateSaved?: () => void;
};

const Body: React.FC<Props> = ({
  startDate,
  endDate,
  tenantId,
  ambassadorUuid,
  hoursShifts,
  onChanged,
  onRateSaved,
}) => {
  const [fetchKey, setFetchKey] = useState(0);
  const flagged = new Map((hoursShifts ?? []).map((h) => [h.eventUuid, h]));
  // Which shift's flags are open; shifts that still need a look start open.
  const [openFlags, setOpenFlags] = useState<Set<string>>(
    () => new Set((hoursShifts ?? []).filter((h) => h.needsLook).map((h) => h.eventUuid)),
  );
  const toggleFlags = (uuid: string) =>
    setOpenFlags((cur) => {
      const next = new Set(cur);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  const data = useLazyLoadQuery<ShiftsQueryType>(
    PayrollTimesheetShiftsQuery,
    { startDate, endDate, ambassadorUuid, tenantId: tenantId || null },
    { fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only", fetchKey },
  );
  const shifts = data.payrollTimesheetShifts ?? [];
  if (shifts.length === 0) {
    return (
      <p className="text-sm py-2" style={{ color: "var(--spark-text-meta)" }}>
        No approved shifts in this period.
      </p>
    );
  }
  const handleRateSaved = () => {
    setFetchKey((k) => k + 1);
    if (onRateSaved) onRateSaved();
    else onChanged();
  };
  return (
    <div className="spark-table-scroll">
    <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
      <thead className="spark-sticky-thead">
        <tr>
          {["Date", "Shift", "In", "Out", "Hours", "Rate", "Pay", "Check", ""].map((h) => (
            <th
              key={h}
              className="text-xs font-medium px-2 py-1.5 text-left"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shifts.map((s) => {
          const over =
            typeof s.hours === "number" &&
            typeof s.scheduledHours === "number" &&
            s.hours - s.scheduledHours > 1;
          const hs = flagged.get(s.eventUuid);
          const flagsOpen = !!hs && openFlags.has(s.eventUuid);
          return (
            <Fragment key={s.eventUuid}>
            <tr style={{ borderTop: "1px solid var(--spark-border)" }}>
              <td className="px-2 py-2 whitespace-nowrap">{fmtDay(s.date)}</td>
              <td className="px-2 py-2 min-w-0">
                <Link to={`/event/view/${s.eventUuid}`} className="underline">
                  {s.eventName || "Shift"}
                </Link>
                {s.tenantName ? (
                  <span style={{ color: "var(--spark-text-meta)" }}> · {s.tenantName}</span>
                ) : null}
                {s.address && !(s.eventName || "").includes(s.address) ? (
                  <div className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    Location: {s.address}
                  </div>
                ) : null}
              </td>
              <td className="px-2 py-2 whitespace-nowrap">
                {fmtTime(s.clockInAt, s.timeZone)}
                <ZoneTag iso={s.clockInAt} timeZone={s.timeZone} />
              </td>
              <td className="px-2 py-2 whitespace-nowrap">
                {s.onTheClock ? (
                  <span style={{ color: "var(--spark-orange)" }}>Still on the clock</span>
                ) : (
                  <>
                    {fmtTime(s.clockOutAt, s.timeZone)}
                    <ZoneTag iso={s.clockOutAt} timeZone={s.timeZone} />
                  </>
                )}
              </td>
              <td className="px-2 py-2 whitespace-nowrap">
                {typeof s.hours === "number" ? s.hours.toFixed(2) : "—"}
                {s.estimated ? (
                  <span
                    title="No clock-in/out pair — using the scheduled length"
                    style={{ color: "var(--spark-gold)" }}
                  >
                    {" "}
                    scheduled
                  </span>
                ) : over ? (
                  <span
                    title={`Scheduled for ${s.scheduledHours?.toFixed(2)} h`}
                    style={{ color: "var(--spark-orange)" }}
                  >
                    {" "}
                    over
                  </span>
                ) : null}
              </td>
              <td className="px-2 py-2 whitespace-nowrap">
                <ShiftRateEditorCell
                  eventUuid={s.eventUuid}
                  ambassadorUuid={ambassadorUuid}
                  rate={s.rate}
                  onRateSaved={handleRateSaved}
                />
              </td>
              <td className="px-2 py-2 whitespace-nowrap font-semibold">{money(s.pay)}</td>
              <td className="px-2 py-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <GeofenceBadge miles={s.geofenceMismatchMiles} compact />
                  <ShiftFlagChip shift={hs} open={flagsOpen} onToggle={() => toggleFlags(s.eventUuid)} />
                </div>
              </td>
              <td className="px-2 py-2">
                <AdminPunchControls
                  eventUuid={s.eventUuid}
                  ambassadorUuid={ambassadorUuid}
                  clockInAt={s.clockInAt}
                  clockOutAt={s.clockOutAt}
                  clockInAttendanceUuid={s.clockInAttendanceUuid}
                  clockOutAttendanceUuid={s.clockOutAttendanceUuid}
                  timeZone={s.timeZone}
                  onDone={() => {
                    setFetchKey((k) => k + 1);
                    onChanged();
                  }}
                />
              </td>
            </tr>
            {hs && flagsOpen ? (
              <tr>
                <td colSpan={9} className="px-2 pb-2">
                  <ShiftFlagList shift={hs} tenantId={tenantId || ""} onChanged={onChanged} />
                </td>
              </tr>
            ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
    </div>
  );
};

/** Expanded detail under a Timesheet row: every shift behind the total. */
export const TimesheetShiftRows: React.FC<Props> = (props) => (
  <div
    className="rounded-xl px-3 py-2 overflow-x-auto"
    style={{ background: "rgba(var(--spark-ink-rgb),0.03)", border: "1px solid var(--spark-border)" }}
  >
    <Suspense
      fallback={
        <p className="text-sm py-2" style={{ color: "var(--spark-text-meta)" }}>
          Loading shifts…
        </p>
      }
    >
      <Body {...props} />
    </Suspense>
  </div>
);

export default TimesheetShiftRows;
