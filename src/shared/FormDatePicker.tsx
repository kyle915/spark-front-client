import React, { Suspense, lazy, useId, useState } from "react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { extractDatePart } from "@/utils";

const LazyDayPicker = lazy(
  () => import("@/components/pages/reports/LazyDayPicker"),
);

let dayPickerPreloadPromise: Promise<unknown> | null = null;

function preloadDayPicker(): void {
  if (!dayPickerPreloadPromise) {
    dayPickerPreloadPromise = import(
      "@/components/pages/reports/LazyDayPicker"
    ).catch(() => {
      dayPickerPreloadPromise = null;
    });
  }
}

const DATE_PRESETS: ReadonlyArray<{ label: string; offsetDays: number }> = [
  { label: "Today", offsetDays: 0 },
  { label: "Tomorrow", offsetDays: 1 },
  { label: "+7d", offsetDays: 7 },
];

const parseLocalDate = (datePart: string | undefined): Date | undefined => {
  if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return undefined;
  const [year, month, day] = datePart.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return undefined;
  }
  parsed.setHours(0, 0, 0, 0);
  return parsed;
};

interface FormDatePickerProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  placeholder: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  minToday?: boolean;
  minDaysFromToday?: number;
}

export default function FormDatePicker<T extends FieldValues>({
  name,
  control,
  label,
  placeholder,
  rules,
  disabled = false,
  minToday = false,
  minDaysFromToday,
}: FormDatePickerProps<T>) {
  const buttonId = useId();
  const safeId = buttonId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeName = String(name).replace(/[^a-zA-Z0-9_-]/g, "-");
  const popoverId = `${safeName}-${safeId}-popover`;
  const anchorVar = `--date-${safeName}-${safeId}`;

  const [hasOpened, setHasOpened] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });

  // Rules TypeScript compliance
  const combinedRules: RegisterOptions<T, Path<T>> = {
    ...rules,
  };

  const minimumDaysFromToday =
    typeof minDaysFromToday === "number"
      ? minDaysFromToday
      : minToday
        ? 0
        : null;

  const getOffsetDate = (daysFromToday: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + daysFromToday);
    return d;
  };

  const getMinimumDate = () => {
    if (minimumDaysFromToday === null) return null;
    return getOffsetDate(minimumDaysFromToday);
  };

  // Optional minToday validation
  const toDatePart = (value: string | Date) => {
    if (value instanceof Date) {
      const year = value.getFullYear();
      const month = String(value.getMonth() + 1).padStart(2, "0");
      const day = String(value.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
    return extractDatePart(value) ?? value;
  };

  if (minimumDaysFromToday !== null) {
    combinedRules.validate = (value: string) => {
      if (!value) return "Please select a valid date";
      const datePart = toDatePart(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart))
        return "Please select a valid date";

      const selected = parseLocalDate(datePart)?.getTime();
      if (selected === undefined) return "Please select a valid date";
      const minimumDate = getMinimumDate();

      if (!minimumDate) return true;
      return (
        selected >= minimumDate.getTime() ||
        "Date cannot be earlier than allowed"
      );
    };
  }

  const formatDate = (value: string | Date) => {
    const datePart = toDatePart(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
    const [year, month, day] = datePart.split("-");
    return `${month}/${day}/${year}`;
  };

  const closePopover = () => {
    const popoverElement = document.getElementById(popoverId);
    if (!popoverElement || !("hidePopover" in popoverElement)) return;
    (
      popoverElement as HTMLElement & {
        hidePopover: () => void;
      }
    ).hidePopover();
  };

  return (
    <Controller
      name={name}
      control={control}
      rules={combinedRules}
      render={({ field, fieldState: { error } }) => {
        const minimumDate = getMinimumDate();
        const rawPart = field.value ? toDatePart(field.value) : undefined;
        const currentDatePart =
          rawPart && /^\d{4}-\d{2}-\d{2}$/.test(rawPart) ? rawPart : undefined;
        const selectedDate = parseLocalDate(currentDatePart);

        return (
          <div className="space-y-1.5 w-full">
            {/* Label */}
            <label
              htmlFor={buttonId}
              className="block text-xs font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {label}
            </label>

            {/* Popover Button */}
            <div className="relative">
              <button
                id={buttonId}
                type="button"
                disabled={disabled}
                popoverTarget={popoverId}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-controls={popoverId}
                aria-invalid={error ? true : undefined}
                onPointerEnter={preloadDayPicker}
                onFocus={preloadDayPicker}
                onClick={preloadDayPicker}
                className={`spark-input w-full min-h-11 rounded-lg px-3.5 pr-12 flex items-center text-left text-sm focus:outline-none tab-num ${
                  disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"
                }`}
                style={
                  {
                    anchorName: anchorVar,
                    ...(error
                      ? { borderColor: "var(--spark-flag-ink)" }
                      : {}),
                  } as React.CSSProperties
                }
              >
                <span className={field.value ? "" : "opacity-55"}>
                  {field.value ? formatDate(field.value) : placeholder}
                </span>
              </button>

              {/* Icons */}
              <div className="absolute inset-y-0 right-0 flex items-center pr-2 gap-1 z-10">
                {field.value && !disabled && (
                  <button
                    type="button"
                    aria-label={`Clear ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      field.onChange("");
                    }}
                    className="rounded-md p-1 transition-colors spark-row-hover cursor-pointer"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    <X
                      className="w-4 h-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                )}
                <div
                  className="pointer-events-none pr-1"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      disabled ? "opacity-45" : "opacity-70"
                    } ${isOpen ? "rotate-180" : ""}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* Popover */}
            <div
              id={popoverId}
              popover="auto"
              role="dialog"
              aria-label={label}
              onToggle={(e) => {
                const opening = e.newState === "open";
                setIsOpen(opening);
                if (opening) {
                  preloadDayPicker();
                  setHasOpened(true);
                  setDisplayMonth(
                    selectedDate ?? minimumDate ?? getOffsetDate(0),
                  );
                }
              }}
              className="dropdown mt-2 w-[calc(100vw-2.5rem)] max-w-full overflow-hidden rounded-xl border p-3 sm:w-[320px]"
              style={
                {
                  positionAnchor: anchorVar,
                  background: "var(--spark-surface)",
                  borderColor: "var(--spark-border-strong, var(--spark-border))",
                  color: "var(--spark-text)",
                  boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.18))",
                } as React.CSSProperties
              }
            >
              {hasOpened ? (
                <Suspense
                  fallback={
                    <div
                      className="min-h-[268px] w-full rounded-lg spark-skeleton-bar"
                      aria-busy="true"
                      aria-label="Loading calendar"
                    />
                  }
                >
                  <LazyDayPicker
                    mode="single"
                    showOutsideDays
                    selected={selectedDate}
                    month={displayMonth}
                    onMonthChange={setDisplayMonth}
                    disabled={minimumDate ? { before: minimumDate } : undefined}
                    onSelect={(date) => {
                      if (!date) return;
                      field.onChange(toDatePart(date));
                      closePopover();
                    }}
                    className="w-full text-xs tab-num select-none"
                    classNames={{
                      root: "w-full",
                      months: "relative w-full",
                      month: "w-full space-y-2",
                      month_caption:
                        "flex h-8 items-center justify-center px-9 font-semibold text-sm text-[var(--spark-text)]",
                      caption_label: "text-sm font-semibold",
                      nav: "pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between",
                      button_previous:
                        "pointer-events-auto inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent text-[var(--spark-text-secondary)] transition-colors hover:bg-[var(--spark-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--spark-accent-rgb),0.45)]",
                      button_next:
                        "pointer-events-auto inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent text-[var(--spark-text-secondary)] transition-colors hover:bg-[var(--spark-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--spark-accent-rgb),0.45)]",
                      month_grid: "mt-1 w-full border-collapse",
                      weekdays: "grid grid-cols-7 mb-1",
                      weekday:
                        "py-1 text-center text-[11px] font-medium text-[var(--spark-text-meta)]",
                      weeks: "space-y-0.5",
                      week: "grid grid-cols-7",
                      day: "p-0 text-center",
                      day_button:
                        "mx-auto flex h-9 w-full max-w-9 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-xs font-medium text-[var(--spark-text)] transition-colors hover:bg-[var(--spark-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--spark-accent-rgb),0.45)]",
                      selected:
                        "[&>button]:bg-[var(--spark-lime)] [&>button]:text-[var(--spark-on-accent)] [&>button]:font-bold [&>button]:hover:bg-[var(--spark-lime)]",
                      today:
                        "[&>button]:font-bold [&>button]:underline [&>button]:underline-offset-2",
                      outside: "opacity-35",
                      disabled:
                        "opacity-30 [&>button]:cursor-not-allowed [&>button]:hover:bg-transparent",
                    }}
                    components={{
                      Chevron: ({ orientation }) =>
                        orientation === "left" ? (
                          <ChevronLeft
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronRight
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ),
                    }}
                  />
                </Suspense>
              ) : (
                <div className="min-h-[268px] w-full" aria-hidden="true" />
              )}

              {/* Footer actions */}
              <div
                className="mt-2.5 flex items-center justify-between gap-2 pt-2.5"
                style={{
                  borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex flex-wrap items-center gap-1">
                  {DATE_PRESETS.map((preset) => {
                    const targetDate = getOffsetDate(preset.offsetDays);
                    const targetPart = toDatePart(targetDate);
                    const isDisabled =
                      minimumDate != null &&
                      targetDate.getTime() < minimumDate.getTime();
                    const isActive = currentDatePart === targetPart;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          if (isDisabled) return;
                          field.onChange(targetPart);
                          closePopover();
                        }}
                        className="rounded-md px-2 py-1 text-xs font-medium transition-colors spark-row-hover cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{
                          background: isActive
                            ? "var(--spark-surface-2)"
                            : "transparent",
                          color: isActive
                            ? "var(--spark-text)"
                            : "var(--spark-text-secondary)",
                          border: isActive
                            ? "1px solid var(--spark-border-strong, var(--spark-border))"
                            : "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-xs font-medium spark-row-hover cursor-pointer shrink-0"
                  style={{ color: "var(--spark-flag-ink)" }}
                  onClick={() => {
                    field.onChange("");
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Error text */}
            {error && (
              <p
                role="alert"
                className="text-xs m-0"
                style={{ color: "var(--spark-flag-ink)" }}
              >
                {error.message}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}
