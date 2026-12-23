import React from "react";
import { seriesColor } from "@/lib/sparkChart";

export interface ChartHoverCardOverlay {
  label: string;
  value: string;
  /** What the same measure was in the week or period compared with ("was 100"). */
  priorText?: string | null;
  color?: string;
}

/** One week beside what it is compared with. Both raw values, no change figure. */
export interface WeekCardData {
  title: string;
  isProvisional?: boolean;
  currentFormatted: string;
  priorColumnLabel?: string | null;
  priorFormatted?: string | null;
}

export interface ChartHoverCardProps {
  data: WeekCardData;
  /** How the value was made: "412 sampled / 10 demos". */
  detail?: string | null;
  /** Optional secondary dual-axis overlay readout rendered beneath a hairline divider. */
  overlay?: ChartHoverCardOverlay | null;
  /** Days the bar covers, for weeks only partly inside the range ("Nov 22 – Nov 23"). */
  coverage?: string | null;
  /** "Thanksgiving, Nov 26" for a week with a US holiday in it. */
  holiday?: string | null;
  /** Shown in place of the week's figure when nothing was recorded. */
  emptyNote?: string | null;
  /** Horizontal anchor within the chart container, 0–100 (%). */
  xPct?: number;
  className?: string;
}

/**
 * The weekly chart's hover card: this week, what it is compared with, how the
 * figure was made, and the holiday or note that falls in the week. On phones it
 * sits above the plot, clear of the bars, and the plot keeps its size.
 */
export const ChartHoverCard: React.FC<ChartHoverCardProps> = ({
  data,
  detail = null,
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

  const overlayColor = overlay?.color || seriesColor(0);

  return (
    <div
      role="status"
      aria-live="polite"
      data-chart-hover-card="true"
      className={`pointer-events-none rounded-[10px] px-3 py-2 tab-num absolute z-20 max-sm:bottom-full max-sm:inset-x-0 max-sm:mb-1 sm:top-1 sm:min-w-[210px] sm:max-w-[300px] sm:left-[var(--spark-hover-left)] sm:[transform:translateX(var(--spark-hover-tx))] ${className}`.trim()}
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

      <div className={`grid gap-x-4 ${data.priorColumnLabel ? "grid-cols-2" : "grid-cols-1"}`}>
        <div className="min-w-0">
          <div className="text-xs font-medium" style={{ color: "var(--spark-text-meta)" }}>
            Current
          </div>
          <div
            className={`text-xs font-bold mt-0.5 ${emptyNote ? "" : "whitespace-nowrap"}`.trim()}
            style={{ color: "var(--spark-text)" }}
          >
            {emptyNote || data.currentFormatted}
          </div>
        </div>

        {data.priorColumnLabel ? (
          <div className="min-w-0">
            <div
              className="text-xs font-medium truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {data.priorColumnLabel}
            </div>
            <div
              className="text-xs font-semibold mt-0.5"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {data.priorFormatted}
            </div>
          </div>
        ) : null}
      </div>

      {detail ? (
        <p className="text-xs m-0 mt-1.5" style={{ color: "var(--spark-text-secondary)" }}>
          {detail}
        </p>
      ) : null}

      {overlay ? (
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
            {overlay.priorText ? (
              <span className="text-xs font-medium" style={{ color: "var(--spark-text-meta)" }}>
                {overlay.priorText}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
};
