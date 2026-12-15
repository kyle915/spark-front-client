import { Controller } from "react-hook-form";
import type { Control, FieldValues, Path, RegisterOptions } from "react-hook-form";

interface FormCheckboxProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
}

const FormCheckbox = <T extends FieldValues>({
  name,
  control,
  label,
  rules,
  disabled = false,
}: FormCheckboxProps<T>) => (
  <Controller
    name={name}
    control={control}
    rules={rules}
    render={({ field, fieldState: { error } }) => {
      const checked = !!field.value;
      return (
        <div className="space-y-1">
          <label
            className="flex items-center justify-between gap-3 py-1.5 cursor-pointer select-none"
            style={disabled ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
          >
            {label ? (
              <span
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {label}
              </span>
            ) : null}
            <span className="relative inline-flex items-center shrink-0">
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) => field.onChange(event.target.checked)}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                data-testid={String(name)}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className="w-9 h-5 rounded-full relative transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--spark-focus-ring)] peer-focus-visible:ring-offset-1"
                style={{
                  background: checked
                    ? "var(--spark-lime)"
                    : "var(--spark-surface-2)",
                  border: error
                    ? "1px solid var(--spark-flag-ink)"
                    : checked
                      ? "1px solid var(--spark-lime)"
                      : "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="block w-3.5 h-3.5 rounded-full transition-transform duration-150"
                  style={{
                    position: "absolute",
                    top: "2px",
                    left: "2px",
                    transform: checked ? "translateX(16px)" : "translateX(0px)",
                    background: checked
                      ? "var(--spark-on-accent)"
                      : "var(--spark-text-meta)",
                  }}
                />
              </span>
            </span>
          </label>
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

export default FormCheckbox;
