import { useController } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";

import { useCallback, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

type SelectOption = {
  value: string;
  label: string;
};

interface Props<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label?: string;
  options: SelectOption[];
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  onSearch?: (value: string) => void;
  maxVisible?: number;
}

const FormMultiAutocomplete = <T extends FieldValues>({
  name,
  control,
  label,
  options,
  placeholder = "Search...",
  rules,
  disabled = false,
  onSearch,
  maxVisible = 1,
}: Props<T>) => {
  const {
    field,
    fieldState: { error },
  } = useController({
    name,
    control,
    rules,
  });

  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedValues: string[] = field.value ?? [];

  const selectedOptions = options.filter((o) =>
    selectedValues.includes(String(o.value)),
  );

  const visibleSelections = selectedOptions.slice(0, maxVisible);
  const hiddenCount = selectedOptions.length - visibleSelections.length;

  const filteredOptions = options.filter((o) =>
    o.label.toLowerCase().includes(search.toLowerCase()),
  );

  const closeMenu = useCallback(() => {
    setIsOpen(false);
  }, []);

  useDismissableLayer(isOpen && !disabled, closeMenu, dropdownRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const toggleOption = (option: SelectOption) => {
    let next: string[];

    if (selectedValues.includes(option.value)) {
      next = selectedValues.filter((v) => v !== option.value);
    } else {
      next = [...selectedValues, option.value];
    }

    field.onChange(next);
  };

  const removeOption = (value: string) => {
    field.onChange(selectedValues.filter((v) => v !== value));
  };

  const clearAll = () => {
    field.onChange([]);
    setSearch("");
    onSearch?.("");
  };

  return (
    <div className="w-full" ref={dropdownRef}>
      {label ? (
        <label className="block mb-1.5">
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {label}
          </span>
        </label>
      ) : null}

      <div className="relative">
        {/* INPUT CONTAINER */}
        <div
          className={`spark-input min-h-11 py-1.5 px-3 pr-12 w-full flex flex-wrap items-center gap-1.5 transition-colors ${
            disabled ? "opacity-55 cursor-not-allowed" : "cursor-text"
          }`}
          style={{
            borderRadius: "var(--spark-radius-control, 8px)",
            ...(error
              ? { borderColor: "var(--spark-danger-ink, #ef5a2a)" }
              : undefined),
          }}
          onClick={() => {
            if (!disabled) {
              setIsOpen(true);
              inputRef.current?.focus();
            }
          }}
        >
          {/* CHIPS */}
          {visibleSelections.map((opt) => (
            <span
              key={opt.value}
              className="chip normal-case tracking-normal max-w-[160px]"
              style={{
                background: "var(--spark-surface-2)",
                borderColor: "var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <span className="truncate">{opt.label}</span>

              {!disabled ? (
                <button
                  type="button"
                  aria-label={`Remove ${opt.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeOption(opt.value);
                  }}
                  className="inline-flex items-center justify-center rounded-[4px] p-0.5 transition-opacity opacity-70 hover:opacity-100 cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <X size={12} strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null}
            </span>
          ))}

          {/* OVERFLOW COUNT */}
          {hiddenCount > 0 ? (
            <span className="chip chip-muted tab-num">+{hiddenCount}</span>
          ) : null}

          {/* INPUT */}
          <input
            ref={inputRef}
            value={search}
            disabled={disabled}
            onFocus={() => {
              if (!disabled) setIsOpen(true);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              onSearch?.(val);
              setIsOpen(true);
            }}
            placeholder={selectedOptions.length === 0 ? placeholder : ""}
            className={`flex-1 bg-transparent outline-none text-sm min-w-[60px] ${
              disabled ? "cursor-not-allowed" : ""
            }`}
            style={{ color: "var(--spark-text)" }}
          />
        </div>

        {/* ICONS */}
        <div className="absolute inset-y-0 right-0 flex items-center pr-2.5 gap-1 z-10">
          {selectedValues.length > 0 && !disabled ? (
            <button
              type="button"
              aria-label="Clear all selections"
              onClick={(e) => {
                e.stopPropagation();
                clearAll();
              }}
              className="p-1 rounded-[6px] transition-colors cursor-pointer hover:bg-spark-surface-2"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}

          <div className="pointer-events-none flex items-center pr-0.5">
            <ChevronDown
              size={16}
              strokeWidth={1.75}
              className={`transition-transform duration-150 ${
                isOpen ? "rotate-180" : ""
              }`}
              style={{
                color: "var(--spark-text-meta)",
                opacity: disabled ? 0.45 : 0.8,
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* DROPDOWN */}
        {isOpen && !disabled ? (
          <div
            role="listbox"
            aria-multiselectable="true"
            className="spark-popover absolute z-50 w-full mt-1.5 py-1 max-h-60 overflow-auto"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              boxShadow: "var(--spark-elev-2)",
              borderRadius: "var(--spark-radius-card, 12px)",
            }}
          >
            {filteredOptions.map((option) => {
              const selected = selectedValues.includes(option.value);

              return (
                <div
                  key={option.value}
                  role="option"
                  aria-selected={selected}
                  onClick={() => toggleOption(option)}
                  className="mx-1 px-3 py-2 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors hover:bg-spark-surface-2"
                  style={{
                    borderRadius: "var(--spark-radius-control, 8px)",
                    background: selected ? "var(--spark-surface-2)" : undefined,
                    color: "var(--spark-text)",
                    fontWeight: selected ? 600 : 400,
                  }}
                >
                  <span className="truncate">{option.label}</span>
                  <span className="flex items-center shrink-0">
                    {selected ? (
                      <Check
                        size={15}
                        strokeWidth={1.75}
                        style={{ color: "var(--spark-text)" }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                </div>
              );
            })}

            {filteredOptions.length === 0 ? (
              <div
                className="px-3.5 py-2.5 text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No results
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {error?.message ? (
        <p
          className="mt-1.5 text-xs font-medium"
          style={{ color: "var(--spark-danger-ink, #ef5a2a)" }}
        >
          {error.message}
        </p>
      ) : null}
    </div>
  );
};

export default FormMultiAutocomplete;
