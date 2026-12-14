import { useId, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import SavedFilterViews from "@/shared/SavedFilterViews";
import type { AccountMapViewSnapshot } from "./accountMapViewUrl";

type FilterOption = {
  value: string;
  label: string;
  count?: number;
};

type FilterFieldId = "state" | "market" | "retailer";

function FilterableSelectField({
  label,
  ariaLabel,
  allLabel,
  placeholder,
  value,
  options,
  open,
  onOpenChange,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  allLabel: string;
  placeholder: string;
  value: string;
  options: ReadonlyArray<FilterOption>;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onChange: (next: string) => void;
}) {
  const listboxId = useId();
  const [query, setQuery] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const allOptions = useMemo<FilterOption[]>(() => {
    const base: FilterOption[] = [{ value: "all", label: allLabel }];
    if (value !== "all" && !options.some((opt) => opt.value === value)) {
      base.push({ value, label: value.replace("|", ", ") });
    }
    return [...base, ...options];
  }, [allLabel, options, value]);

  const filteredOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allOptions;
    return allOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(needle) ||
        opt.value.toLowerCase().includes(needle),
    );
  }, [allOptions, query]);

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setQuery("");
    setHighlightIdx(0);
    onOpenChange(false);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        onOpenChange(true);
        setHighlightIdx(0);
        return;
      }
      setHighlightIdx((idx) =>
        filteredOptions.length > 0 ? (idx + 1) % filteredOptions.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        onOpenChange(true);
        setHighlightIdx(Math.max(0, filteredOptions.length - 1));
        return;
      }
      setHighlightIdx((idx) =>
        filteredOptions.length > 0
          ? (idx - 1 + filteredOptions.length) % filteredOptions.length
          : 0,
      );
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const chosen = filteredOptions[highlightIdx] ?? filteredOptions[0];
      if (chosen) selectValue(chosen.value);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
      onOpenChange(false);
    }
  };

  const displayValue = open
    ? query
    : value === "all"
      ? ""
      : (selectedOption?.label ?? value.replace("|", ", "));

  return (
    <div className="space-y-1">
      <span
        className="block text-[11px] font-medium"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {label}
      </span>
      <div className="relative">
        <Search
          size={12.5}
          strokeWidth={1.85}
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-spark-meta"
        />
        <input
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={displayValue}
          placeholder={open ? placeholder : allLabel}
          onFocus={() => {
            setQuery("");
            setHighlightIdx(0);
            onOpenChange(true);
          }}
          onChange={(e) => {
            if (!open) onOpenChange(true);
            setQuery(e.target.value);
            setHighlightIdx(0);
          }}
          onKeyDown={handleKeyDown}
          className="spark-input spark-focus-ring w-full text-xs !pl-7 !pr-12 !py-1.5"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5">
          {value !== "all" ? (
            <button
              type="button"
              onClick={() => selectValue("all")}
              aria-label={`Clear ${label.toLowerCase()} filter`}
              className="p-1 rounded-md text-spark-meta hover:text-spark-text hover:bg-spark-surface-2 cursor-pointer transition"
            >
              <X size={12} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Toggle ${label.toLowerCase()} options`}
            onClick={() => {
              if (open) {
                setQuery("");
                onOpenChange(false);
              } else {
                setQuery("");
                setHighlightIdx(0);
                onOpenChange(true);
              }
            }}
            className="p-1 rounded-md text-spark-meta hover:text-spark-text cursor-pointer transition"
          >
            <ChevronDown
              size={13}
              strokeWidth={1.9}
              aria-hidden="true"
              className={`transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} options`}
          className="m-0 p-1 list-none rounded-xl max-h-44 overflow-y-auto spark-scroll-thin border border-spark-border bg-spark-bg space-y-0.5"
        >
          {filteredOptions.length === 0 ? (
            <li className="px-2.5 py-2 text-xs text-spark-meta">
              No matching {label.toLowerCase()}s.
            </li>
          ) : (
            filteredOptions.map((opt, idx) => {
              const selected = opt.value === value;
              const highlighted = idx === highlightIdx;
              return (
                <li key={opt.value} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectValue(opt.value);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition ${
                      selected
                        ? "bg-spark-surface-2 text-spark-text font-semibold"
                        : highlighted
                          ? "bg-spark-surface-2/70 text-spark-text"
                          : "bg-transparent text-spark-secondary hover:bg-spark-surface-2/60"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0 tab-num text-spark-meta">
                      {typeof opt.count === "number" ? (
                        <span>{opt.count.toLocaleString("en-US")}</span>
                      ) : null}
                      {selected ? (
                        <Check size={12} strokeWidth={2.2} className="text-spark-ok-ink" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}

export interface AccountMapFiltersPopoverProps {
  filtering: boolean;
  hasActiveMapBounds: boolean;
  overdueCount: number;
  overdueOnly: boolean;
  overdueDaysWindow: number;
  signalCount: number;
  signalsOnly: boolean;
  oosReorderCount: number;
  stateFilter: string;
  states: ReadonlyArray<string>;
  marketFilter: string;
  markets: ReadonlyArray<{ key: string; name: string; count: number }>;
  retailerFilter: string;
  retailers: ReadonlyArray<{ key: string; name: string; count: number }>;
  mapViewSnapshot: AccountMapViewSnapshot;
  roster: { rosterTotal: number; neverVisited: number } | null | undefined;
  onClearFilters: () => void;
  onToggleOverdue: () => void;
  onToggleSignals: () => void;
  onStateChange: (next: string) => void;
  onMarketChange: (next: string) => void;
  onRetailerChange: (next: string) => void;
  onApplySnapshot: (snap: AccountMapViewSnapshot) => void;
  buildShareUrl: (snap: AccountMapViewSnapshot) => string;
  onClose: () => void;
}

export default function AccountMapFiltersPopover({
  filtering,
  hasActiveMapBounds,
  overdueCount,
  overdueOnly,
  overdueDaysWindow,
  signalCount,
  signalsOnly,
  oosReorderCount,
  stateFilter,
  states,
  marketFilter,
  markets,
  retailerFilter,
  retailers,
  mapViewSnapshot,
  roster,
  onClearFilters,
  onToggleOverdue,
  onToggleSignals,
  onStateChange,
  onMarketChange,
  onRetailerChange,
  onApplySnapshot,
  buildShareUrl,
  onClose,
}: AccountMapFiltersPopoverProps) {
  const [openField, setOpenField] = useState<FilterFieldId | null>(null);

  const stateOptionsList = useMemo<FilterOption[]>(
    () => states.map((s) => ({ value: s, label: s })),
    [states],
  );
  const marketOptionsList = useMemo<FilterOption[]>(
    () => markets.map((m) => ({ value: m.key, label: m.name, count: m.count })),
    [markets],
  );
  const retailerOptionsList = useMemo<FilterOption[]>(
    () => retailers.map((r) => ({ value: r.key, label: r.name, count: r.count })),
    [retailers],
  );

  return (
    <div
      role="dialog"
      aria-label="Store filters"
      className="absolute right-0 mt-2 w-[320px] sm:w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl p-4 z-30 space-y-3.5"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2, 0 18px 40px rgba(0,0,0,0.28))",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-xs font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          Filters &amp; views
        </span>
        {filtering || hasActiveMapBounds ? (
          <button
            type="button"
            onClick={() => {
              onClearFilters();
              onClose();
            }}
            className="text-xs underline cursor-pointer bg-transparent border-0 p-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {overdueCount > 0 || signalCount > 0 ? (
        <div className="flex flex-wrap gap-2">
          {overdueCount > 0 ? (
            <button
              type="button"
              onClick={onToggleOverdue}
              aria-pressed={overdueOnly}
              className="chip chip-muted cursor-pointer"
              title="Stores whose last filed demo was 60+ days ago with no upcoming visit planned"
              style={
                overdueOnly
                  ? {
                      color: "var(--spark-flag-ink)",
                      outline: "1.5px solid var(--spark-orange)",
                    }
                  : undefined
              }
            >
              Overdue {overdueDaysWindow}d+ ·{" "}
              {overdueCount.toLocaleString("en-US")}
            </button>
          ) : null}
          {signalCount > 0 ? (
            <button
              type="button"
              onClick={onToggleSignals}
              aria-pressed={signalsOnly}
              className="chip chip-muted cursor-pointer"
              title="Stores with out-of-stock alerts, buyer reorder leads, or promo intel from recent recaps"
              style={
                signalsOnly
                  ? {
                      color: "var(--spark-flag-ink)",
                      outline: "1.5px solid var(--spark-orange)",
                    }
                  : undefined
              }
            >
              {oosReorderCount > 0
                ? `OOS & Reorder Leads · ${oosReorderCount.toLocaleString("en-US")}`
                : `Store signals · ${signalCount.toLocaleString("en-US")}`}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2.5">
        <FilterableSelectField
          label="State"
          ariaLabel="Filter by state"
          allLabel="All states"
          placeholder="Search states…"
          value={stateFilter}
          options={stateOptionsList}
          open={openField === "state"}
          onOpenChange={(next) => setOpenField(next ? "state" : null)}
          onChange={onStateChange}
        />

        <FilterableSelectField
          label="Market"
          ariaLabel="Filter by market"
          allLabel="All markets"
          placeholder="Search markets…"
          value={marketFilter}
          options={marketOptionsList}
          open={openField === "market"}
          onOpenChange={(next) => setOpenField(next ? "market" : null)}
          onChange={onMarketChange}
        />

        <FilterableSelectField
          label="Retailer"
          ariaLabel="Filter by retailer"
          allLabel="All retailers"
          placeholder="Search retailers…"
          value={retailerFilter}
          options={retailerOptionsList}
          open={openField === "retailer"}
          onOpenChange={(next) => setOpenField(next ? "retailer" : null)}
          onChange={onRetailerChange}
        />
      </div>

      <div
        className="pt-2.5 space-y-2.5"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <SavedFilterViews
          prefsKey="accountMapViews"
          snapshot={mapViewSnapshot}
          onApply={(snap) => {
            onApplySnapshot(snap);
            onClose();
          }}
          buildShareUrl={buildShareUrl}
          placeholder="e.g. TX H-E-B Unvisited Doors"
        />
        {roster && roster.rosterTotal > 0 ? (
          <p
            className="text-[11.5px] m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Account roster: {roster.rosterTotal.toLocaleString("en-US")}{" "}
            {roster.rosterTotal === 1 ? "account" : "accounts"},{" "}
            {roster.neverVisited.toLocaleString("en-US")} with no filed visit.
          </p>
        ) : null}
      </div>
    </div>
  );
}
