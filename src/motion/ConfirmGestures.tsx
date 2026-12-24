import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  SWIPE_COMMIT_THRESHOLD,
  swipeProgressFromDelta,
} from "./confirmGestureMath";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Hold to Confirm — press-and-hold destructive confirmation button with
 * real-time left-to-right progress fill. Prevents accidental single-click
 * deletions/cancellations while keeping keyboard Enter/Space accessible
 * (and instant-click under `prefers-reduced-motion: reduce`).
 */
export interface HoldToConfirmButtonProps {
  label: string;
  holdingLabel?: string;
  busyLabel?: string;
  holdMs?: number;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export const HoldToConfirmButton: React.FC<HoldToConfirmButtonProps> = ({
  label,
  holdingLabel = "Keep holding…",
  busyLabel = "Working…",
  holdMs = 700,
  busy = false,
  disabled = false,
  onConfirm,
  className = "",
  style,
}) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const firedRef = useRef(false);

  const cancelHold = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  }, []);

  useEffect(() => cancelHold, [cancelHold]);

  const startHold = useCallback(() => {
    if (disabled || busy) return;
    if (prefersReducedMotion()) {
      onConfirm();
      return;
    }
    firedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - startRef.current;
      const p = Math.min(1, elapsed / holdMs);
      setProgress(p);
      if (p >= 1) {
        rafRef.current = null;
        setHolding(false);
        setProgress(0);
        if (!firedRef.current) {
          firedRef.current = true;
          onConfirm();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [disabled, busy, holdMs, onConfirm]);

  const idlePrompt = /^hold\b/i.test(label)
    ? label
    : `Hold to ${label.toLowerCase()}`;

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        startHold();
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if (e.repeat) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          cancelHold();
        }
      }}
      aria-label={idlePrompt}
      className={`spark-hold-btn ${className}`.trim()}
      style={style}
    >
      <span
        className="spark-hold-fill"
        aria-hidden
        style={{ transform: `scaleX(${progress})` }}
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
        {busy ? busyLabel : holding ? holdingLabel : idlePrompt}
      </span>
    </button>
  );
};

/**
 * Swipe to Confirm — tactile mobile slide-to-confirm track for BA Clock In /
 * Clock Out. Prevents accidental aisle pocket-taps while keeping keyboard
 * Enter/Space activation fully accessible.
 */
export interface SwipeToConfirmProps {
  label: string;
  busyLabel?: string;
  doneLabel?: string;
  accent?: string;
  textColor?: string;
  busy?: boolean;
  done?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  style?: React.CSSProperties;
}

