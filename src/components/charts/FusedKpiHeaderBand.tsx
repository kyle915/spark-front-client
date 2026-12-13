import React, {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { HelpCircle } from "lucide-react";
import { KpiDeltaBadge } from "@/motion/StudioKpiCard";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  computeInlineSparklineGeometry,
  fusedKpiGridClass,
  type FusedKpiTabItem,
} from "./fusedKpiTabs";

declare module "./fusedKpiTabs" {
  interface FusedKpiTabItem {
    /** Optional plain-English formula or methodology popover shown via an understated (?) icon. */
    infoTip?: string;
    /** Optional custom explainer trigger (e.g. KpiExplainTrigger) rendered in the tile header. */
    explainSlot?: React.ReactNode;
  }
}

export type FusedKpiTile = FusedKpiTabItem;
export type { FusedKpiTabItem };

export interface FusedKpiHeaderBandProps {
  items: ReadonlyArray<FusedKpiTile>;
  /** Currently active tab key when used as a chart metric switcher. */
  activeKey?: string | null;
  /** Selecting a tab switches the attached chart series below. */
  onSelect?: (key: string) => void;
  ariaLabel?: string;
  className?: string;
}

const POPOVER_MAX_WIDTH = 280;

const KpiInfoPopover: React.FC<{
  label: string;
  tip: string;
}> = ({ label, tip }) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    above: boolean;
  } | null>(null);
  const popoverId = useId();
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(open, () => setOpen(false), wrapRef, {
    priority: LAYER_PRIORITY.POPOVER,
    ignoreRefs: [popoverRef],
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn || typeof btn.getBoundingClientRect !== "function") {
        setCoords(null);
        return;
      }
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setCoords(null);
        return;
      }
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const width = Math.min(POPOVER_MAX_WIDTH, Math.max(200, vw - 24));
      const left = Math.max(12, Math.min(rect.right - width, vw - width - 12));
      const above = vh - rect.bottom < 160 && rect.top > 160;
      const top = above ? rect.top - 8 : rect.bottom + 8;
      setCoords({ top, left, above });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  const canPortal =
    open &&
    coords !== null &&
    typeof document !== "undefined" &&
    Boolean(document.body);

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      id={popoverId}
      role="dialog"
      aria-label={`How ${label} is calculated`}
      data-testid="fused-kpi-info-popover"
      onClick={(e) => e.stopPropagation()}
      className="rounded-xl p-3 text-left"
      style={
        canPortal && coords
          ? {
              position: "fixed",
              top: coords.top,
              left: coords.left,
              transform: coords.above ? "translateY(-100%)" : undefined,
              zIndex: 60,
              width: "min(280px, calc(100vw - 2rem))",
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              boxShadow: "var(--spark-elev-2)",
            }
          : {
              position: "absolute",
              right: 0,
              top: "100%",
              marginTop: 6,
              zIndex: 50,
              width: "min(280px, calc(100vw - 2rem))",
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              boxShadow: "var(--spark-elev-2)",
            }
      }
    >
      <p
        className="text-[11px] font-semibold uppercase tracking-wide m-0 mb-1"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {label}
      </p>
      <p
        className="text-xs m-0 leading-relaxed"
        style={{ color: "var(--spark-text)" }}
      >
        {tip}
      </p>
    </div>
  ) : null;

  return (
    <span ref={wrapRef} className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`How ${label} is calculated`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        data-testid="fused-kpi-info-trigger"
        title={`How ${label} is calculated`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.stopPropagation();
          }
        }}
        className="inline-flex items-center justify-center w-5 h-5 rounded-full transition-colors cursor-pointer bg-transparent border-0 p-0 hover:bg-[var(--spark-surface-2)] focus-visible:outline focus-visible:outline-2"
        style={{
          color: open ? "var(--spark-text)" : "var(--spark-text-meta)",
        }}
      >
        <HelpCircle size={13} strokeWidth={1.85} aria-hidden="true" />
      </button>
      {canPortal && document.body
        ? createPortal(popoverNode, document.body)
        : popoverNode}
    </span>
  );
};

const SPARKLINE_WIDTH = 56;
const SPARKLINE_HEIGHT = 18;

const KpiTrendSparkline: React.FC<{
  values?: readonly number[] | null;
}> = ({ values }) => {
  const geom = computeInlineSparklineGeometry(
    values,
    SPARKLINE_WIDTH,
    SPARKLINE_HEIGHT,
  );
  if (!geom) return null;
  const stroke = geom.trendingUp
    ? "var(--spark-ok-ink)"
    : "var(--spark-text-meta)";

  return (
    <svg
      width={SPARKLINE_WIDTH}
      height={SPARKLINE_HEIGHT}
      viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
      aria-hidden="true"
      focusable="false"
      data-testid="fused-kpi-sparkline"
      data-trend={geom.trendingUp ? "up" : "neutral"}
      className="hidden sm:inline-block shrink-0"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={geom.points}
      />
      <circle
        cx={geom.lastPoint.x}
        cy={geom.lastPoint.y}
        r={1.8}
        fill={stroke}
      />
    </svg>
  );
};

/**
 * Hairline-divided KPI header band fused directly to the top of a chart card.
 * Clicking a KPI tab switches the active chart series below it while displaying
 * tabular numerals, delta pills, and optional plain-English formula explainers.
 */
