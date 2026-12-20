import { useEffect, useId, useState } from "react";
import type { Control, UseFormSetValue } from "react-hook-form";
import { Controller, useWatch } from "react-hook-form";
import type { SparkFormData } from "../../schema/schema";
import FormSelect from "@/shared/FormSelect";
import FormTextarea from "@/shared/FormTextarea";
import { parseLocaleNumber } from "@/utils";

interface Step4DetailsProps {
  control: Control<SparkFormData>;
  setValue: UseFormSetValue<SparkFormData>;
  requestUrlName: string;
  values: SparkFormData;
}

export function Step4Details({
  control,
  setValue,
  requestUrlName,
  values,
}: Step4DetailsProps) {
  const isJeeterTenant = requestUrlName.trim().toLowerCase().includes("jeeter");
  const tableSizeId = useId();
  const tableSizeValue = useWatch({
    control,
    name: "details.0.tableSize",
  });
  const [tableSizeRaw, setTableSizeRaw] = useState(() =>
    tableSizeValue == null ? "" : String(tableSizeValue),
  );

  useEffect(() => {
    if (tableSizeValue == null) {
      setTableSizeRaw("");
    }
  }, [tableSizeValue]);

  const notesValue =
    useWatch({
      control,
      name: "notes",
    }) || "";

  useEffect(() => {
    if (!isJeeterTenant) return;

    setValue("details.0.isTableNeeded", "false", { shouldValidate: true });
    setValue("details.0.tableSize", null, { shouldValidate: true });
  }, [isJeeterTenant, setValue]);

  return (
    <div className="space-y-6">
      {!isJeeterTenant && (
        <FormSelect
          name="details.0.isTableNeeded"
          label="Table Needed?"
          control={control}
          options={[
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ]}
        />
      )}

      {!isJeeterTenant && values.details?.[0]?.isTableNeeded === "true" && (
        <Controller
          name="details.0.tableSize"
          control={control}
          render={({ field, fieldState: { error } }) => (
            <div className="space-y-1.5 w-full">
              <label
                htmlFor={tableSizeId}
                className="block text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Table Size
              </label>
              <input
                ref={field.ref}
                id={tableSizeId}
                name={field.name}
                type="text"
                inputMode="decimal"
                value={tableSizeRaw}
                onChange={(e) => {
                  const next = e.target.value;
                  setTableSizeRaw(next);
                  field.onChange(parseLocaleNumber(next));
                }}
                onBlur={field.onBlur}
                placeholder="Enter table size"
                aria-invalid={error ? true : undefined}
                className="spark-input w-full rounded-lg px-3.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1 disabled:opacity-55 disabled:cursor-not-allowed"
                style={
                  error
                    ? { borderColor: "var(--spark-flag-ink)" }
                    : undefined
                }
                data-testid="details.0.tableSize"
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
      )}

      <div className="flex items-center justify-between">
        <p className="font-semibold text-lg">Notes</p>
        <span
          className={`text-xs ${
            notesValue.length > 480 ? "text-error" : "text-base-content/60"
          }`}
        >
          {notesValue.length}/500
        </span>
      </div>

      {/* NOTES FIELD */}
      <FormTextarea
        name="notes"
        control={control}
        label="Additional Notes"
        placeholder="Enter any additional details or instructions..."
        rules={{
          maxLength: {
            value: 500,
            message: "Notes cannot exceed 500 characters",
          },
        }}
      />
    </div>
  );
}
