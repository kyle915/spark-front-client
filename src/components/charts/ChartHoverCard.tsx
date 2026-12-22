import React from "react";
import { seriesColor, type HoverComparisonCardData } from "@/lib/sparkChart";

export interface ChartHoverCardOverlay {
  label: string;
  value: string;
  deltaText?: string | null;
  color?: string;
}

export interface ChartHoverCardProps {
  data: HoverComparisonCardData;
  /** Optional secondary dual-axis overlay readout rendered beneath a hairline divider. */
  overlay?: ChartHoverCardOverlay | null;
  /** Days the bar covers, for weeks only partly inside the range ("Nov 22 – Nov 23"). */
  coverage?: string | null;
  /** "Thanksgiving, Nov 26" for a week with a US holiday in it. */
  holiday?: string | null;
  /** Shown in place of the figures when the week has nothing to report yet. */
  emptyNote?: string | null;
  /** Horizontal anchor within the chart container, 0–100 (%). */
  xPct?: number;
  className?: string;
}

/**
 * Rich external HTML hover card with aligned Current | Prior | Variance columns,
 * an optional "In progress" badge for provisional current-week points, an
 * optional dual-axis secondary overlay row, and mobile top-docking (`< sm`).
 */
export const ChartHoverCard: React.FC<ChartHoverCardProps> = ({
  data,
  overlay = null,
  coverage = null,
  holiday = null,
  emptyNote = null,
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

  const overlayColor = overlay?.color || seriesColor(0);
  const overlayDeltaColor = overlay?.deltaText?.startsWith("+")
    ? "var(--spark-ok-ink)"
    : overlay?.deltaText?.startsWith("-")
      ? "var(--spark-orange)"
      : "var(--spark-text-meta)";

  return (
    <div
      role="status"
      aria-live="polite"
      data-chart-hover-card="true"
      className={`pointer-events-none rounded-[10px] px-3 py-2 tab-num max-sm:static max-sm:w-full max-sm:mb-2 max-sm:translate-x-0 max-sm:min-w-0 max-sm:max-w-none sm:absolute sm:top-1 sm:z-30 sm:min-w-[210px] sm:max-w-[300px] sm:left-[var(--spark-hover-left)] sm:[transform:translateX(var(--spark-hover-tx))] ${className}`.trim()}
      style={
        {
          "--spark-hover-left": `${clampedX}%`,
          "--spark-hover-tx": translateX,
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2, 0 8px 24px rgba(0, 0, 0, 0.14))",
        } as React.CSSProperties
      }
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
            className="inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap shrink-0"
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

      {coverage ? (
        <p className="text-xs m-0 mb-1.5" style={{ color: "var(--spark-text-secondary)" }}>
          Covers {coverage} only
        </p>
      ) : null}

      {holiday ? (
        <p className="text-xs m-0 mb-1.5" style={{ color: "var(--spark-text-secondary)" }}>
          {holiday}
        </p>
      ) : null}

      {emptyNote ? (
        <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text)" }}>
          {emptyNote}
        </p>
      ) : (
      <div className="grid grid-cols-3 gap-x-3 gap-y-0.5">
        <div className="min-w-0">
          <div
            className="text-xs font-medium"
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
            className="text-xs font-medium truncate"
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
            className="text-xs font-medium"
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
              className="text-xs whitespace-nowrap"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {data.varianceDeltaAbs}
            </div>
          ) : null}
        </div>
      </div>
      )}

      {overlay && !emptyNote ? (
        <div
          data-chart-hover-overlay="true"
          className="mt-1.5 pt-1.5 flex items-center justify-between gap-2.5"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden="true"
              className="inline-block w-2 h-2 rounded-full shrink-0"
              style={{ background: overlayColor }}
            />
            <span
              className="text-xs font-medium truncate"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {overlay.label}
            </span>
          </span>
          <span className="inline-flex items-baseline gap-1.5 shrink-0 whitespace-nowrap">
            <span
              className="text-xs font-bold"
              style={{ color: "var(--spark-text)" }}
            >
              {overlay.value}
            </span>
            {overlay.deltaText ? (
              <span
                className="text-xs font-semibold"
                style={{ color: overlayDeltaColor }}
              >
                {overlay.deltaText}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
};
