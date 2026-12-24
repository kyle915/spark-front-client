import { useState, type CSSProperties } from "react";
import { tf, useFieldLocale } from "./fieldLocale";

export interface OfflineQueueInspectorItem {
  readonly id: string;
  readonly kind: "clock" | "recap" | "mileage" | "stop";
  readonly title: string;
  readonly detail: string;
  readonly error?: string | null;
  readonly rejected?: boolean;
  /** Photos that follow a recap already sent. */
  readonly late?: boolean;
  /** False hides "Edit & fix". */
  readonly canEdit?: boolean;
}

export interface OfflineQueueDrawerProps {
  open: boolean;
  isOnline: boolean;
  retrying: boolean;
  items: readonly OfflineQueueInspectorItem[];
  onClose: () => void;
  onRetryAll: () => void;
  onRetryItem?: (item: OfflineQueueInspectorItem) => void;
  onEditRecap?: (item: OfflineQueueInspectorItem) => void;
  onDiscardRecap?: (item: OfflineQueueInspectorItem) => void;
}

const backdropStyle: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(23, 26, 28, 0.55)",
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
  color: "#171a1c",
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
  onRetryItem,
  onEditRecap,
  onDiscardRecap,
}: OfflineQueueDrawerProps) {
  const [lang] = useFieldLocale();
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);
  if (!open) return null;

  const handleClose = () => {
    setConfirmDiscardId(null);
    onClose();
  };

  return (
    <div
      data-testid="offline-queue-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={tf(lang, "Offline upload queue")}
      style={backdropStyle}
      onClick={handleClose}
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
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "#5b6469" }}>
              {isOnline ? "Online · ready to sync" : "Offline · saved safely on this device"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            style={{
              minHeight: 44,
              padding: "8px 14px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.16)",
              background: "transparent",
              color: "#5b6469",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {tf(lang, "Dismiss")}
          </button>
        </div>

        {items.length === 0 ? (
          <p style={{ margin: "12px 0", fontSize: 13, color: "#5b6469" }}>
            {tf(lang, "All caught up — nothing waiting to upload.")}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
            {items.map((item) => {
              const isRecap = item.kind === "recap";
              const confirmingDiscard = confirmDiscardId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`offline-queue-item-${item.kind}`}
                  style={{
                    borderRadius: "var(--spark-radius-control)",
                    padding: "10px 12px",
                    border: item.rejected
                      ? "1px solid rgba(185, 28, 28, 0.35)"
                      : "1px solid rgba(23, 26, 28, 0.12)",
                    background: item.rejected ? "#fef2f2" : "#f8f9f9",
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
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: "var(--spark-radius-control)",
                        background: item.rejected ? "#fee2e2" : "#fef3c7",
                        color: item.rejected ? "#991b1b" : "#92400e",
                      }}
                    >
                      {item.rejected ? "Needs review" : tf(lang, "Pending sync")}
                    </span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 12, color: "#5b6469" }}>
                    {item.detail}
                  </p>
                  {item.error ? (
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#b91c1c" }}>
                      {item.error}
                    </p>
                  ) : null}
                  {isRecap ? (
                    confirmingDiscard ? (
                      <div
                        data-testid="offline-queue-discard-confirm"
                        role="alert"
                        style={{
                          marginTop: 10,
                          padding: "8px 10px",
                          borderRadius: "var(--spark-radius-control)",
                          background: "#ffffff",
                          border: "1px solid rgba(185, 28, 28, 0.35)",
                        }}
                      >
                        <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: "#7f1d1d" }}>
                          {item.late
                            ? "Discard the photos that are still on this phone? The recap you sent stays. This cannot be undone."
                            : "Discard this saved recap and its queued photos? This cannot be undone."}
                        </p>
                        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                          <button
                            type="button"
                            data-testid="offline-queue-discard-cancel"
                            onClick={() => setConfirmDiscardId(null)}
                            style={{
                              flex: 1,
                              minHeight: 44,
                              padding: "8px 12px",
                              borderRadius: "var(--spark-radius-control)",
                              border: "1px solid rgba(23, 26, 28, 0.18)",
                              background: "#ffffff",
                              color: "#171a1c",
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            data-testid="offline-queue-discard-confirm-btn"
                            onClick={() => {
                              setConfirmDiscardId(null);
                              onDiscardRecap?.(item);
                            }}
                            style={{
                              flex: 1,
                              minHeight: 44,
                              padding: "8px 12px",
                              borderRadius: "var(--spark-radius-control)",
                              border: "1px solid #b91c1c",
                              background: "#b91c1c",
                              color: "#ffffff",
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Confirm discard
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginTop: 9,
                        }}
                      >
                        <button
                          type="button"
                          data-testid="offline-queue-retry-btn"
                          disabled={retrying || !isOnline}
                          onClick={() =>
                            onRetryItem ? onRetryItem(item) : onRetryAll()
                          }
                          style={{
                            minHeight: 44,
                            padding: "8px 14px",
                            borderRadius: "var(--spark-radius-control)",
                            border: "1px solid rgba(23, 26, 28, 0.22)",
                            background: "#ffffff",
                            color: "#171a1c",
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: retrying || !isOnline ? "not-allowed" : "pointer",
                            opacity: retrying || !isOnline ? 0.5 : 1,
                          }}
                        >
                          {retrying ? tf(lang, "Retrying…") : "Retry"}
                        </button>
                        {onEditRecap && item.canEdit !== false ? (
                          <button
                            type="button"
                            data-testid="offline-queue-edit-btn"
                            onClick={() => {
                              setConfirmDiscardId(null);
                              onEditRecap(item);
                            }}
                            style={{
                              minHeight: 44,
                              padding: "8px 14px",
                              borderRadius: "var(--spark-radius-control)",
                              border: "1px solid #171a1c",
                              background: "#171a1c",
                              color: "#ffffff",
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Edit &amp; fix
                          </button>
                        ) : null}
                        {onDiscardRecap ? (
                          <button
                            type="button"
                            data-testid="offline-queue-discard-btn"
                            onClick={() => setConfirmDiscardId(item.id)}
                            style={{
                              minHeight: 44,
                              padding: "8px 14px",
                              borderRadius: "var(--spark-radius-control)",
                              border: "1px solid rgba(185, 28, 28, 0.35)",
                              background: "#ffffff",
                              color: "#991b1b",
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Discard
                          </button>
                        ) : null}
                      </div>
                    )
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {items.length > 0 ? (
          <button
            type="button"
            disabled={retrying || !isOnline}
            onClick={onRetryAll}
            style={{
              width: "100%",
              minHeight: 46,
              padding: "11px 14px",
              borderRadius: "var(--spark-radius-control)",
              border: "none",
              background: "#171a1c",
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
