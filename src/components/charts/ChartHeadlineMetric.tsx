import { memo } from "react";
import { CountReel } from "@/motion/CountReel";
import { KpiDeltaBadge } from "@/motion/StudioKpiCard";
import type { WeeklyScrubReadout } from "./weeklyScrubMath";

export interface ChartHeadlineMetricProps {
  readout: WeeklyScrubReadout;
  unitLabel?: string;
  className?: string;
}

/**
 * Isolated, memoized headline KPI lockup for scrubbable weekly charts.
 * Pairs `CountReel` (`@number-flow/react`) with period context and `KpiDeltaBadge`
 * inside a fixed-min-height baseline row so scrubbing never causes layout shift.
 */
export const ChartHeadlineMetric = memo(function ChartHeadlineMetric({
  readout,
  unitLabel,
  className,
}: ChartHeadlineMetricProps) {
  return (
    <div
      className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 min-h-[2.25rem] ${className ?? ""}`.trim()}
      aria-live="polite"
    >
      <div className="flex items-baseline gap-2 min-w-0">
        <CountReel
          value={readout.value}
          className="display text-2xl font-semibold leading-none tab-num"
          style={{ color: "var(--spark-text)", letterSpacing: "-0.03em" }}
        />
        {unitLabel ? (
          <span
            className="text-xs font-medium whitespace-nowrap"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {unitLabel}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-h-[1.5rem]">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium tab-num whitespace-nowrap transition-colors duration-150"
          style={{
            color: readout.isHovering
              ? "var(--spark-text)"
              : "var(--spark-text-secondary)",
          }}
        >
          {readout.isHovering ? (
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 rounded-full shrink-0"
              style={{ background: "var(--spark-ok-ink, var(--spark-lime))" }}
            />
          ) : null}
          <span>{readout.contextLabel}</span>
        </span>

        {readout.delta ? (
          <KpiDeltaBadge
            direction={readout.delta.direction}
            label={readout.delta.label}
            sublabel={readout.delta.sublabel}
          />
        ) : readout.note ? (
          <span
            className="inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium tab-num whitespace-nowrap"
            style={{
              background: "var(--spark-surface)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            {readout.note}
          </span>
        ) : null}
      </div>
    </div>
  );
});
