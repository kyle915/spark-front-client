import { useCallback, useEffect, useState } from "react";
import { useMutation } from "react-relay/hooks";
import {
  AdminManualClockInMutation,
  AdminManualClockOutMutation,
  AdminEditPunchMutation,
} from "@/api/mutations/AdminAttendanceMutations";
import type { AdminAttendanceMutationsClockInMutation as ClockInType } from "@api/mutations/__generated__/AdminAttendanceMutationsClockInMutation.graphql";
import type { AdminAttendanceMutationsClockOutMutation as ClockOutType } from "@api/mutations/__generated__/AdminAttendanceMutationsClockOutMutation.graphql";
import type { AdminAttendanceMutationsEditPunchMutation as EditType } from "@api/mutations/__generated__/AdminAttendanceMutationsEditPunchMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { instantToZoneInput, zoneInputToIso, zoneShortName } from "@/utils/venueDay";

/**
 * Compact ops controls for TIME CLOCK / Attendance — manual clock-in,
 * clock-out of open punches, and edit punch times when a BA's check-in fails.
 */

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Extract an explicit UTC offset in minutes from an ISO-8601 timestamp suffix
 * (`Z` -> 0, `-05:00` -> -300, `+0530` -> +330). Returns null for naive stamps.
 */
function extractIsoUtcOffsetMinutes(
  iso: string | null | undefined,
): number | null {
  if (!iso) return null;
  const trimmed = String(iso).trim();
  if (/[zZ]$/.test(trimmed)) return 0;
  const match = trimmed.match(/([+-])(\d{2}):?(\d{2})$/);
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const mins = Number(match[3]);
  if (hours > 14 || mins >= 60) return null;
  const total = sign * (hours * 60 + mins);
  return total === 0 ? 0 : total;
}

/**
 * Derive a venue UTC offset in minutes from `localIso` (explicit `±HH:MM`/`Z`
 * suffix, or naive wall-clock ISO paired with its UTC `instantIso`).
 */
function resolveVenueUtcOffsetMinutes(
  localIso: string | null | undefined,
  instantIso?: string | null,
): number | null {
  const explicit = extractIsoUtcOffsetMinutes(localIso);
  if (explicit !== null) return explicit;
  if (!localIso || !instantIso) return null;
  const wallMatch = String(localIso)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!wallMatch) return null;
  const trimmedInstant = String(instantIso).trim();
  if (!/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmedInstant)) return null;
  const instantMs = Date.parse(trimmedInstant);
  if (Number.isNaN(instantMs)) return null;
  const wallAsUtcMs = Date.UTC(
    Number(wallMatch[1]),
    Number(wallMatch[2]) - 1,
    Number(wallMatch[3]),
    Number(wallMatch[4]),
    Number(wallMatch[5]),
    Number(wallMatch[6] ?? "0"),
  );
  const diffMinutes = Math.round((wallAsUtcMs - instantMs) / 60_000);
  if (diffMinutes < -720 || diffMinutes > 840 || diffMinutes % 15 !== 0) {
    return null;
  }
  return diffMinutes === 0 ? 0 : diffMinutes;
}

function formatUtcOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${pad2(m)}`;
}

function instantToOffsetInput(
  iso: string | null | undefined,
  offsetMinutes: number,
): string {
  const parsed = iso ? new Date(iso) : new Date();
  const src = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const shifted = new Date(src.getTime() + offsetMinutes * 60_000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}T${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

function offsetInputToIso(
  local: string,
  offsetMinutes: number,
): string | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const wallUtcMs = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] ?? "0"),
  );
  return new Date(wallUtcMs - offsetMinutes * 60_000).toISOString();
}

type Mode = "in" | "out" | "edit_in" | "edit_out" | null;

type Props = {
  eventUuid: string;
  ambassadorUuid: string;
  /** Live-board status when present; omit on Attendance table. */
  status?: string | null;
  clockInAt?: string | null;
  clockOutAt?: string | null;
  clockInAttendanceUuid?: string | null;
  clockOutAttendanceUuid?: string | null;
  /**
   * The venue's IANA zone. When set, times are shown and typed on the
   * venue's clock, so a Pacific admin fixing an East Coast clock-out types
   * the time the BA left. Without it, falls back to `utcOffsetMinutes` /
   * `referenceLocalIso` or finally the browser's clock.
   */
  timeZone?: string | null;
  /** Venue-local ISO string (e.g. `s.startLocal`) to align edits to venue time. */
  referenceLocalIso?: string | null;
  /** Optional UTC instant paired with a naive `referenceLocalIso` (e.g. `s.startTime`). */
  referenceInstantIso?: string | null;
  /** Optional explicit venue UTC offset in minutes (e.g. -300 for UTC-5). */
  utcOffsetMinutes?: number | null;
  /** Optional controlled edit trigger (e.g. opened from row overflow menu). */
  externalEditKind?: "in" | "out" | null;
  /** Called whenever the punch editor closes (Cancel or after saving). */
  onCancelEdit?: () => void;
  onDone?: () => void;
};

const btnStyle: React.CSSProperties = {
  fontSize: 10,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  padding: "3px 8px",
  borderRadius: 6,
  border: "1px solid var(--spark-border)",
  background: "transparent",
  color: "var(--spark-text-secondary)",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const AdminPunchControls: React.FC<Props> = ({
  eventUuid,
  ambassadorUuid,
  status,
  clockInAt,
  clockOutAt,
  clockInAttendanceUuid,
  clockOutAttendanceUuid,
  timeZone,
  referenceLocalIso,
  referenceInstantIso,
  utcOffsetMinutes,
  externalEditKind,
  onCancelEdit,
  onDone,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [mode, setMode] = useState<Mode>(null);
  const [clockTime, setClockTime] = useState("");
  const [note, setNote] = useState("");

  const effectiveOffsetMinutes =
    typeof utcOffsetMinutes === "number" && Number.isFinite(utcOffsetMinutes)
      ? utcOffsetMinutes
      : resolveVenueUtcOffsetMinutes(referenceLocalIso, referenceInstantIso);
  const venueZoneBadge = timeZone
    ? zoneShortName(timeZone)
    : effectiveOffsetMinutes !== null
      ? formatUtcOffsetLabel(effectiveOffsetMinutes)
      : "";

  const [commitIn, inFlight] = useMutation<ClockInType>(AdminManualClockInMutation);
  const [commitOut, outFlight] = useMutation<ClockOutType>(
    AdminManualClockOutMutation,
  );
  const [commitEdit, editFlight] = useMutation<EditType>(AdminEditPunchMutation);
  const busy = inFlight || outFlight || editFlight;

  const open = useCallback(
    (m: Mode) => {
      const seed =
        m === "edit_in" ? clockInAt : m === "edit_out" ? clockOutAt : null;
      if (timeZone) {
        setClockTime(instantToZoneInput(seed, timeZone));
      } else if (effectiveOffsetMinutes !== null) {
        setClockTime(instantToOffsetInput(seed, effectiveOffsetMinutes));
      } else {
        setClockTime(instantToZoneInput(seed, null));
      }
      setNote("");
      setMode(m);
    },
    [clockInAt, clockOutAt, timeZone, effectiveOffsetMinutes],
  );

  useEffect(() => {
    if (externalEditKind === "in" && clockInAt) {
      open("edit_in");
    } else if (externalEditKind === "out" && clockOutAt) {
      open("edit_out");
    } else if (externalEditKind === null) {
      setMode((prev) =>
        prev === "edit_in" || prev === "edit_out" ? null : prev,
      );
    }
  }, [externalEditKind, clockInAt, clockOutAt, open]);

  const close = () => {
    setMode(null);
    setNote("");
    onCancelEdit?.();
  };

  const finish = (ok: boolean, message: string) => {
    showAlert(message || (ok ? "Done." : "Failed."), ok ? "success" : "error");
    if (ok) {
      close();
      onDone?.();
    }
  };

  const submit = () => {
    if (!mode || busy) return;
    const iso = timeZone
      ? zoneInputToIso(clockTime, timeZone)
      : effectiveOffsetMinutes !== null
        ? offsetInputToIso(clockTime, effectiveOffsetMinutes)
        : zoneInputToIso(clockTime, null);
    if (!iso || Number.isNaN(Date.parse(iso))) {
      showAlert("Enter a valid date/time.", "error");
      return;
    }

    if (mode === "in") {
      commitIn({
        variables: {
          input: {
            eventUuid,
            ambassadorUuid,
            clockTime: iso,
            note: note.trim() || null,
          },
        },
        onCompleted: (r) =>
          finish(
            !!r.adminManualClockIn?.success,
            r.adminManualClockIn?.message || "",
          ),
        onError: (e) => showAlert(e.message, "error"),
      });
      return;
    }

    if (mode === "out") {
      commitOut({
        variables: {
          input: {
            eventUuid,
            ambassadorUuid,
            clockTime: iso,
            note: note.trim() || null,
          },
        },
        onCompleted: (r) =>
          finish(
            !!r.adminManualClockOut?.success,
            r.adminManualClockOut?.message || "",
          ),
        onError: (e) => showAlert(e.message, "error"),
      });
      return;
    }

    const kind = mode === "edit_in" ? "clock_in" : "clock_out";
    const attendanceUuid =
      mode === "edit_in" ? clockInAttendanceUuid : clockOutAttendanceUuid;
    commitEdit({
      variables: {
        input: {
          clockTime: iso,
          note: note.trim() || null,
          ...(attendanceUuid
            ? { attendanceUuid }
            : { eventUuid, ambassadorUuid, kind }),
        },
      },
      onCompleted: (r) =>
        finish(!!r.adminEditPunch?.success, r.adminEditPunch?.message || ""),
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  // Live board uses status; Attendance table uses punch presence.
  const showClockIn =
    status != null
      ? ["awaiting", "upcoming", "no_show", "missed", "clocked_out"].includes(
          status,
        )
      : !clockInAt;
  const showClockOut =
    status != null ? status === "clocked_in" : !!clockInAt && !clockOutAt;
  const showEditIn = !!clockInAt;
  const showEditOut = !!clockOutAt;

  if (mode) {
    const title =
      mode === "in"
        ? "Check in"
        : mode === "out"
          ? "Check out"
          : mode === "edit_in"
            ? "Edit check-in"
            : "Edit check-out";
    return (
      <div
        className="flex flex-col gap-1.5 mt-1"
        style={{
          minWidth: 220,
          padding: 8,
          borderRadius: 8,
          border: "1px solid var(--spark-border)",
          background: "var(--spark-surface-2)",
          boxShadow: "var(--spark-elev-1)",
        }}
      >
        <span
          className="mono text-[11px]"
          style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
        >
          {title.toUpperCase()}
          {venueZoneBadge ? ` · ${venueZoneBadge} (venue time)` : ""}
        </span>
        <input
          type="datetime-local"
          value={clockTime}
          onChange={(e) => setClockTime(e.target.value)}
          className="text-xs px-2.5 py-1 rounded-[8px]"
          style={{
            minHeight: 32,
            background: "var(--spark-field-bg, var(--spark-surface))",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          className="text-xs px-2.5 py-1 rounded-[8px]"
          style={{
            minHeight: 32,
            background: "var(--spark-field-bg, var(--spark-surface))",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            style={{
              ...btnStyle,
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "none",
              fontWeight: 600,
            }}
          >
            {busy ? "…" : "Save"}
          </button>
          <button type="button" disabled={busy} onClick={close} style={btnStyle}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {showClockIn && (
        <button type="button" style={btnStyle} onClick={() => open("in")}>
          Check in
        </button>
      )}
      {showClockOut && (
        <button type="button" style={btnStyle} onClick={() => open("out")}>
          Check out
        </button>
      )}
      {showEditIn && (
        <button type="button" style={btnStyle} onClick={() => open("edit_in")}>
          Edit in
        </button>
      )}
      {showEditOut && (
        <button type="button" style={btnStyle} onClick={() => open("edit_out")}>
          Edit out
        </button>
      )}
    </div>
  );
};

export default AdminPunchControls;
