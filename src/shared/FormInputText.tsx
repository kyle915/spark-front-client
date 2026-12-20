import { useId } from "react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldValues,
  RegisterOptions,
  Path,
} from "react-hook-form";

interface FormInputTextProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  type?: string;
  step?: string | number;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}

const FormInputText = <T extends FieldValues>({
  name,
  control,
  label,
  placeholder,
  rules,
  type = "text",
  step,
  inputMode,
  disabled = false,
}: FormInputTextProps<T>) => {
  const inputId = useId();

  return (
    <Controller
      name={name}
      control={control}
      rules={rules}
      render={({ field, fieldState: { error } }) => (
        <div className="space-y-1.5 w-full">
          <label
            htmlFor={inputId}
            className="block text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {label}
          </label>
          <input
            {...field}
            id={inputId}
            type={type}
            step={step}
            inputMode={inputMode}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            className="spark-input w-full rounded-lg px-3.5 py-2 text-sm focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed"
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

export default FormInputText;
