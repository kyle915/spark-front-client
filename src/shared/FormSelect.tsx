import { ChevronDown } from "lucide-react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";

type SelectOption = {
  value: string | number;
  label: string;
};

interface FormSelectProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  options: SelectOption[];
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
}

const FormSelect = <T extends FieldValues>({
  name,
  control,
  label,
  options,
  placeholder = "Select an option",
  rules,
  disabled = false,
}: FormSelectProps<T>) => (
  <Controller
    name={name}
    control={control}
    rules={rules}
    render={({ field, fieldState: { error } }) => (
      <div className="form-control w-full">
        <label className="label">
          <span className="label-text">{label}</span>
        </label>
        <div className="relative w-full">
          <select
            {...field}
            value={field.value ?? ""}
            disabled={disabled}
            className={`spark-input w-full appearance-none rounded-lg px-3.5 py-2.5 pr-9 text-sm min-h-[40px] focus:outline-none ${
              disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
            }`}
            style={
              error
                ? { borderColor: "var(--color-error, #ff5470)" }
                : undefined
            }
          >
            <option value="">{placeholder}</option>
            {options.map((option) => (
              <option key={option.value} value={String(option.value)}>
                {option.label}
              </option>
            ))}
          </select>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 ${
              disabled ? "opacity-40" : "opacity-70"
            }`}
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <ChevronDown size={16} strokeWidth={1.85} />
          </span>
        </div>
        {error && (
          <label className="label">
            <span className="label-text-alt text-error">{error.message}</span>
          </label>
        )}
      </div>
    )}
  />
);

export default FormSelect;
