import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRelayEnvironment } from "react-relay/hooks";
import { X } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import {
  buildQuickEditStatusOptions,
  computePopoverPosition,
  type AnchorRectLike,
} from "./trackerKeyboardNav";
import {
  submitTrackerQuickEdit,
  type TrackerQuickEditPatch,
  type TrackerQuickEditRow,
} from "./trackerQuickEditSubmit";

export interface TrackerQuickEditPopoverProps {
  row: TrackerQuickEditRow;
  anchorRect: AnchorRectLike;
  anchorEl?: HTMLElement | null;
  onClose: () => void;
  onPatched: (uuid: string, patch: TrackerQuickEditPatch) => void;
  formatDateLabel: (ymd: string) => string;
}

export const TrackerQuickEditPopover: React.FC<TrackerQuickEditPopoverProps> = ({
  row,
  anchorRect,
  anchorEl,
  onClose,
  onPatched,
  formatDateLabel,
}) => {
  const environment = useRelayEnvironment();
  const { tenantId } = useAuthStore();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const initialDate = row.date ? row.date.slice(0, 10) : "";
  const initialStart = row.startTime || "11:00";
  const initialEnd = row.endTime || "15:00";
  const initialStatus = (row.statusSlug || "pending").toLowerCase();

  const [date, setDate] = useState(initialDate);
  const [startTime, setStartTime] = useState(initialStart);
  const [endTime, setEndTime] = useState(initialEnd);
  const [status, setStatus] = useState(initialStatus);
  const [declineReason, setDeclineReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusOptions = useMemo(
    () => buildQuickEditStatusOptions(initialStatus),
    [initialStatus],
  );

  const pos = useMemo(() => {
    const vp =
      typeof window !== "undefined"
        ? { width: window.innerWidth, height: window.innerHeight }
        : { width: 1280, height: 800 };
    return computePopoverPosition(
      anchorRect,
      { width: 312, height: status === "declined" ? 368 : 316 },
      vp,
    );
  }, [anchorRect, status]);

  useEffect(() => {
    dateInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        if (
          typeof document !== "undefined" &&
          document.querySelector('[data-spark-command-palette-open="true"]')
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: PointerEvent | MouseEvent) => {
      if (saving) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl && anchorEl.contains(target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [onClose, anchorEl, saving]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);
    try {
      const result = await submitTrackerQuickEdit({
        environment,
        tenantId,
        row,
        draft: { date, startTime, endTime, status, declineReason },
        formatDateLabel,
        onPatched,
      });
      if (result.ok) {
        onClose();
      } else if (result.error) {
        setError(result.error);
      }
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Quick edit ${row.venue}`}
      className="spark-quick-edit-popover"
      style={{ top: pos.top, left: pos.left }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p
            className="mono text-[10px] tracking-[0.14em]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            QUICK EDIT
          </p>
          <p
            className="text-xs font-semibold truncate mt-0.5"
            style={{ color: "var(--spark-text)" }}
          >
            {row.venue}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label="Close quick edit"
          className="w-6 h-6 rounded-md grid place-items-center transition hover:opacity-80 disabled:opacity-40"
          style={{
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-meta)",
            background: "transparent",
          }}
        >
          <X size={13} strokeWidth={1.75} />
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
        <label className="flex flex-col gap-1">
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Date
          </span>
          <input
            ref={dateInputRef}
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setError(null);
            }}
            className="spark-quick-edit-field"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Start time
            </span>
            <input
              type="time"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setError(null);
              }}
              className="spark-quick-edit-field"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              End time
            </span>
            <input
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setError(null);
              }}
              className="spark-quick-edit-field"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Status
          </span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setError(null);
            }}
            className="spark-quick-edit-field"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {status === "declined" ? (
          <label className="flex flex-col gap-1">
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Decline reason (optional)
            </span>
            <input
              type="text"
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Optional note for requester"
              className="spark-quick-edit-field"
            />
          </label>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="text-xs rounded-lg px-2.5 py-1.5"
            style={{
              color: "var(--spark-flag-ink, var(--spark-orange))",
              background: "rgba(210, 72, 27, 0.08)",
              border: "1px solid rgba(210, 72, 27, 0.25)",
            }}
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
              background: "transparent",
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(content, document.body);
  }
  return content;
};

export default TrackerQuickEditPopover;
