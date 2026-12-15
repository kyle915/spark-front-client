import { AlertTriangle, Clock } from "lucide-react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";
import { useId, useRef, useState } from "react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

interface FormInputTimeProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const PERIODS: readonly ("AM" | "PM")[] = ["AM", "PM"];
const COMMON_SHIFT_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "11:00 AM", value: "11:00" },
  { label: "12:00 PM", value: "12:00" },
  { label: "3:00 PM", value: "15:00" },
  { label: "4:00 PM", value: "16:00" },
];

const FormInputTime = <T extends FieldValues>({
  name,
  control,
  label,
  placeholder = "Select time",
  rules,
  disabled = false,
}: FormInputTimeProps<T>) => {
  const inputId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // 1) Convert HH:mm → 12h components
  const parseTime = (time24?: string | null) => {
    if (!time24) return { hour: 12, minute: 0, period: "AM" as "AM" | "PM" };

    const [hourStr, minuteStr] = time24.split(":");
    const hour24 = parseInt(hourStr ?? "0", 10);
    const minute = parseInt(minuteStr ?? "0", 10);

    let hour12 = hour24 % 12;
    if (hour12 === 0) hour12 = 12;

    const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
    return { hour: hour12, minute, period };
  };

  // 2) Convert 12h components → HH:mm
  const formatTime = (hour: number, minute: number, period: "AM" | "PM") => {
    let hour24 = hour;

    if (period === "AM") {
      if (hour24 === 12) hour24 = 0;
    } else {
      if (hour24 !== 12) hour24 += 12;
    }

    return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(
      2,
      "0",
    )}`;
  };

  // 3) Visual display
  const formatDisplay = (
    hour: number,
    minute: number,
    period: "AM" | "PM",
    rawValue?: string,
  ) => {
    if (!rawValue) return placeholder;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(
      2,
      "0",
    )} ${period}`;
  };

  useDismissableLayer(isOpen && !disabled, () => setIsOpen(false), popoverRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  // Scroll Pickers
  const ScrollPicker = ({
    items,
    selected,
    onChange,
    columnLabel,
  }: {
    items: readonly (number | string)[];
    selected: number | string;
    onChange: (value: number | string) => void;
    columnLabel: string;
  }) => (
    <div className="flex flex-col min-w-0">
      <span
        className="text-[11px] font-medium text-center pb-1.5"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {columnLabel}
      </span>
      <div className="h-36 overflow-y-auto scroll-smooth snap-y snap-mandatory space-y-0.5 pr-0.5">
        {items.map((item) => {
          const isSelected = item === selected;
          return (
            <button
              key={item}
              type="button"
              onClick={() => onChange(item)}
              aria-pressed={isSelected}
              className={`w-full h-8 flex items-center justify-center cursor-pointer snap-center rounded-lg text-sm transition-colors tab-num ${
                isSelected ? "font-semibold" : "spark-row-hover"
              }`}
              style={
                isSelected
                  ? {
                      background: "var(--spark-lime)",
                      color: "var(--spark-on-accent)",
                    }
                  : {
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                    }
              }
            >
              {typeof item === "number"
                ? String(item).padStart(2, "0")
                : item.toString()}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Controller
      name={name}
      control={control}
      rules={rules}
      render={({ field, fieldState: { error } }) => {
        const { hour, minute, period } = parseTime(field.value);
        const minuteOptions = Array.from(
          new Set(
            field.value && Number.isFinite(minute) && minute >= 0 && minute < 60
              ? [0, 30, minute]
              : [0, 30],
          ),
        ).sort((a, b) => a - b);

        const handleChange = (
          type: "hour" | "minute" | "period",
          value: number | string,
        ) => {
          const current = parseTime(field.value);
          const next = {
            ...current,
            [type]: type === "period" ? (value as "AM" | "PM") : Number(value),
          };

          field.onChange(formatTime(next.hour, next.minute, next.period));
        };

        const handleNow = () => {
          const now = new Date();
          const h = now.getHours();
          const m = now.getMinutes();
          const h12 = h % 12 || 12;
          const p: "AM" | "PM" = h >= 12 ? "PM" : "AM";

          field.onChange(formatTime(h12, m, p));
        };

        const handleClear = () => field.onChange("");

        return (
          <div className="space-y-1.5 w-full">
            <label
              htmlFor={inputId}
              className="block text-xs font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {label}
            </label>

            <div className="relative" ref={popoverRef}>
              <input
                id={inputId}
                type="text"
                value={formatDisplay(hour, minute, period, field.value)}
                readOnly
                aria-invalid={error ? true : undefined}
                onClick={() => !disabled && setIsOpen((prev) => !prev)}
                disabled={disabled}
                className={`spark-input w-full rounded-lg px-3.5 py-2.5 pr-9 text-sm min-h-[40px] focus:outline-none tab-num ${
                  disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"
                }`}
                style={
                  error
                    ? { borderColor: "var(--spark-flag-ink)" }
                    : undefined
                }
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 ${
                  disabled ? "opacity-40" : "opacity-65"
                }`}
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <Clock size={15} strokeWidth={1.75} />
              </span>

              {isOpen && !disabled && (
                <div
                  className="absolute left-0 mt-2 rounded-xl p-3 w-full min-w-[240px] max-w-xs z-50 spark-popover"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border-strong, var(--spark-border))",
                    color: "var(--spark-text)",
                  }}
                >
                  {/* 1-click common demo shift presets */}
                  <div
                    className="grid grid-cols-2 gap-1 pb-2.5 mb-2.5"
                    style={{
                      borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    {COMMON_SHIFT_PRESETS.map((preset) => {
                      const isActive = field.value === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => {
                            field.onChange(preset.value);
                            setIsOpen(false);
                          }}
                          className={`rounded-md px-2 py-1 text-xs tab-num cursor-pointer transition-colors ${
                            isActive ? "font-semibold" : "font-medium spark-row-hover"
                          }`}
                          style={
                            isActive
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                  border: "1px solid transparent",
                                }
                              : {
                                  background: "transparent",
                                  color: "var(--spark-text-secondary)",
                                  border:
                                    "1px solid var(--spark-hairline, var(--spark-border))",
                                }
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-3 gap-2 mb-3">
                    {/* Hours */}
                    <ScrollPicker
                      columnLabel="Hour"
                      items={HOURS}
                      selected={hour}
                      onChange={(v) => handleChange("hour", v)}
                    />

                    {/* Minutes (30-min slots; preserves any existing custom minute) */}
                    <ScrollPicker
                      columnLabel="Min"
                      items={minuteOptions}
                      selected={minute}
                      onChange={(v) => handleChange("minute", v)}
                    />

                    {/* AM/PM */}
                    <ScrollPicker
                      columnLabel="Period"
                      items={PERIODS}
                      selected={period}
                      onChange={(v) => handleChange("period", v)}
                    />
                  </div>
                  <div
                    className="flex items-center justify-between pt-2.5"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <button
                      type="button"
                      onClick={handleNow}
                      className="rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      Now
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleClear}
                        className="rounded-md px-2 py-1 text-xs font-medium cursor-pointer spark-row-hover"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        Clear
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer spark-row-hover"
                        style={{
                          color: "var(--spark-text)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Overnight-time guardrail: this picker defaults to AM and lets
                you pick any hour, so "3 + 00" with the period left on AM
                silently yields 3:00 AM. Activations are essentially never
                overnight, so a 12am–5:59am selection is almost always an
                AM/PM mix-up (the REQ-1072 "3:00 AM" report). Soft, inline,
                non-blocking — nudges the user to re-check AM vs PM. */}
            {field.value && period === "AM" && (hour === 12 || hour <= 5) && (
              <p
                className="text-xs m-0 inline-flex items-start gap-1.5"
                style={{ color: "var(--spark-warn-ink)" }}
              >
                <AlertTriangle
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 mt-0.5"
                />
                <span>
                  {formatDisplay(hour, minute, period, field.value)} is an overnight time — most activations run during the day. Double-check AM vs PM.
                </span>
              </p>
            )}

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
};

export default FormInputTime;
