import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useController } from "react-hook-form";
import type {
  Control,
  FieldValues,
  Path,
  RegisterOptions,
} from "react-hook-form";
import { Loader2, MapPin, X } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import type { PhotonResult } from "./mapSearch";
import { searchPhotonLocations } from "./mapSearch";

interface FormAddressSearchProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  label: string;
  placeholder?: string;
  rules?: RegisterOptions<T, Path<T>>;
  disabled?: boolean;
  minLength?: number;
  debounceMs?: number;
  onSelect?: (result: PhotonResult) => void;
}

const FormAddressSearch = <T extends FieldValues>({
  name,
  control,
  label,
  placeholder = "Search address",
  rules,
  disabled = false,
  minLength = 3,
  debounceMs = 450,
  onSelect,
}: FormAddressSearchProps<T>) => {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;

  const {
    field,
    fieldState: { error },
  } = useController({ name, control, rules });

  const [results, setResults] = useState<PhotonResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const menuVisible =
    showResults && !disabled && (results.length > 0 || Boolean(searchError));

  const closeMenu = useCallback(() => {
    setShowResults(false);
    setHighlightedIndex(-1);
  }, []);

  useDismissableLayer(menuVisible, closeMenu, containerRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const query = typeof field.value === "string" ? field.value : "";
  const canSearch = useMemo(
    () => query.trim().length >= minLength,
    [query, minLength],
  );

  useEffect(() => {
    if (!canSearch || disabled) {
      setResults([]);
      setSearchError(null);
      setHighlightedIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      try {
        setLoading(true);
        setSearchError(null);
        const matches = await searchPhotonLocations(
          query,
          controller.signal,
          5,
        );
        setResults(matches);
        setHighlightedIndex(-1);
      } catch (err) {
        if (controller.signal.aborted) return;
        setSearchError(
          err instanceof Error ? err.message : "Unable to search address",
        );
        setResults([]);
        setHighlightedIndex(-1);
      } finally {
        setLoading(false);
      }
    }, debounceMs);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [canSearch, debounceMs, disabled, query]);

  const activeIndex =
    menuVisible && highlightedIndex >= 0 && highlightedIndex < results.length
      ? highlightedIndex
      : -1;

  const handleSelect = (result: PhotonResult) => {
    const value = result.description || result.label;
    field.onChange(value);
    setShowResults(false);
    setHighlightedIndex(-1);
    onSelect?.(result);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      if (results.length === 0) return;
      e.preventDefault();
      if (!menuVisible) {
        setShowResults(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) =>
          prev < 0 || prev >= results.length - 1 ? 0 : prev + 1,
        );
      }
      return;
    }
    if (e.key === "ArrowUp") {
      if (!menuVisible || results.length === 0) return;
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev <= 0 ? results.length - 1 : prev - 1,
      );
      return;
    }
    if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
      return;
    }
    if (e.key === "Escape" && menuVisible) {
      e.preventDefault();
      closeMenu();
    }
  };

  return (
    <div className="space-y-1.5 w-full">
      <label
        htmlFor={inputId}
        className="block text-xs font-medium"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        {label}
      </label>

      <div className="relative" ref={containerRef}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 flex items-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <MapPin size={15} strokeWidth={1.75} />
        </span>

        <input
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={menuVisible}
          aria-controls={listboxId}
          aria-activedescendant={
            activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          aria-invalid={error ? true : undefined}
          value={query}
          onChange={(e) => {
            field.onChange(e.target.value);
            setShowResults(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setTimeout(() => closeMenu(), 120);
            field.onBlur();
          }}
          onFocus={() => setShowResults(true)}
          placeholder={placeholder}
          disabled={disabled}
          className="spark-input w-full rounded-lg pl-9 pr-9 py-2 text-sm focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed"
          style={
            error ? { borderColor: "var(--spark-flag-ink)" } : undefined
          }
          autoComplete="off"
          data-testid={String(name)}
        />

        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
          {loading ? (
            <Loader2
              size={15}
              strokeWidth={1.75}
              className="animate-spin"
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
          ) : query && !disabled ? (
            <button
              type="button"
              aria-label={`Clear ${label}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                field.onChange("");
                setResults([]);
                setSearchError(null);
                closeMenu();
              }}
              className="rounded-md p-1 transition-colors spark-row-hover cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {menuVisible && (
          <div
            id={listboxId}
            role="listbox"
            aria-label={`${label} suggestions`}
            className="spark-popover absolute z-[1200] mt-1.5 w-full max-h-60 overflow-auto rounded-xl border py-1"
            style={{
              background: "var(--spark-surface)",
              borderColor: "var(--spark-border-strong, var(--spark-border))",
              color: "var(--spark-text)",
              boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.18))",
            }}
          >
            {searchError && (
              <div
                role="alert"
                className="px-3.5 py-2 text-xs"
                style={{ color: "var(--spark-flag-ink)" }}
              >
                {searchError}
              </div>
            )}
            {results.map((result, idx) => {
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={`${result.lat}-${result.lng}-${idx}`}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  className="w-full px-3.5 py-2 text-left flex items-start gap-2.5 transition-colors spark-row-hover cursor-pointer"
                  style={
                    isHighlighted
                      ? {
                          background:
                            "var(--spark-selected-row, var(--spark-surface-2))",
                        }
                      : undefined
                  }
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(result)}
                >
                  <MapPin
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className="block text-sm font-medium leading-snug"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {result.label}
                    </span>
                    {result.description && (
                      <span
                        className="block text-xs leading-snug mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {result.description}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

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
};

export default FormAddressSearch;
