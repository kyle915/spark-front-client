import React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export interface QuickPeekQueueStepperProps {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  prevAriaLabel?: string;
  nextAriaLabel?: string;
}

/**
 * Compact queue triage stepper (`"4 of 38"` + `↑`/`↓`, keyboard `K`/`J`)
 * shared across Request Quick-Peek and Recap Quick-Peek drawers.
 */
export const QuickPeekQueueStepper: React.FC<QuickPeekQueueStepperProps> = ({
  index,
  total,
  onPrev,
  onNext,
  prevAriaLabel = "Previous row (k)",
  nextAriaLabel = "Next row (j)",
}) => {
  if (total <= 1) return null;
  const safeIndex = Math.max(0, Math.min(total - 1, index));
  const hasPrev = safeIndex > 0;
  const hasNext = safeIndex < total - 1;

  return (
    <div
      className="inline-flex items-center gap-1"
      role="group"
      aria-label="Queue navigation"
    >
      <span
        className="text-xs tab-num px-1.5 select-none whitespace-nowrap"
        style={{
          color: "var(--spark-text-meta)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {safeIndex + 1} of {total}
      </span>
      <button
        type="button"
        disabled={!hasPrev}
        onClick={onPrev}
        aria-label={prevAriaLabel}
        title={`${prevAriaLabel} · ↑ / K`}
        className="w-7 h-7 rounded-[7px] grid place-items-center transition hover:opacity-90 disabled:opacity-35 cursor-pointer disabled:cursor-default"
        style={{
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text)",
          background: "var(--spark-surface-2)",
        }}
      >
        <ChevronUp size={14} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        disabled={!hasNext}
        onClick={onNext}
        aria-label={nextAriaLabel}
        title={`${nextAriaLabel} · ↓ / J`}
        className="w-7 h-7 rounded-[7px] grid place-items-center transition hover:opacity-90 disabled:opacity-35 cursor-pointer disabled:cursor-default"
        style={{
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text)",
          background: "var(--spark-surface-2)",
        }}
      >
        <ChevronDown size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
};

export default QuickPeekQueueStepper;
