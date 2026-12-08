import type { CSSProperties } from "react";
import { tf, useFieldLocale } from "./fieldLocale";

export interface OfflineQueueInspectorItem {
  readonly id: string;
  readonly kind: "clock" | "recap" | "mileage" | "stop";
  readonly title: string;
  readonly detail: string;
  readonly error?: string | null;
  readonly rejected?: boolean;
}

export interface OfflineQueueDrawerProps {
  open: boolean;
  isOnline: boolean;
  retrying: boolean;
  items: readonly OfflineQueueInspectorItem[];
  onClose: () => void;
  onRetryAll: () => void;
}

const backdropStyle: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(28, 25, 23, 0.55)",
  zIndex: 80,
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "center",
};

const sheetStyle: CSSProperties = {
  width: "min(520px, 100%)",
  maxHeight: "78vh",
  overflowY: "auto",
  background: "#ffffff",
  color: "#1c1917",
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  padding: "18px 16px 24px",
  boxShadow: "0 -12px 36px rgba(0, 0, 0, 0.22)",
};

export default function OfflineQueueDrawer({
  open,
  isOnline,
  retrying,
  items,
  onClose,
  onRetryAll,
}: OfflineQueueDrawerProps) {
  const [lang] = useFieldLocale();
  if (!open) return null;

  return (
    <div
      data-testid="offline-queue-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={tf(lang, "Offline upload queue")}
      style={backdropStyle}
      onClick={onClose}
    >
      <div style={sheetStyle} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              {tf(lang, "Offline upload queue")} ({items.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "#57534e" }}>
              {isOnline ? "Online · ready to sync" : "Offline · saved safely on this device"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "6px 10px",
              borderRadius: 10,
              border: "1px solid rgba(28, 25, 23, 0.16)",
              background: "transparent",
              color: "#57534e",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {tf(lang, "Dismiss")}
          </button>
        </div>

        {items.length === 0 ? (
          <p style={{ margin: "12px 0", fontSize: 13, color: "#57534e" }}>
            {tf(lang, "All caught up — nothing waiting to upload.")}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
            {items.map((item) => (
              <div
                key={item.id}
                style={{
                  borderRadius: 12,
                  padding: "10px 12px",
                  border: item.rejected
                    ? "1px solid rgba(185, 28, 28, 0.35)"
                    : "1px solid rgba(28, 25, 23, 0.12)",
                  background: item.rejected ? "#fef2f2" : "#fafaf8",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>{item.title}</strong>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: 999,
                      background: item.rejected ? "#fee2e2" : "#fef3c7",
                      color: item.rejected ? "#991b1b" : "#92400e",
                    }}
                  >
                    {item.rejected ? "Needs review" : tf(lang, "Pending sync")}
                  </span>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: 12, color: "#57534e" }}>
                  {item.detail}
                </p>
                {item.error ? (
                  <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "#b91c1c" }}>
                    {item.error}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {items.length > 0 ? (
          <button
            type="button"
            disabled={retrying || !isOnline}
            onClick={onRetryAll}
            style={{
              width: "100%",
              padding: "11px 14px",
              borderRadius: 12,
              border: "none",
              background: "#1c1917",
              color: "#ffffff",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: retrying || !isOnline ? "not-allowed" : "pointer",
              opacity: retrying || !isOnline ? 0.5 : 1,
            }}
          >
            {retrying ? tf(lang, "Retrying…") : tf(lang, "Retry all now")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
