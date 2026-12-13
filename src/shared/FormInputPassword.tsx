import { useState } from "react";
import { Controller } from "react-hook-form";
import type { Control, FieldValues, RegisterOptions, Path } from "react-hook-form";
import { Eye, EyeOff } from "lucide-react";

interface FormInputPasswordProps<T extends FieldValues> {
    name: Path<T>;
    control: Control<T>;
    label: string;
    rules?: RegisterOptions<T, Path<T>>;
    disabled?: boolean;
    placeholder?: string;
}

const FormInputPassword = <T extends FieldValues>({
    name,
    control,
    label,
    rules,
    disabled = false,
    placeholder,
}: FormInputPasswordProps<T>) => {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <Controller
            name={name}
            control={control}
            rules={rules}
            render={({ field, fieldState: { error } }) => (
                <div className="form-control w-full">
                    <label className="label">
                        <span className="label-text">{label}</span>
                    </label>
                    <div className="relative">
                        <input
                            {...field}
                            type={showPassword ? "text" : "password"}
                            placeholder={placeholder ?? label}
                            disabled={disabled}
                            value={field.value ?? ""}
                            className="spark-input input w-full rounded-lg px-4 py-2 pr-12 focus:outline-none"
                            style={
                                error
                                    ? { borderColor: "var(--color-error, #ff5470)" }
                                    : undefined
                            }
                            data-testid={String(name)}
                        />
                        <button
                            type="button"
                            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 spark-text-soft spark-text-soft-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--spark-lime)]"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                            {showPassword ? (
                                <EyeOff className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                            ) : (
                                <Eye className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                            )}
                        </button>
                    </div>

                    {error && (
                        <label className="label">
                            <span className="label-text-alt text-error">
                                {error.message}
                            </span>
                        </label>
                    )}
                </div>
            )}
        />
    );
};

export default FormInputPassword;
