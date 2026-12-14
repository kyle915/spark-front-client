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

  const isActiveTerritory = hasSaved && territory.mode === "territory";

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
          className="spark-focus-ring inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-[8px] text-xs font-medium transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
          <span className="hidden sm:inline">Pin territory</span>
        </button>
      ) : (
        <>
          {isActiveTerritory ? (
            <button
              type="button"
              data-testid="territory-mobile-active-badge"
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label={`Active territory filter: ${summaryLabel || "My Territory"}`}
              title={`My Territory · ${summaryLabel}`}
              onMouseEnter={warmPicker}
              onFocus={warmPicker}
              onClick={() => setOpen((v) => !v)}
              className="spark-focus-ring sm:hidden inline-flex items-center gap-1.5 h-8 px-2 rounded-[8px] text-xs font-semibold max-w-[132px] transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
              }}
            >
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: "var(--spark-lime)" }}
              />
              <span className="truncate">{summaryLabel || "Territory"}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="territory-mobile-trigger"
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label="Territory filter (All National)"
              title="Edit or activate pinned territory"
              onMouseEnter={warmPicker}
              onFocus={warmPicker}
              onClick={() => setOpen((v) => !v)}
              className="spark-focus-ring sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-[8px] transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
                color: "var(--spark-text-secondary)",
              }}
            >
              <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
            </button>
          )}
          <div className="hidden sm:inline-flex items-center gap-1">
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
              className="inline-flex items-center gap-1.5 h-full px-2.5 rounded-[6px] text-xs transition-colors cursor-pointer whitespace-nowrap max-w-[196px]"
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
                My Territory{summaryLabel ? ` · ${summaryLabel}` : ""}
              </span>
            </button>
            <button
              type="button"
              data-testid="territory-mode-national"
              aria-pressed={territory.mode === "national"}
              onClick={() => setMode("national")}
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
              All National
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
        </>
      )}

      {open ? (
        <div
          role="dialog"
          aria-label="My Territory"
          className="spark-popover fixed inset-x-3 top-14 sm:inset-x-auto sm:absolute sm:left-0 sm:top-full sm:mt-2 z-50 sm:w-[380px] max-w-[calc(100vw-1.5rem)] p-4 rounded-2xl shadow-xl"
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

export const TerritoryMobileMenuSection: React.FC<{
  onEdit: () => void;
  onToggleDone: () => void;
}> = ({ onEdit, onToggleDone }) => {
  const { territory, hasSaved, summaryLabel, setMode } = useTerritory();
  return (
    <div
      className="mt-2 sm:hidden rounded-xl p-2.5 space-y-2"
      style={{
        border: "1px solid var(--spark-border)",
        background: "var(--spark-surface-2)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          <MapPin size={13} strokeWidth={1.85} />
          Territory
        </span>
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-semibold underline cursor-pointer"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {hasSaved ? "Edit" : "Pin territory"}
        </button>
      </div>
      {hasSaved ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode("territory");
              onToggleDone();
            }}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-2 rounded-[8px] text-xs truncate cursor-pointer"
            style={
              territory.mode === "territory"
                ? {
                    background: "var(--spark-surface)",
                    color: "var(--spark-text)",
                    boxShadow: "var(--spark-elev-1)",
                    border: "1px solid var(--spark-border)",
                    fontWeight: 600,
                  }
                : {
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid transparent",
                    fontWeight: 500,
                  }
            }
          >
            {territory.mode === "territory" ? (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: "var(--spark-lime)" }}
              />
            ) : null}
            <span className="truncate">{summaryLabel || "My Territory"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("national");
              onToggleDone();
            }}
            className="inline-flex items-center justify-center h-8 px-2 rounded-[8px] text-xs cursor-pointer"
            style={
              territory.mode === "national"
                ? {
                    background: "var(--spark-surface)",
                    color: "var(--spark-text)",
                    boxShadow: "var(--spark-elev-1)",
                    border: "1px solid var(--spark-border)",
                    fontWeight: 600,
                  }
                : {
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid transparent",
                    fontWeight: 500,
                  }
            }
          >
            All National
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default TerritoryControl;
