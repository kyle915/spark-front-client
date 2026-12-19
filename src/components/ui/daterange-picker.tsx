import { useState, useRef } from "react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  Calendar,
  ChevronDown,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isSameDay,
  isWithinInterval,
  isBefore,
  addMonths,
  subMonths,
  isToday,
} from "date-fns";
import type { DateRange } from "react-day-picker";

interface DateRangePickerProps {
  value?: DateRange;
  onChange?: (range: DateRange | undefined) => void;
  label?: string;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function MonthGrid({
  month,
  selected,
  hovered,
  onDayClick,
  onDayHover,
}: {
  month: Date;
  selected: DateRange | undefined;
  hovered: Date | null;
  onDayClick: (day: Date) => void;
  onDayHover: (day: Date | null) => void;
}) {
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  const days = eachDayOfInterval({ start, end });
  const startPad = getDay(start);

  const rangeEnd = selected?.from
    ? hovered && !selected.to
      ? hovered
      : selected.to
    : null;

  const rangeFrom = selected?.from ?? null;

  const isInRange = (day: Date) => {
    if (!rangeFrom || !rangeEnd) return false;
    const lo = isBefore(rangeFrom, rangeEnd) ? rangeFrom : rangeEnd;
    const hi = isBefore(rangeFrom, rangeEnd) ? rangeEnd : rangeFrom;
    return isWithinInterval(day, { start: lo, end: hi });
  };

  const isRangeStart = (day: Date) => !!rangeFrom && isSameDay(day, rangeFrom);

  const isRangeEnd = (day: Date) => !!rangeEnd && isSameDay(day, rangeEnd);

  return (
    <div className="min-w-0">
      <p className="text-center text-base font-bold text-spark-text mb-4 tracking-wide">
        {format(month, "MMMM yyyy")}
      </p>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 mb-2">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="text-center text-xs font-semibold text-spark-meta py-1.5"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Days */}
      <div className="grid grid-cols-7 gap-y-0.5">
        {/* Leading empty cells */}
        {Array.from({ length: startPad }).map((_, i) => (
          <div key={`pad-${i}`} className="h-9" />
        ))}

        {days.map((day) => {
          const inRange = isInRange(day);
          const rangeStart = isRangeStart(day);
          const rangeFinish = isRangeEnd(day);
          const today = isToday(day);
          const isDaySelected = rangeStart || rangeFinish;

          return (
            <button
              type="button"
              key={day.toISOString()}
              aria-label={format(day, "EEEE, MMMM d, yyyy")}
              aria-pressed={isDaySelected}
              aria-current={today ? "date" : undefined}
              className={[
                "spark-focus-ring relative flex items-center justify-center h-9 w-full cursor-pointer text-sm select-none transition-colors duration-100 border-0",
                inRange && !isDaySelected
                  ? "bg-spark-surface-2 text-spark-text"
                  : "",
                rangeStart && !rangeFinish
                  ? "rounded-l-full bg-spark-text text-spark-bg font-bold"
                  : "",
                rangeFinish && !rangeStart
                  ? "rounded-r-full bg-spark-text text-spark-bg font-bold"
                  : "",
                rangeStart && rangeFinish
                  ? "rounded-full bg-spark-text text-spark-bg font-bold"
                  : "",
                !isDaySelected && !inRange
                  ? "bg-transparent hover:bg-spark-surface-2 rounded-full text-spark-text"
                  : "",
                today && !isDaySelected
                  ? "font-bold text-spark-text underline underline-offset-2"
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onDayClick(day)}
              onMouseEnter={() => onDayHover(day)}
              onMouseLeave={() => onDayHover(null)}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DateRangePicker({
  value,
  onChange,
  label = "Date Range",
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [hovered, setHovered] = useState<Date | null>(null);
  const [viewMonth, setViewMonth] = useState<Date>(value?.from ?? new Date());
  const containerRef = useRef<HTMLDivElement>(null);

  useDismissableLayer(isOpen, () => setIsOpen(false), containerRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const handleDayClick = (day: Date) => {
    if (!value?.from || (value.from && value.to)) {
      // Start fresh selection
      onChange?.({ from: day, to: undefined });
    } else {
      // Complete the range
      const from = value.from;
      if (isBefore(day, from)) {
        onChange?.({ from: day, to: from });
      } else {
        onChange?.({ from, to: day });
      }
      setIsOpen(false);
    }
  };

  const clearRange = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange?.(undefined);
  };

  const formattedLabel = () => {
    if (!value?.from) return "Select Date Range";
    if (!value.to) return format(value.from, "MMM dd, yyyy");
    return `${format(value.from, "MMM dd, yyyy")} – ${format(value.to, "MMM dd, yyyy")}`;
  };

  const nextMonth = () => setViewMonth((m) => addMonths(m, 1));
  const prevMonth = () => setViewMonth((m) => subMonths(m, 1));

  return (
    <div className="form-control w-full" ref={containerRef}>
      {/* Label */}
      <label className="label">
        <span className="label-text">{label}</span>
      </label>

      {/* Trigger */}
      <div className="relative">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          onClick={() => setIsOpen((o) => !o)}
          className="w-full min-h-11 bg-spark-surface border border-spark-border text-spark-text rounded-full px-4 pr-12 flex items-center gap-2 text-sm text-left cursor-pointer transition-colors hover:bg-spark-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/25"
        >
          <Calendar className="h-4 w-4 text-spark-meta shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span
            className={
              value?.from ? "text-spark-text" : "text-spark-meta"
            }
          >
            {formattedLabel()}
          </span>
        </button>

        {/* Right icons */}
        <div className="absolute inset-y-0 right-0 flex items-center pr-2 gap-1">
          {value?.from && (
            <button
              type="button"
              aria-label="Clear date range"
              onClick={clearRange}
              className="p-1 hover:bg-spark-surface-2 rounded-full text-spark-meta hover:text-spark-text transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            </button>
          )}
          <div className="pointer-events-none pr-1">
            <ChevronDown
              className={`w-5 h-5 transition-transform opacity-70 ${isOpen ? "rotate-180" : ""}`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Dropdown Calendar */}
        {isOpen && (
          <div
            role="dialog"
            aria-label={label}
            className="spark-popover absolute z-50 right-0 mt-2 bg-spark-surface border border-spark-border text-spark-text rounded-2xl p-4 sm:p-6 w-[min(580px,calc(100vw-24px))] max-h-[80dvh] overflow-y-auto"
          >
            {/* Navigation header — outside month grids */}
            <div className="flex items-center justify-between mb-5 sm:mb-6">
              <button
                type="button"
                aria-label="Previous month"
                onClick={prevMonth}
                className="p-2 rounded-full hover:bg-spark-surface-2 text-spark-meta hover:text-spark-text transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" strokeWidth={1.85} aria-hidden="true" />
              </button>

              <span className="text-sm font-semibold text-spark-meta tab-num">
                {format(viewMonth, "yyyy")}
              </span>

              <button
                type="button"
                aria-label="Next month"
                onClick={nextMonth}
                className="p-2 rounded-full hover:bg-spark-surface-2 text-spark-meta hover:text-spark-text transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" strokeWidth={1.85} aria-hidden="true" />
              </button>
            </div>

            {/* Responsive month grids: 1 column on < sm, 2 columns on sm+ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-spark-border gap-6 sm:gap-0">
              <div className="sm:pr-6">
                <MonthGrid
                  month={viewMonth}
                  selected={value}
                  hovered={hovered}
                  onDayClick={handleDayClick}
                  onDayHover={setHovered}
                />
              </div>
              <div className="pt-4 sm:pt-0 border-t sm:border-t-0 border-spark-border sm:pl-6">
                <MonthGrid
                  month={addMonths(viewMonth, 1)}
                  selected={value}
                  hovered={hovered}
                  onDayClick={handleDayClick}
                  onDayHover={setHovered}
                />
              </div>
            </div>

            {/* Footer hint */}
            <div className="mt-5 pt-4 border-t border-spark-border flex items-center justify-center gap-2">
              <span className="text-xs text-spark-meta">
                {!value?.from
                  ? "Click a day to select the start date"
                  : !value.to
                    ? "Now click to select the end date"
                    : `${format(value.from, "MMM dd, yyyy")} – ${format(value.to, "MMM dd, yyyy")}`}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
