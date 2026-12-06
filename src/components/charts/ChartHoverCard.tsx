import React from "react";
import type { HoverComparisonCardData } from "@/lib/sparkChart";

export interface ChartHoverCardProps {
  data: HoverComparisonCardData;
  /** Horizontal anchor within the chart container, 0–100 (%). */
  xPct?: number;
  className?: string;
}

/**
 * Rich external HTML hover card with aligned Current | Prior | Variance columns
 * and an optional "In progress" badge for provisional current-week points.
 */
export const ChartHoverCard: React.FC<ChartHoverCardProps> = ({
  data,
  xPct = 50,
  className = "",
}) => {
  const clampedX = Math.max(8, Math.min(92, Number.isFinite(xPct) ? xPct : 50));
  const translateX =
    clampedX > 72 ? "-100%" : clampedX < 28 ? "0%" : "-50%";

  const varianceColor =
    data.direction === "up"
      ? "var(--spark-ok-ink)"
      : data.direction === "down"
        ? "var(--spark-orange)"
        : "var(--spark-text-secondary)";

  return (
    <div
      role="status"
      aria-live="polite"
      data-chart-hover-card="true"
      className={`pointer-events-none absolute top-1 z-30 rounded-[10px] px-3 py-2 tab-num ${className}`.trim()}
      style={{
        left: `${clampedX}%`,
        transform: `translateX(${translateX})`,
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2, 0 8px 24px rgba(0, 0, 0, 0.14))",
        minWidth: 210,
        maxWidth: 300,
      }}
    >
      <div
        className="flex items-center justify-between gap-2 pb-1.5 mb-1.5"
        style={{
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <span
          className="text-xs font-semibold truncate"
          style={{ color: "var(--spark-text)" }}
        >
          {data.title}
        </span>
        {data.isProvisional ? (
          <span
            className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            In progress
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-x-3 gap-y-0.5">
        <div className="min-w-0">
          <div
            className="text-[10px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Current
          </div>
          <div
            className="text-xs font-bold mt-0.5 whitespace-nowrap"
            style={{ color: "var(--spark-text)" }}
          >
            {data.currentFormatted}
          </div>
        </div>

        <div className="min-w-0">
          <div
            className="text-[10px] font-medium truncate"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {data.priorColumnLabel}
          </div>
          <div
            className="text-xs font-semibold mt-0.5 whitespace-nowrap"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {data.priorFormatted}
          </div>
        </div>

        <div className="min-w-0 text-right">
          <div
            className="text-[10px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Variance
          </div>
          <div
            className="text-xs font-bold mt-0.5 whitespace-nowrap"
            style={{ color: varianceColor }}
          >
            {data.varianceFormatted}
          </div>
          {data.varianceDeltaAbs && data.varianceFormatted !== "—" ? (
            <div
              className="text-[10px] whitespace-nowrap"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {data.varianceDeltaAbs}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
