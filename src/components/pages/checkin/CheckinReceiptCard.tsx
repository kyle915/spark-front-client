import React from "react";
import type {
  CheckinSyncPillState,
  CheckinSyncTone,
} from "./checkinReceiptAndSync";
export { ShiftReceiptCard } from "./ShiftReceiptCard";

const TONE_PALETTE: Record<
  CheckinSyncTone,
  { bg: string; fg: string; border: string; dot: string }
> = {
  synced: {
    bg: "rgba(236, 253, 245, 0.96)",
    fg: "#065f46",
    border: "#a7f3d0",
    dot: "#10b981",
  },
  draft: {
    bg: "rgba(255, 255, 255, 0.96)",
    fg: "#2c3235",
    border: "#d5d9da",
    dot: "#5b6469",
  },
  offline: {
    bg: "rgba(255, 251, 235, 0.97)",
    fg: "#92400e",
    border: "#fcd34d",
    dot: "#d97706",
  },
  attention: {
    bg: "rgba(254, 242, 242, 0.97)",
    fg: "#991b1b",
    border: "#fca5a5",
    dot: "#dc2626",
  },
};

export const CheckinSyncPill: React.FC<{
  state: CheckinSyncPillState;
  onInspectQueue?: () => void;
}> = ({
  state,
  onInspectQueue,
}) => {
  if (!state.visible) return null;
  const pal = TONE_PALETTE[state.tone];

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "sticky",
        top: 8,
        zIndex: 18,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        marginBottom: 10,
      }}
    >
      <button
        type="button"
        onClick={onInspectQueue}
        disabled={!onInspectQueue}
        aria-label={onInspectQueue ? `${state.label} — inspect offline queue` : state.label}
        style={{
          pointerEvents: "auto",
          // 44px to tap, 30px to see: it stays over the form while scrolling.
          margin: onInspectQueue ? "-7px 0" : 0,
          padding: onInspectQueue ? "7px 0" : 0,
          border: 0,
          background: "transparent",
          cursor: onInspectQueue ? "pointer" : "default",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            minHeight: 30,
            padding: "5px 12px",
            borderRadius: "var(--spark-radius-control)",
            fontSize: 12,
            fontWeight: 600,
            background: pal.bg,
            color: pal.fg,
            border: `1px solid ${pal.border}`,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              background: pal.dot,
              flexShrink: 0,
            }}
          />
          <span>{state.label}</span>
        </span>
      </button>
    </div>
  );
};

export const CheckinDoneCheck: React.FC = () => (
  <svg
    className="spark-done-mark"
    width="40"
    height="40"
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    style={{
      margin: "0 auto 8px",
      display: "block",
      color: "#171a1c",
    }}
  >
    <circle cx="18" cy="18" r="15" style={{ stroke: "#171a1c" }} />
    <path d="M11.5 18.5 16 23l8.5-9.5" style={{ stroke: "#171a1c" }} />
  </svg>
);
