import React, { useRef } from "react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

export interface TrackerDeclineModalProps {
  venue: string;
  dateLabel: string;
  reason: string;
  declining: boolean;
  onReasonChange: (reason: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

const TrackerDeclineModal: React.FC<TrackerDeclineModalProps> = ({
  venue,
  dateLabel,
  reason,
  declining,
  onReasonChange,
  onClose,
  onConfirm,
}) => {
  const declineDialogRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    true,
    () => {
      if (!declining) onClose();
    },
    declineDialogRef,
    { priority: LAYER_PRIORITY.TOP, saving: declining },
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{
        background: "rgba(0, 0, 0, 0.48)",
        backdropFilter: "blur(3px)",
      }}
    >
      <div
        ref={declineDialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tracker-decline-dialog-title"
        className="w-full max-w-md rounded-2xl p-5 space-y-4"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2, 0 20px 50px rgba(0,0,0,0.35))",
        }}
      >
        <div className="space-y-1">
          <h3
            id="tracker-decline-dialog-title"
            className="text-base font-bold"
            style={{ color: "var(--spark-text)" }}
          >
            Decline request?
          </h3>
          <p
            className="text-xs"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {venue} · {dateLabel}
          </p>
        </div>
        <div>
          <label
            htmlFor="tracker-decline-reason"
            className="block text-xs font-medium mb-1.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Reason for requestor (optional)
          </label>
          <textarea
            id="tracker-decline-reason"
            rows={3}
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="e.g. Date conflicts with store remodel or promo calendar…"
            className="w-full rounded-xl p-2.5 text-sm outline-none"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={declining}
            onClick={onClose}
            className="spark-btn-ghost !py-2 !px-3.5 !text-xs"
          >
            Keep pending
          </button>
          <button
            type="button"
            disabled={declining}
            onClick={onConfirm}
            className="spark-btn-primary !py-2 !px-3.5 !text-xs"
            style={{
              background: "var(--spark-flag-ink, #b53d15)",
              color: "#ffffff",
              borderColor: "transparent",
            }}
          >
            {declining ? "Declining…" : "Decline request"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TrackerDeclineModal;