export const FusedKpiHeaderBand: React.FC<FusedKpiHeaderBandProps> = ({
  items,
  activeKey = null,
  onSelect,
  ariaLabel = "Chart KPI metrics",
  className = "",
}) => {
  if (items.length === 0) return null;
  const interactive = typeof onSelect === "function";

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (!interactive || items.length < 2) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSelect(items[(idx + 1) % items.length].key);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSelect(items[(idx - 1 + items.length) % items.length].key);
    }
  };

  return (
    <div
      role={interactive ? "tablist" : undefined}
      aria-label={ariaLabel}
      data-fused-kpi-band="true"
      className={`grid ${fusedKpiGridClass(items.length)} overflow-visible ${className}`.trim()}
      style={{
        borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      {items.map((item, idx) => {
        const isActive = interactive && activeKey === item.key;
        const trimmedTip = item.infoTip?.trim() ?? "";
        const hasInfoTip = trimmedTip.length > 0;
        const hasExplainer = hasInfoTip || Boolean(item.explainSlot);
        const hasSparkline =
          !item.untracked &&
          computeInlineSparklineGeometry(
            item.sparkline,
            SPARKLINE_WIDTH,
            SPARKLINE_HEIGHT,
          ) !== null;

        const cellInner = (
          <>
            {interactive ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] transition-opacity duration-150"
                style={{
                  background: "var(--spark-lime)",
                  opacity: isActive ? 1 : 0,
                }}
              />
            ) : null}

            <div className="w-full min-w-0">
              <p
                className={`text-xs font-medium m-0 leading-snug ${
                  hasExplainer ? "pr-7" : ""
                }`.trim()}
                style={{
                  color: isActive
                    ? "var(--spark-text)"
                    : "var(--spark-text-secondary)",
                }}
              >
                {item.label}
              </p>
              <div
                className={`mt-1.5 display tab-num font-semibold leading-none ${
                  item.untracked
                    ? "text-sm font-normal"
                    : "text-xl sm:text-2xl"
                }`}
                style={{
                  color: item.untracked
                    ? "var(--spark-text-meta)"
                    : "var(--spark-text)",
                  letterSpacing: item.untracked ? undefined : "-0.03em",
                }}
              >
                {item.figure}
              </div>
            </div>

            {item.delta || hasSparkline ? (
              <div className="w-full mt-2 flex items-center justify-between gap-2 min-h-[20px]">
                <div className="min-w-0">
                  {item.delta ? (
                    <KpiDeltaBadge
                      direction={item.delta.direction}
                      label={item.delta.label}
                      sublabel={item.delta.sublabel}
                    />
                  ) : null}
                </div>
                {hasSparkline ? (
                  <KpiTrendSparkline values={item.sparkline} />
                ) : null}
              </div>
            ) : null}

            {item.note ? (
              <p
                className="text-[11px] tab-num m-0 mt-1.5 leading-snug w-full truncate"
                style={{ color: "var(--spark-text-meta)" }}
                title={typeof item.note === "string" ? item.note : undefined}
              >
                {item.note}
              </p>
            ) : null}
          </>
        );

        const explainerCorner = hasExplainer ? (
          <div
            data-testid="fused-kpi-explainer-slot"
            className="absolute top-3 right-3 sm:top-3.5 sm:right-3.5 z-10 flex items-center gap-1 opacity-65 group-hover/kpi:opacity-100 focus-within:opacity-100 transition-opacity duration-150"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.stopPropagation();
              }
            }}
          >
            {item.explainSlot ? (
              item.explainSlot
            ) : hasInfoTip ? (
              <KpiInfoPopover label={item.label} tip={trimmedTip} />
            ) : null}
          </div>
        ) : null;

        const cellStyle: React.CSSProperties = {
          background: isActive ? "var(--spark-surface-2)" : "transparent",
          borderLeft:
            idx > 0
              ? "1px solid var(--spark-hairline, var(--spark-border))"
              : undefined,
          borderTop:
            idx >= 2
              ? "1px solid var(--spark-hairline, var(--spark-border))"
              : undefined,
        };

        const resetTopBorderClass =
          idx < 2
            ? ""
            : items.length >= 5
              ? "lg:!border-t-0"
              : items.length === 4
                ? "lg:!border-t-0"
                : "sm:!border-t-0";

        if (interactive) {
          return (
            <div
              key={item.key}
              role="none"
              className={`group/kpi relative flex flex-col min-w-0 ${resetTopBorderClass}`}
              style={cellStyle}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelect(item.key)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                title={item.title}
                className="relative flex-1 flex flex-col items-start text-left w-full px-3.5 py-3 sm:px-4 sm:py-3.5 min-w-0 border-0 cursor-pointer bg-transparent transition-colors hover:bg-[var(--spark-surface-2)]"
              >
                {cellInner}
              </button>
              {explainerCorner}
            </div>
          );
        }

        return (
          <div
            key={item.key}
            title={item.title}
            className={`group/kpi relative flex flex-col items-start text-left px-3.5 py-3 sm:px-4 sm:py-3.5 min-w-0 ${resetTopBorderClass}`}
            style={cellStyle}
          >
            {cellInner}
            {explainerCorner}
          </div>
        );
      })}
    </div>
  );
};
