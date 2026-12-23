import React, { Suspense, lazy, useRef, useState } from "react";
import { MapPin, SlidersHorizontal } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useTerritory } from "@/store/territoryStore";

const loadTerritoryPickerBody = () => import("./TerritoryPickerBody");
const LazyTerritoryPickerBody = lazy(loadTerritoryPickerBody);

export const TerritoryControl: React.FC = () => {
  const {
    territory,
    hasSaved,
    summaryLabel,
    setTerritory,
    setMode,
    clearTerritory,
  } = useTerritory();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(open, () => setOpen(false), containerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const warmPicker = () => {
    void loadTerritoryPickerBody().catch(() => {});
  };

  const handleSave = (states: string[], chains: string[]) => {
    const hasAny = states.length > 0 || chains.length > 0;
    setTerritory({
      states,
      chains,
      mode: hasAny ? "territory" : "national",
    });
    setOpen(false);
  };

  const handleClear = () => {
    clearTerritory();
    setOpen(false);
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center gap-1.5 shrink-0"
    >
      {!hasSaved ? (
        <button
          type="button"
          data-testid="territory-pin-trigger"
          aria-label="Pin territory"
          title="Pin territory"
          aria-expanded={open}
          aria-haspopup="dialog"
          onMouseEnter={warmPicker}
          onFocus={warmPicker}
          onClick={() => setOpen((v) => !v)}
          className="spark-focus-ring inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-xs font-medium whitespace-nowrap transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
          <span>Pin territory</span>
        </button>
      ) : (
        <div className="inline-flex items-center gap-1">
          <div
            role="group"
            aria-label="Territory view scope"
            className="inline-flex items-center h-8 rounded-[8px] p-0.5 gap-0.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <button
              type="button"
              data-testid="territory-mode-territory"
              aria-pressed={territory.mode === "territory"}
              onClick={() => setMode("territory")}
              className="inline-flex items-center gap-1.5 h-full px-2.5 rounded-[6px] text-xs transition-colors cursor-pointer whitespace-nowrap max-w-[98px] lg:max-w-[196px]"
              style={
                territory.mode === "territory"
                  ? {
                      background: "var(--spark-surface)",
                      color: "var(--spark-text)",
                      boxShadow: "var(--spark-elev-1)",
                      fontWeight: 600,
                    }
                  : {
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                      fontWeight: 500,
                    }
              }
              aria-label={`My Territory${summaryLabel ? ` · ${summaryLabel}` : ""}`}
              title={`My Territory · ${summaryLabel}`}
            >
              {territory.mode === "territory" ? (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: "var(--spark-lime)" }}
                />
              ) : (
                <MapPin size={12} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {summaryLabel ? (
                  <>
                    <span className="hidden lg:inline">My Territory · </span>
                    {summaryLabel}
                  </>
                ) : (
                  "My Territory"
                )}
              </span>
            </button>
            <button
              type="button"
              data-testid="territory-mode-national"
              aria-pressed={territory.mode === "national"}
              onClick={() => setMode("national")}
              aria-label="All National"
              className="inline-flex items-center h-full px-2.5 rounded-[6px] text-xs transition-colors cursor-pointer whitespace-nowrap"
              style={
                territory.mode === "national"
                  ? {
                      background: "var(--spark-surface)",
                      color: "var(--spark-text)",
                      boxShadow: "var(--spark-elev-1)",
                      fontWeight: 600,
                    }
                  : {
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                      fontWeight: 500,
                    }
              }
            >
              <span className="hidden lg:inline">All&nbsp;</span>
              National
            </button>
          </div>
          <button
            type="button"
            data-testid="territory-edit-trigger"
            aria-label="Edit territory"
            aria-expanded={open}
            aria-haspopup="dialog"
            title="Edit pinned territory"
            onMouseEnter={warmPicker}
            onFocus={warmPicker}
            onClick={() => setOpen((v) => !v)}
            className="spark-focus-ring inline-flex items-center justify-center w-8 h-8 rounded-[8px] transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
            style={{
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface)",
              color: "var(--spark-text-secondary)",
            }}
          >
            <SlidersHorizontal size={13} strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>
      )}

      {open ? (
        <div
          role="dialog"
          aria-label="My Territory"
          className="spark-popover absolute left-0 top-full mt-2 z-50 w-[380px] p-4 rounded-2xl shadow-xl"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          <Suspense
            fallback={
              <div className="space-y-3 py-2" aria-busy="true">
                <div className="skeleton-block h-4 w-28" />
                <div className="skeleton-block h-24 w-full" />
              </div>
            }
          >
            <LazyTerritoryPickerBody
              initialStates={territory.states}
              initialChains={territory.chains}
              hasSaved={hasSaved}
              open={open}
              onSave={handleSave}
              onClear={handleClear}
              onCancel={() => setOpen(false)}
            />
          </Suspense>
        </div>
      ) : null}
    </div>
  );
};

/** Territory rows for the dark phone menu, where the top-bar control is hidden. */
export const TerritoryMobileMenuSection: React.FC<{
  onEdit: () => void;
  onToggleDone: () => void;
}> = ({ onEdit, onToggleDone }) => {
  const { territory, hasSaved, summaryLabel, setMode } = useTerritory();
  const pinned = hasSaved && territory.mode === "territory";
  const row =
    "spark-focus-ring flex items-center gap-2.5 min-h-[var(--spark-hit,44px)] px-2.5 rounded-[8px] text-sm text-left cursor-pointer hover:bg-white/[0.07]";
  const rowStyle = { background: "transparent", border: "none", color: "#f2f3ee" };
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onEdit}
        className={`${row} flex-1 min-w-0`}
        style={rowStyle}
      >
        <MapPin size={16} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
        <span className="truncate">
          {hasSaved
            ? pinned
              ? `Territory: ${summaryLabel}`
              : "Territory: all national"
            : "Pin territory"}
        </span>
      </button>
      {hasSaved ? (
        <button
          type="button"
          onClick={() => {
            setMode(pinned ? "national" : "territory");
            onToggleDone();
          }}
          className={`${row} shrink-0 underline underline-offset-2`}
          style={rowStyle}
        >
          {pinned ? "Show all" : "Use mine"}
        </button>
      ) : null}
    </div>
  );
};

export default TerritoryControl;
