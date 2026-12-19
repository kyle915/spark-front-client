import type { ChangeEvent } from "react";

type TenantOption = {
    value: string;
    label: string;
};

type TenantPickerProps = {
    options: TenantOption[];
    value: string;
    onChange: (value: string) => void;
    label?: string;
    helperText?: string;
    disabled?: boolean;
    className?: string;
};

const TenantPicker = ({
    options,
    value,
    onChange,
    label = "Tenant",
    helperText,
    disabled,
    className,
}: TenantPickerProps) => {
    const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
        onChange(event.target.value);
    };

    return (
        <div className={`flex flex-col gap-1 w-full sm:w-72 ${className ?? ""}`}>
            <label
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
            >
                {label}
            </label>
            <select
                className="spark-input w-full rounded-full px-3.5 py-2 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                value={value}
                onChange={handleChange}
                disabled={disabled || options.length === 0}
            >
                {options.length === 0 && <option value="">No tenants found</option>}
                {options.map((tenant) => (
                    <option key={tenant.value} value={tenant.value}>
                        {tenant.label}
                    </option>
                ))}
            </select>
            {helperText ? (
                <span
                    className="text-xs mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                >
                    {helperText}
                </span>
            ) : null}
        </div>
    );
};

export type { TenantOption };
export default TenantPicker;
