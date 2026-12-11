import type React from "react";
import { useEffect, useRef } from "react";
import { useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { X } from "lucide-react";
import type { LatLng } from "./mapFit";
import { computeMapPopoverPlacement } from "./mapPopoverPlacement";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

export type MapPopoverTone = "theme" | "light" | "dark" | "paper";

function popoverToneColors(tone: MapPopoverTone): {
  surface: string;
  border: string;
  text: string;
  secondary: string;
  meta: string;
  shadow: string;
} {
  if (tone === "light") {
    return {
      surface: "#ffffff",
      border: "rgba(20, 22, 15, 0.14)",
      text: "#14160f",
      secondary: "#3f4338",
      meta: "#5c6154",
      shadow: "0 16px 36px rgba(10, 12, 10, 0.16)",
    };
  }
  if (tone === "dark") {
    return {
      surface: "#121417",
      border: "rgba(255, 255, 255, 0.14)",
      text: "#f4f5f0",
      secondary: "#c8ccc2",
      meta: "#92978c",
      shadow: "0 20px 44px rgba(0, 0, 0, 0.48)",
    };
  }
  if (tone === "paper") {
    return {
      surface: "var(--recap-surface, #ffffff)",
      border: "var(--recap-border, #e2e4d8)",
      text: "var(--recap-text, #14160f)",
      secondary: "var(--recap-text, #14160f)",
      meta: "var(--recap-muted, #5c6154)",
      shadow: "0 16px 36px rgba(20, 22, 15, 0.15)",
    };
  }
  return {
    surface: "var(--spark-surface)",
    border: "var(--spark-border)",
    text: "var(--spark-text)",
    secondary: "var(--spark-text-secondary)",
    meta: "var(--spark-text-meta)",
    shadow:
      "0 20px 44px rgba(10, 12, 10, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
  };
}

/**
 * 60fps DOM-direct coordinate projector for `.spark-card` map popovers.
 * Uses `google.maps.OverlayView` projection inside `draw()` so panning and
 * zooming reposition the card via `translate3d` with zero React re-renders.
 */
export function MapOverlayAnchor({
  position,
  cardRef,
  arrowRef,
  pinOffset = 20,
  margin = 12,
  defaultCardWidth = 288,
  defaultCardHeight = 190,
  arrowBorderColor = "var(--spark-border)",
}: {
  position: LatLng | null;
  cardRef: React.RefObject<HTMLDivElement | null>;
  arrowRef: React.RefObject<HTMLSpanElement | null>;
  pinOffset?: number;
  margin?: number;
  defaultCardWidth?: number;
  defaultCardHeight?: number;
  arrowBorderColor?: string;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const posRef = useRef(position);
  posRef.current = position;
  const lat = position?.lat ?? null;
  const lng = position?.lng ?? null;

  useEffect(() => {
    if (
      lat == null ||
      lng == null ||
      !map ||
      !mapsLib ||
      typeof mapsLib.OverlayView !== "function"
    ) {
      const el = cardRef.current;
      if (el) {
        el.style.transform = "translate3d(16px, 16px, 0)";
        el.style.opacity = lat != null && lng != null ? "1" : "0";
      }
      return;
    }

    const activeMap = map;

    class AnchorOverlay extends mapsLib.OverlayView {
      onAdd() {}
      draw() {
        const target = posRef.current;
        const cardEl = cardRef.current;
        if (!target || !cardEl) return;
        const proj = this.getProjection();
        if (!proj) return;
        const mapDiv = activeMap.getDiv?.();
        const cw = mapDiv?.clientWidth || 640;
        const ch = mapDiv?.clientHeight || 360;
        const pt = proj.fromLatLngToContainerPixel(
          new google.maps.LatLng(target.lat, target.lng),
        );
        if (!pt) return;
        const cardW = cardEl.offsetWidth || defaultCardWidth;
        const cardH = cardEl.offsetHeight || defaultCardHeight;
        const p = computeMapPopoverPlacement({
          pinX: pt.x,
          pinY: pt.y,
          containerWidth: cw,
          containerHeight: ch,
          cardWidth: cardW,
          cardHeight: cardH,
          pinOffset,
          margin,
        });
        cardEl.style.transform = `translate3d(${p.left}px, ${p.top}px, 0)`;
        cardEl.style.opacity = p.visible ? "1" : "0";
        cardEl.style.pointerEvents = p.visible ? "auto" : "none";
        cardEl.dataset.placement = p.placement;

        const arrowEl = arrowRef.current;
        if (arrowEl) {
          arrowEl.style.left = `${p.arrowOffsetX - 6}px`;
          if (p.placement === "above") {
            arrowEl.style.bottom = "-6px";
            arrowEl.style.top = "auto";
            arrowEl.style.borderTop = "none";
            arrowEl.style.borderLeft = "none";
            arrowEl.style.borderRight = `1px solid ${arrowBorderColor}`;
            arrowEl.style.borderBottom = `1px solid ${arrowBorderColor}`;
          } else {
            arrowEl.style.top = "-6px";
            arrowEl.style.bottom = "auto";
            arrowEl.style.borderBottom = "none";
            arrowEl.style.borderRight = "none";
            arrowEl.style.borderLeft = `1px solid ${arrowBorderColor}`;
            arrowEl.style.borderTop = `1px solid ${arrowBorderColor}`;
          }
        }
      }
      onRemove() {}
    }

    const overlay = new AnchorOverlay();
    overlay.setMap(map);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && cardRef.current) {
      ro = new ResizeObserver(() => {
        overlay.draw();
      });
      ro.observe(cardRef.current);
    }

    const boundsListener = map.addListener("bounds_changed", () => {
      overlay.draw();
    });
    const idleListener = map.addListener("idle", () => {
      overlay.draw();
    });

    overlay.draw();

    return () => {
      ro?.disconnect();
      boundsListener.remove();
      idleListener.remove();
      overlay.setMap(null);
    };
  }, [
    map,
    mapsLib,
    lat,
    lng,
    cardRef,
    arrowRef,
    pinOffset,
    margin,
    defaultCardWidth,
    defaultCardHeight,
    arrowBorderColor,
  ]);

  return null;
}

export function SparkMapPopoverShell({
  open,
  onClose,
  cardRef,
  arrowRef,
  title,
  eyebrow,
  tone = "theme",
  widthClassName = "w-[min(288px,calc(100%-24px))]",
  testId = "spark-map-pin-card",
  children,
}: {
  open: boolean;
  onClose: () => void;
  cardRef: React.RefObject<HTMLDivElement | null>;
  arrowRef: React.RefObject<HTMLSpanElement | null>;
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  tone?: MapPopoverTone;
  widthClassName?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  useEscapeClose(open, onClose, { priority: LAYER_PRIORITY.MENU });
  if (!open) return null;

  const palette = popoverToneColors(tone);

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Selected map pin"
      data-testid={testId}
      onWheelCapture={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`absolute top-0 left-0 z-20 ${widthClassName} spark-card will-change-transform`}
      style={{
        transform: "translate3d(16px, 16px, 0)",
        background: palette.surface,
        border: `1px solid ${palette.border}`,
        color: palette.text,
        boxShadow: palette.shadow,
        borderRadius: 12,
        padding: "12px 13px",
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {eyebrow ? (
            <div
              className="text-[10px] font-semibold uppercase tracking-[0.12em] mb-0.5"
              style={{ color: palette.meta }}
            >
              {eyebrow}
            </div>
          ) : null}
          <h3
            className="text-[13px] font-semibold leading-snug break-words"
            style={{ color: palette.text, margin: 0 }}
          >
            {title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pin details"
          className="shrink-0 inline-flex items-center justify-center rounded-md p-1 transition-opacity hover:opacity-75 cursor-pointer"
          style={{
            color: palette.meta,
            background: "transparent",
            border: "none",
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div
        className="mt-1.5 text-xs leading-relaxed"
        style={{ color: palette.secondary }}
      >
        {children}
      </div>
      <span
        ref={arrowRef}
        aria-hidden="true"
        className="pointer-events-none absolute w-3 h-3 rotate-45"
        style={{
          background: palette.surface,
          bottom: -6,
          left: 24,
          borderRight: `1px solid ${palette.border}`,
          borderBottom: `1px solid ${palette.border}`,
        }}
      />
    </div>
  );
}
