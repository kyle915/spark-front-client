import type React from "react";
import SavedFilterViews from "@/shared/SavedFilterViews";
import type { AccountMapViewSnapshot } from "./accountMapViewUrl";

const selectStyle: React.CSSProperties = { maxWidth: "100%" };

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
  filteredCount: number;
  allFilteredSelected: boolean;
  roster: { rosterTotal: number; neverVisited: number } | null | undefined;
  onClearFilters: () => void;
  onToggleOverdue: () => void;
  onToggleSignals: () => void;
  onStateChange: (next: string) => void;
  onMarketChange: (next: string) => void;
  onRetailerChange: (next: string) => void;
  onApplySnapshot: (snap: AccountMapViewSnapshot) => void;
  buildShareUrl: (snap: AccountMapViewSnapshot) => string;
  onToggleSelectAllFiltered: () => void;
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
  filteredCount,
  allFilteredSelected,
  roster,
  onClearFilters,
  onToggleOverdue,
  onToggleSignals,
  onStateChange,
  onMarketChange,
  onRetailerChange,
  onApplySnapshot,
  buildShareUrl,
  onToggleSelectAllFiltered,
  onClose,
}: AccountMapFiltersPopoverProps) {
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
        <label className="block space-y-1">
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            State
          </span>
          <select
            value={stateFilter}
            onChange={(e) => onStateChange(e.target.value)}
            aria-label="Filter by state"
            className="w-full"
            style={selectStyle}
          >
            <option value="all">All states</option>
            {stateFilter !== "all" && !states.includes(stateFilter) ? (
              <option value={stateFilter}>{stateFilter}</option>
            ) : null}
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Market
          </span>
          <select
            value={marketFilter}
            onChange={(e) => onMarketChange(e.target.value)}
            aria-label="Filter by market"
            className="w-full"
            style={selectStyle}
          >
            <option value="all">All markets</option>
            {marketFilter !== "all" &&
            !markets.some((m) => m.key === marketFilter) ? (
              <option value={marketFilter}>
                {marketFilter.replace("|", ", ")}
              </option>
            ) : null}
            {markets.map((m) => (
              <option key={m.key} value={m.key}>
                {m.name} · {m.count}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Retailer
          </span>
          <select
            value={retailerFilter}
            onChange={(e) => onRetailerChange(e.target.value)}
            aria-label="Filter by retailer"
            className="w-full"
            style={selectStyle}
          >
            <option value="all">All retailers</option>
            {retailerFilter !== "all" &&
            !retailers.some((r) => r.key === retailerFilter) ? (
              <option value={retailerFilter}>{retailerFilter}</option>
            ) : null}
            {retailers.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name} · {r.count}
              </option>
            ))}
          </select>
        </label>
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
        {filteredCount > 0 && (filtering || hasActiveMapBounds) ? (
          <button
            type="button"
            onClick={() => {
              onToggleSelectAllFiltered();
              onClose();
            }}
            className="spark-btn-ghost text-xs w-full justify-center cursor-pointer"
          >
            {allFilteredSelected
              ? `Deselect ${filteredCount.toLocaleString("en-US")} filtered`
              : `Select all ${filteredCount.toLocaleString("en-US")} filtered stores`}
          </button>
        ) : null}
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
