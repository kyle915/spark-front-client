import React, { useId } from "react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";
import { ChevronDown, X } from "lucide-react";
import { extractDatePart } from "@/utils";

let callyPromise: Promise<unknown> | null = null;

// eslint-disable-next-line react-refresh/only-export-components
export function ensureCallyLoaded(): Promise<unknown> {
  if (!callyPromise) {
    callyPromise = import("cally").catch(() => {
      callyPromise = null;
    });
  }
  return callyPromise;
}

const DATE_PRESETS: ReadonlyArray<{ label: string; offsetDays: number }> = [
  { label: "Today", offsetDays: 0 },
  { label: "Tomorrow", offsetDays: 1 },
  { label: "+7d", offsetDays: 7 },
];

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
  const popoverId = `${name}-popover`;
  const anchorVar = `--${name}`;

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

      const [year, month, day] = datePart.split("-").map(Number);
      const selected = new Date(year, month - 1, day).setHours(0, 0, 0, 0);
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
        const currentDatePart =
          field.value && /^\d{4}-\d{2}-\d{2}$/.test(toDatePart(field.value))
            ? toDatePart(field.value)
            : undefined;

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
                aria-invalid={error ? true : undefined}
                onPointerEnter={() => {
                  void ensureCallyLoaded();
                }}
                onFocus={() => {
                  void ensureCallyLoaded();
                }}
                onClick={() => {
                  void ensureCallyLoaded();
                }}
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
                    }`}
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
              onToggle={(e) => {
                if (e.newState === "open") {
                  void ensureCallyLoaded();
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
              <calendar-date
                locale="en"
                className="cally mx-auto"
                style={
                  {
                    color: "var(--spark-text)",
                    "--color-accent": "var(--spark-lime)",
                    "--color-text-on-accent": "var(--spark-on-accent)",
                  } as React.CSSProperties
                }
                value={currentDatePart}
                min={
                  minimumDaysFromToday !== null
                    ? toDatePart(minimumDate ?? new Date())
                    : undefined
                }
                ref={(el: HTMLElement | null) => {
                  if (el) {
                    el.onchange = (e: Event) => {
                      const target = e.target as HTMLInputElement | null;
                      if (target?.value) {
                        field.onChange(target.value);
                        closePopover();
                      }
                    };
                  }
                }}
              >
                {/* @ts-expect-error - React SVGProps is missing standard 'slot' attribute */}
                <svg aria-label="Previous" className="fill-current w-4 h-4" slot="previous" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M15.75 19.5 8.25 12l7.5-7.5"></path></svg>
                {/* @ts-expect-error - React SVGProps is missing standard 'slot' attribute */}
                <svg aria-label="Next" className="fill-current w-4 h-4" slot="next" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="m8.25 4.5 7.5 7.5-7.5 7.5"></path></svg>
                <calendar-month></calendar-month>
              </calendar-date>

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
