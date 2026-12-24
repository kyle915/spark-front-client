import type { CSSProperties } from "react";
import { useAlertStore, type Alert } from "@store/alertStore";

const TONE: Record<Alert["type"], { border: string; accent: string }> = {
  success: {
    border: "rgba(var(--spark-accent-rgb),0.35)",
    accent: "var(--spark-toast-ink, var(--spark-ivory, #f2f3ee))",
  },
  error: {
    border: "rgba(239,90,42,0.45)",
    accent: "var(--spark-toast-warn, var(--spark-orange, #ef5a2a))",
  },
  warning: {
    border: "rgba(239,90,42,0.35)",
    accent: "var(--spark-toast-warn, var(--spark-orange, #ef5a2a))",
  },
  info: { border: "var(--spark-border)", accent: "var(--spark-toast-ink-soft, rgba(var(--spark-ink-rgb),0.65))" },
};

/**
 * Banner-style toasts (Sonner-adjacent feel without a second toast system).
 * Keep alertStore — just quieter GPU-safe CSS motion + hairline chrome.
 */
export default function Alert() {
  const { alerts, removeAlert, undo } = useAlertStore();
  return (
    // aria-live also keeps these readable while a side panel hides the page behind it.
    <div
      aria-live="polite"
      className="spark-alerts fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-4 z-[80] flex flex-col items-end gap-2 pointer-events-none print:hidden"
    >
      {alerts.map((alert: Alert) => {
        const tone = TONE[alert.type] ?? TONE.info;
        const durationS = `${(alert.durationMs ?? 6000) / 1000}s`;
        return (
          <div
            key={alert.id}
            data-spark-alert
            role={alert.undoable ? "status" : undefined}
            onClick={alert.undoable ? undefined : () => removeAlert(alert.id)}
            className="spark-alert-enter pointer-events-auto text-left max-w-[min(24rem,calc(100vw-2rem))] text-sm font-semibold overflow-hidden"
            style={{
              borderRadius: "var(--spark-radius-control)",
              background: "var(--spark-toast-bg, rgba(var(--spark-bg-rgb),0.92))",
              border: `1px solid ${tone.border}`,
              backdropFilter: "saturate(180%) blur(16px)",
              WebkitBackdropFilter: "saturate(180%) blur(16px)",
              color: "var(--spark-toast-ink, var(--spark-text, #f2f3ee))",
              boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
              cursor: alert.undoable ? "default" : "pointer",
            }}
          >
            <div className="flex items-center gap-4 px-4 py-3">
              <span style={{ color: tone.accent }}>{alert.message}</span>
              {alert.undoable ? (
                <button
                  type="button"
                  onClick={() => undo(alert.id)}
                  className="shrink-0 underline"
                  style={{ color: "var(--spark-toast-ink, var(--spark-text, #f2f3ee))" }}
                >
                  Undo
                </button>
              ) : null}
            </div>
            {alert.undoable ? (
              <div
                aria-hidden
                className="spark-alert-countdown"
                style={
                  {
                    height: 2,
                    transformOrigin: "left",
                    background:
                      "var(--spark-toast-ink-soft, var(--spark-text-meta, rgba(var(--spark-ink-rgb),0.64)))",
                    "--spark-alert-duration": durationS,
                  } as CSSProperties
                }
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