function hexLuminanceForSwipe(hex: string | undefined): number | null {
  if (!hex) return null;
  const cleaned = hex.trim().replace(/^#/, "");
  let rgb: [number, number, number] | null = null;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    rgb = [
      parseInt(cleaned[0]! + cleaned[0]!, 16),
      parseInt(cleaned[1]! + cleaned[1]!, 16),
      parseInt(cleaned[2]! + cleaned[2]!, 16),
    ];
  } else if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    rgb = [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  if (!rgb) return null;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

export const SwipeToConfirm: React.FC<SwipeToConfirmProps> = ({
  label,
  busyLabel = "Working…",
  doneLabel = "Confirmed",
  accent = "var(--spark-lime)",
  textColor,
  busy = false,
  done = false,
  disabled = false,
  onConfirm,
  style,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const draggingRef = useRef(false);
  const progressRef = useRef(0);
  const startXRef = useRef(0);
  const maxTravelRef = useRef(1);
  const thumbWidth = 48;

  // Guard white/near-white hex accents so the track never vanishes against a
  // light card, and pick readable dark/light ink automatically when hex is given.
  const accentLum = hexLuminanceForSwipe(accent);
  const safeAccent = accentLum !== null && accentLum > 0.84 ? "#171a1c" : accent;
  const safeLum = hexLuminanceForSwipe(safeAccent);
  const isDarkBg = safeLum !== null && safeLum < 0.36;
  const resolvedTextColor =
    textColor ?? (safeLum !== null ? (isDarkBg ? "#ffffff" : "#0a0d09") : "var(--spark-on-accent, #0a0d09)");
  const fillBg = isDarkBg ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.14)";

  const locked = disabled || busy || done;

  const applyVisualProgress = (p: number, isDragging: boolean) => {
    const travelPx = p * maxTravelRef.current;
    if (fillRef.current) {
      fillRef.current.style.transition = isDragging
        ? "none"
        : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      fillRef.current.style.transform = `scaleX(${p})`;
    }
    if (labelRef.current) {
      labelRef.current.style.transition = isDragging ? "none" : "opacity 180ms ease";
      labelRef.current.style.opacity = String(
        isDragging ? Math.max(0.25, 1 - p * 0.9) : 1,
      );
    }
    if (thumbRef.current) {
      thumbRef.current.style.transition = isDragging
        ? "none"
        : "transform 260ms cubic-bezier(0.34, 1.35, 0.64, 1)";
      thumbRef.current.style.transform = `translateX(${travelPx}px)`;
    }
  };

  useEffect(() => {
    if (draggingRef.current) return;
    const track = trackRef.current;
    if (track) {
      maxTravelRef.current = Math.max(1, track.clientWidth - thumbWidth - 8);
    }
    progressRef.current = done ? 1 : 0;
    applyVisualProgress(done ? 1 : 0, false);
  }, [done]);

  const beginDrag = (clientX: number, pointerId: number, el: HTMLElement) => {
    if (locked) return;
    const track = trackRef.current;
    if (!track) return;
    maxTravelRef.current = Math.max(1, track.clientWidth - thumbWidth - 8);
    startXRef.current = clientX;
    draggingRef.current = true;
    progressRef.current = 0;
    applyVisualProgress(0, true);
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // ignore pointer capture failure in synthetic events
    }
  };

  const moveDrag = (clientX: number) => {
    if (!draggingRef.current || locked) return;
    const p = swipeProgressFromDelta(clientX - startXRef.current, maxTravelRef.current);
    progressRef.current = p;
    applyVisualProgress(p, true);
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    const committed = progressRef.current >= SWIPE_COMMIT_THRESHOLD;
    draggingRef.current = false;
    progressRef.current = 0;
    applyVisualProgress(done ? 1 : 0, false);
    if (committed && !locked) {
      onConfirm();
    }
  };

  return (
    <div
      ref={trackRef}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked}
      aria-label={label}
      onKeyDown={(e) => {
        if (!locked && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onConfirm();
        }
      }}
      className="spark-swipe-track"
      style={{
        minHeight: 54,
        width: "100%",
        borderRadius: "var(--spark-radius-control)",
        background: safeAccent,
        color: resolvedTextColor,
        opacity: disabled && !busy && !done ? 0.5 : 1,
        fontWeight: 700,
        fontSize: 15,
        position: "relative",
        ...style,
      }}
    >
      <span
        ref={fillRef}
        className="spark-swipe-fill"
        aria-hidden
        style={{
          background: fillBg,
          transform: `scaleX(${done ? 1 : 0})`,
          transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      <span
        ref={labelRef}
        className="relative z-10 pointer-events-none"
        style={{
          paddingLeft: thumbWidth / 2,
          opacity: 1,
          transition: "opacity 180ms ease",
        }}
      >
        {busy ? busyLabel : done ? doneLabel : `Slide to ${label.toLowerCase()}`}
      </span>
      <span
        ref={thumbRef}
        className="spark-swipe-thumb"
        aria-hidden
        onPointerDown={(e) => beginDrag(e.clientX, e.pointerId, e.currentTarget)}
        onPointerMove={(e) => moveDrag(e.clientX)}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          width: thumbWidth,
          transform: "translateX(0px)",
          transition: "transform 260ms cubic-bezier(0.34, 1.35, 0.64, 1)",
        }}
      >
        {done ? (
          <svg width="18" height="18" viewBox="0 0 16 16" className="spark-ops-check">
            <path className="spark-ops-check-path" d="M3.2 8.2 6.4 11.4 12.8 4.6" />
          </svg>
        ) : busy ? (
          <span className="spark-ops-spinner" style={{ width: 16, height: 16 }} />
        ) : (
          <ChevronRight size={20} strokeWidth={2.4} />
        )}
      </span>
    </div>
  );
};
