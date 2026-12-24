import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Minimize2, MonitorPlay } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import {
  isPresentModeActive,
  PRESENT_EVENT,
  resolvePresentModeKey,
  setPresentMode,
  togglePresentMode,
} from "./presentMode";

let activeShortcutMounts = 0;

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    el.isContentEditable
  );
}

function handlePresentShortcutKeydown(e: KeyboardEvent): void {
  const action = resolvePresentModeKey({
    key: e.key,
    metaKey: e.metaKey,
    ctrlKey: e.ctrlKey,
    shiftKey: e.shiftKey,
    isPresent: isPresentModeActive(),
    isTypingTarget: isTypingTarget(e.target),
  });
  if (action !== "toggle") return;
  e.preventDefault();
  togglePresentMode();
}

const activeDockOwners: symbol[] = [];
const dockOwnerListeners = new Set<() => void>();

function notifyDockOwners(): void {
  for (const listener of dockOwnerListeners) {
    listener();
  }
}

export interface PresentModeControlProps {
  className?: string;
  extraControls?: React.ReactNode;
  onCopySummary?: () => void | Promise<void>;
  copyLabel?: string;
  renderDock?: boolean;
}

/**
 * One-click boardroom / buyer QBR Presentation Mode (`⌘⇧P`, `Esc` to exit).
 * Collapses app sidebar/topbar and secondary chrome via `html[data-spark-present="true"]`
 * and cleans up automatically when the last control unmounts.
 *
 * Uses module-level singleton guards so rendering both a desktop header trigger
 * and a mobile menu trigger never double-toggles `⌘⇧P` or renders duplicate docks.
 */
export const PresentModeControl: React.FC<PresentModeControlProps> = ({
  className = "",
  extraControls,
  onCopySummary,
  copyLabel = "Copy summary",
  renderDock = true,
}) => {
  const [presenting, setPresenting] = useState<boolean>(() =>
    isPresentModeActive(),
  );
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [dockOwnerId] = useState<symbol>(() => Symbol("spark-present-dock"));
  const [isDockOwner, setIsDockOwner] = useState<boolean>(() => renderDock);

  useEffect(() => {
    const sync = () => setPresenting(isPresentModeActive());
    window.addEventListener(PRESENT_EVENT, sync);

    activeShortcutMounts += 1;
    if (activeShortcutMounts === 1) {
      window.addEventListener("keydown", handlePresentShortcutKeydown);
    }

    return () => {
      window.removeEventListener(PRESENT_EVENT, sync);
      activeShortcutMounts = Math.max(0, activeShortcutMounts - 1);
      if (activeShortcutMounts === 0) {
        window.removeEventListener("keydown", handlePresentShortcutKeydown);
        if (isPresentModeActive()) {
          setPresentMode(false);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!renderDock) {
      setIsDockOwner(false);
      return;
    }
    const syncOwner = () => {
      setIsDockOwner(activeDockOwners[0] === dockOwnerId);
    };
    activeDockOwners.push(dockOwnerId);
    dockOwnerListeners.add(syncOwner);
    notifyDockOwners();
    return () => {
      const idx = activeDockOwners.indexOf(dockOwnerId);
      if (idx !== -1) activeDockOwners.splice(idx, 1);
      dockOwnerListeners.delete(syncOwner);
      notifyDockOwners();
    };
  }, [renderDock, dockOwnerId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEscapeClose(presenting, () => setPresentMode(false), {
    priority: LAYER_PRIORITY.BASE,
  });

  const handleCopySummary = useCallback(() => {
    if (!onCopySummary) return;
    void Promise.resolve(onCopySummary());
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  }, [onCopySummary]);

  const showDock =
    presenting && renderDock && isDockOwner && typeof document !== "undefined";

  return (
    <>
      <button
        type="button"
        aria-pressed={presenting}
        onClick={() => togglePresentMode()}
        title="Toggle full-bleed Present Mode (⌘⇧P)"
        className={`${presenting ? "" : "dash-btn "}px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition print:hidden ${className}`.trim()}
        style={{
          border: presenting
            ? "1px solid var(--spark-lime)"
            : "1px solid var(--spark-border)",
          background: presenting
            ? "var(--spark-lime)"
            : "var(--spark-surface)",
          color: presenting
            ? "var(--spark-on-accent)"
            : "var(--spark-text)",
        }}
      >
        <MonitorPlay size={13.5} strokeWidth={1.75} aria-hidden="true" />
        <span>{presenting ? "Presenting" : "Present"}</span>
      </button>

      {showDock
        ? createPortal(
            <div
              data-testid="spark-present-dock"
              role="toolbar"
              aria-label="Presentation mode controls"
              className="fixed bottom-5 right-5 z-50 print:hidden inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium"
              style={{
                background: "var(--spark-surface, #0f1310)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
                boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)",
              }}
            >
              <span className="inline-flex items-center gap-1.5 pl-0.5 font-semibold whitespace-nowrap">
                <span aria-hidden="true" className="spark-live-clock-dot" />
                <span>Presenting</span>
              </span>

              {extraControls ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px shrink-0 bg-spark-hairline"
                  />
                  <div className="inline-flex items-center gap-1">
                    {extraControls}
                  </div>
                </>
              ) : null}

              {onCopySummary ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px shrink-0 bg-spark-hairline"
                  />
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    title={copyLabel}
                    aria-label={copyLabel}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition bg-transparent border-0 text-spark-secondary hover:text-spark-text hover:bg-spark-surface-2 whitespace-nowrap"
                  >
                    {copied ? (
                      <Check size={12.5} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Copy size={12.5} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copied ? "Copied" : "Copy summary"}</span>
                  </button>
                </>
              ) : null}

              <span
                aria-hidden="true"
                className="h-3.5 w-px shrink-0 bg-spark-hairline"
              />

              <button
                type="button"
                onClick={() => setPresentMode(false)}
                className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition bg-transparent border-0 text-spark-text hover:bg-spark-surface-2 whitespace-nowrap"
              >
                <span>Exit</span>
                <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)] opacity-75">
                  Esc
                </kbd>
                <Minimize2 size={12.5} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

export default PresentModeControl;
