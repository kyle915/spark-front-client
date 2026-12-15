import { useId } from "react";
import { Controller } from "react-hook-form";
import type { Control, FieldValues, Path, RegisterOptions } from "react-hook-form";

interface FormTextareaProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  rows?: number;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  placeholder?: string;
}

const FormTextarea = <T extends FieldValues>({
  name,
  control,
  label,
  rows = 3,
  rules,
  disabled = false,
  placeholder,
}: FormTextareaProps<T>) => {
  const textareaId = useId();

  return (
    <Controller
      name={name}
      control={control}
      rules={rules}
      render={({ field, fieldState: { error } }) => (
        <div className="space-y-1.5 w-full">
          <label
            htmlFor={textareaId}
            className="block text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {label}
          </label>
          <textarea
            {...field}
            id={textareaId}
            rows={rows}
            placeholder={placeholder ?? label}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            className="spark-input w-full rounded-lg px-3.5 py-2 text-sm focus:outline-none min-h-[5rem] disabled:opacity-55 disabled:cursor-not-allowed"
            style={
              error
                ? { borderColor: "var(--spark-flag-ink)" }
                : undefined
            }
            data-testid={String(name)}
          />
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
      )}
    />
  );
};

export default FormTextarea;
