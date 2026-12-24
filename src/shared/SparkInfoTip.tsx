import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

const VIEWPORT_PAD = 12;
const MAX_TIP_WIDTH = 260;
const TIP_OFFSET = 6;
const FLIP_THRESHOLD_TOP = 76;

type TipPosition = {
  top: number;
  left: number;
  placement: "above" | "below";
};

function computeTipPosition(trigger: HTMLElement): TipPosition | null {
  if (typeof window === "undefined") return null;
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth || 1024;
  const halfWidth = Math.min(MAX_TIP_WIDTH / 2, Math.max(0, (vw - VIEWPORT_PAD * 2) / 2));
  const desiredLeft = rect.left + rect.width / 2;
  const clampedLeft = Math.max(
    VIEWPORT_PAD + halfWidth,
    Math.min(vw - VIEWPORT_PAD - halfWidth, desiredLeft),
  );
  const placement = rect.top < FLIP_THRESHOLD_TOP ? "below" : "above";
  const top = placement === "above" ? rect.top - TIP_OFFSET : rect.bottom + TIP_OFFSET;
  return { top, left: clampedLeft, placement };
}

/**
 * Subtle ⓘ methodology / scope tooltip so headers stay concise and unadorned
 * while keeping counting rules one hover or tap away. Portals into
 * `document.body` so tooltips never clip inside `overflow-hidden` cards.
 */
export function SparkInfoTip({
  note,
  label = "How this is counted",
  text,
  className = "",
}: {
  note: string;
  label?: string;
  /** Words beside the icon, where nothing next to it says what it is about. */
  text?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<TipPosition | null>(null);
  const tipId = useId();
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const hasNote = Boolean(note.trim());

  const syncPosition = useCallback(() => {
    if (!triggerRef.current) return;
    setPos(computeTipPosition(triggerRef.current));
  }, []);

  const openTip = useCallback(() => {
    syncPosition();
    setOpen(true);
  }, [syncPosition]);

  useDismissableLayer(open && hasNote, () => setOpen(false), wrapRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  useEffect(() => {
    if (!open || !hasNote || typeof window === "undefined") return;
    syncPosition();
    const onReflow = () => syncPosition();
    window.addEventListener("scroll", onReflow, true);
    window.addEventListener("resize", onReflow);
    return () => {
      window.removeEventListener("scroll", onReflow, true);
      window.removeEventListener("resize", onReflow);
    };
  }, [open, hasNote, syncPosition]);

  if (!hasNote) return null;

  const tooltipNode = open ? (
    <span
      id={tipId}
      role="tooltip"
      className="spark-dark-surface rounded-md px-2.5 py-1.5 text-xs font-normal leading-snug pointer-events-none"
      style={
        pos
          ? {
              position: "fixed",
              top: pos.top,
              left: pos.left,
              transform:
                pos.placement === "above"
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0)",
              zIndex: 95,
              width: "max-content",
              maxWidth: "min(260px, calc(100vw - 24px))",
              background: "var(--spark-toast-bg, #171a1c)",
              color: "var(--spark-toast-ink, #f2f3ee)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
              textTransform: "none",
              letterSpacing: "0",
            }
          : {
              position: "fixed",
              top: -9999,
              left: -9999,
              zIndex: 95,
              width: "max-content",
              maxWidth: "min(260px, calc(100vw - 24px))",
              background: "var(--spark-toast-bg, #171a1c)",
              color: "var(--spark-toast-ink, #f2f3ee)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
              textTransform: "none",
              letterSpacing: "0",
            }
      }
    >
      {note}
    </span>
  ) : null;

  return (
    <span
      ref={wrapRef}
      className={`relative inline-flex items-center align-middle ${className}`.trim()}
      onMouseEnter={openTip}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${note}`}
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        title={note}
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            setOpen(false);
          } else {
            openTip();
          }
        }}
        onFocus={openTip}
        onBlur={() => setOpen(false)}
        className={`inline-flex items-center justify-center rounded-md transition hover:opacity-100 focus-visible:opacity-100 ${text ? "gap-1.5 min-h-6 text-xs" : "w-5 h-5"}`}
        style={{
          color: "var(--spark-text-meta)",
          background: "transparent",
          border: "none",
          padding: 0,
          cursor: "pointer",
        }}
      >
        <Info size={13} strokeWidth={1.85} />
        {text}
      </button>
      {tooltipNode
        ? typeof document !== "undefined" && document.body
          ? createPortal(tooltipNode, document.body)
          : tooltipNode
        : null}
    </span>
  );
}

export default SparkInfoTip;
