import React, { useRef, useState, type KeyboardEvent } from "react";
import type { StageUnit } from "./weeklyStageSeries";

/** Where Chart.js drew the bars, in px inside the plot box. */
export interface PlotArea {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The weekly chart by keyboard: one button per week, laid over the bars. The
 * mouse goes straight through to the canvas. Tab reaches the chart once, the
 * arrow keys move between weeks, Enter opens a week and Escape lets go of it.
 */
export const WeekFocusLayer: React.FC<{
  title: string;
  /** What each week or month says, in order. */
  labels: readonly string[];
  unit: StageUnit;
  area: PlotArea | null;
  onFocusWeek: (index: number | null) => void;
  onOpenWeek: (index: number) => void;
}> = ({ title, labels, unit, area, onFocusWeek, onOpenWeek }) => {
  const [active, setActive] = useState(labels.length - 1);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const last = labels.length - 1;
  const current = Math.min(active, last);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key === "Escape") {
      onFocusWeek(null);
      return;
    }
    const next = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(last, index + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons.current[next]?.focus();
  };

  return (
    <div
      role="group"
      aria-label={`${title}. Use the arrow keys to move between ${unit}s.`}
      className="absolute flex pointer-events-none print:hidden"
      style={area ?? { inset: 0 }}
      data-testid="week-focus-layer"
    >
      {labels.map((label, i) => (
        <button
          key={i}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          tabIndex={i === current ? 0 : -1}
          aria-label={label}
          className="flex-1 min-w-0 p-0 border-0 bg-transparent rounded-[4px] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-0 focus-visible:outline-[var(--spark-text)]"
          onFocus={() => {
            setActive(i);
            onFocusWeek(i);
          }}
          onBlur={() => onFocusWeek(null)}
          onKeyDown={(event) => onKeyDown(event, i)}
          onClick={() => onOpenWeek(i)}
        />
      ))}
    </div>
  );
};
