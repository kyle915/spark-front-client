import React from "react";
import { LeafTabs } from "@/motion/LeafTabs";
import { PILOT_RANGE_OPTIONS, type PilotRangeKey } from "./pilotPeriodFilter";

export interface PilotPeriodBarProps {
  range: PilotRangeKey;
  onRangeChange: (next: PilotRangeKey) => void;
  customStart: string;
  onCustomStartChange: (next: string) => void;
  customEnd: string;
  onCustomEndChange: (next: string) => void;
  ariaLabel?: string;
}

export const PilotPeriodBar: React.FC<PilotPeriodBarProps> = ({
  range,
  onRangeChange,
  customStart,
  onCustomStartChange,
  customEnd,
  onCustomEndChange,
  ariaLabel = "Reporting date window",
}) => (
  <div className="flex flex-wrap items-center gap-2">
    <LeafTabs
      size="sm"
      ariaLabel={ariaLabel}
      options={PILOT_RANGE_OPTIONS}
      value={range}
      onChange={onRangeChange}
    />
    {range === "custom" ? (
      <div className="inline-flex flex-wrap items-center gap-1.5 text-xs">
        <input
          type="date"
          aria-label="Period start date"
          value={customStart}
          onChange={(e) => onCustomStartChange(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg tab-num border border-spark-border bg-[var(--spark-field-bg,var(--spark-surface))] text-spark-text"
        />
        <span className="text-spark-meta">to</span>
        <input
          type="date"
          aria-label="Period end date"
          value={customEnd}
          onChange={(e) => onCustomEndChange(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg tab-num border border-spark-border bg-[var(--spark-field-bg,var(--spark-surface))] text-spark-text"
        />
      </div>
    ) : null}
  </div>
);

export default PilotPeriodBar;
