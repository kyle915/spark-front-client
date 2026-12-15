import { useController } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, X } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

type SelectOption = {
  value: string | number;
  label: string;
};

interface FormAutocompleteProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label?: string;
  options: SelectOption[];
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  onSearch?: (value: string) => void;
  loading?: boolean;
  containerClassName?: string;
  inputClassName?: string;
  showClear?: boolean;
}

const FormAutocomplete = <T extends FieldValues>({
  name,
  control,
  label,
  options,
  placeholder = "Search or select an option",
  rules,
  disabled = false,
  onSearch,
  loading = false,
  containerClassName = "",
  inputClassName = "",
  showClear = true,
}: FormAutocompleteProps<T>) => {
  const {
    field,
    fieldState: { error },
  } = useController({
    name,
    control,
    rules,
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedLabel, setSelectedLabel] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Get the label for the selected value
  const selectedOption = options.find(
    (opt) => String(opt.value) === String(field.value),
  );
  const displayValue = selectedOption?.label || selectedLabel || "";

  // Reset search term when value changes programmatically
  useEffect(() => {
    setSearchTerm("");
    onSearch?.("");
  }, [field.value, onSearch]);

  // Keep a stable label even if the selected option is no longer in the options list.
  useEffect(() => {
    if (!field.value) {
      setSelectedLabel("");
      return;
    }

    if (selectedOption) {
      setSelectedLabel(selectedOption.label);
    }
  }, [field.value, selectedOption]);

  // Filter options based on search term
  const filteredOptions = options.filter((option) =>
    option.label.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setSearchTerm("");
    setHighlightedIndex(-1);
  }, []);

  useDismissableLayer(isOpen && !disabled, closeMenu, dropdownRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const handleSelect = (option: SelectOption) => {
    field.onChange(String(option.value));
    setSelectedLabel(option.label);
    setSearchTerm("");
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
      setIsOpen(true);
      return;
    }

    if (!isOpen) return;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : prev,
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : -1));
        break;
      case "Enter":
        e.preventDefault();
        if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
          handleSelect(filteredOptions[highlightedIndex]);
        }
        break;
    }
  };

  return (
    <div className={`w-full ${containerClassName}`.trim()} ref={dropdownRef}>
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
        <input
          ref={inputRef}
          type="text"
          value={isOpen ? searchTerm : displayValue}
          onChange={(e) => {
            const nextValue = e.target.value;
            setSearchTerm(nextValue);
            onSearch?.(nextValue);
            setIsOpen(true);
            setHighlightedIndex(-1);
          }}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onClick={() => {
            if (!disabled) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholder}
          aria-expanded={isOpen && !disabled}
          aria-autocomplete="list"
          className={`spark-input w-full min-h-11 px-3.5 pr-12 text-sm outline-none transition-colors ${
            loading ? "cursor-wait" : ""
          } ${disabled ? "opacity-55 cursor-not-allowed" : ""} ${inputClassName}`.trim()}
          style={{
            borderRadius: "var(--spark-radius-control, 8px)",
            ...(error
              ? { borderColor: "var(--spark-danger-ink, #ef5a2a)" }
              : undefined),
          }}
          autoComplete="off"
        />

        {/* Icons: Loader, Clear (if value exists), and Chevron */}
        <div className="absolute inset-y-0 right-0 flex items-center pr-2.5 gap-1">
          {loading ? (
            <Loader2
              size={15}
              strokeWidth={1.75}
              className="animate-spin"
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
          ) : null}

          {showClear && field.value && !disabled && !loading ? (
            <button
              type="button"
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                field.onChange(null);
                setSelectedLabel("");
                setSearchTerm("");
                onSearch?.("");
                setIsOpen(false);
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

        {isOpen && !disabled ? (
          <div
            role="listbox"
            className="spark-popover absolute z-50 w-full mt-1.5 py-1 max-h-60 overflow-auto"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              boxShadow: "var(--spark-elev-2)",
              borderRadius: "var(--spark-radius-card, 12px)",
            }}
          >
            {loading ? (
              <div
                className="px-3.5 py-2.5 text-xs flex items-center gap-2"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <Loader2
                  size={14}
                  strokeWidth={1.75}
                  className="animate-spin shrink-0"
                  aria-hidden="true"
                />
                <span>Searching…</span>
              </div>
            ) : null}

            {!loading &&
              filteredOptions.map((option, index) => {
                const isSelected = String(option.value) === String(field.value);
                const isHighlighted = index === highlightedIndex;
                return (
                  <div
                    key={option.value}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(option)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className="mx-1 px-3 py-2 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors"
                    style={{
                      borderRadius: "var(--spark-radius-control, 8px)",
                      background: isHighlighted
                        ? "var(--spark-selected-bg, rgba(var(--spark-ink-rgb), 0.12))"
                        : isSelected
                          ? "var(--spark-surface-2)"
                          : "transparent",
                      color: "var(--spark-text)",
                      fontWeight: isSelected ? 600 : 400,
                    }}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected ? (
                      <Check
                        size={15}
                        strokeWidth={1.75}
                        className="shrink-0"
                        style={{ color: "var(--spark-text)" }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                );
              })}

            {!loading && filteredOptions.length === 0 && searchTerm ? (
              <div
                className="px-3.5 py-2.5 text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No options found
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

export default FormAutocomplete;
