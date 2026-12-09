import React, { useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

export type TrackerFilterOption = {
  value: string;
  label: string;
  count?: number;
};

/**
 * Compact single-row inline filter popover trigger (HubSpot + Deputy pattern).
 * Replaces tall native `<select>` walls with searchable popover menus and
 * active count badges inside `#tracker-more-filters`.
 */
export const TrackerFilterPopover: React.FC<{
  label: string;
  value: string;
  defaultValue?: string;
  options: TrackerFilterOption[];
  onChange: (v: string) => void;
  searchable?: boolean;
  footer?: React.ReactNode;
}> = ({
  label,
  value,
  defaultValue = "all",
  options,
  onChange,
  searchable = false,
  footer,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(open, () => setOpen(false), containerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const active = value !== defaultValue;
  const activeOption = options.find((o) => o.value === value);
  const showSearch = searchable || options.length > 6;
  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`spark-inline-filter-trigger ${active ? "is-active" : ""}`}
      >
        <span>{label}</span>
        {active && activeOption ? (
          <span
            className="max-w-[110px] truncate"
            style={{ color: "var(--spark-text-meta)" }}
          >
            · {activeOption.label}
          </span>
        ) : null}
        {active ? (
          <span
            className="spark-inline-filter-badge tab-num"
            aria-hidden="true"
          >
            1
          </span>
        ) : null}
        <ChevronDown
          size={12}
          strokeWidth={1.75}
          aria-hidden="true"
          style={{
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 140ms ease",
          }}
        />
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className="spark-inline-filter-popover"
        >
          {showSearch ? (
            <div className="mb-1.5">
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${label.toLowerCase()}…`}
                aria-label={`Search ${label}`}
                className="w-full rounded-lg px-2.5 py-1.5 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                  outline: "none",
                }}
              />
            </div>
          ) : null}
          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {filteredOptions.length === 0 ? (
              <p
                className="px-2 py-2 text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No matches
              </p>
            ) : (
              filteredOptions.map((o) => {
                const selected = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={`spark-inline-filter-option ${selected ? "is-selected" : ""}`}
                  >
                    <span className="truncate">
                      {o.label}
                      {o.count != null && o.count > 0 ? (
                        <span
                          className="ml-1.5 tab-num text-[11px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          ({o.count})
                        </span>
                      ) : null}
                    </span>
                    {selected ? (
                      <Check size={13} strokeWidth={2} aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
          {footer ? (
            <div
              className="mt-1.5 pt-1.5 px-1.5 flex items-center justify-between text-[11px]"
              style={{
                borderTop:
                  "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default TrackerFilterPopover;
