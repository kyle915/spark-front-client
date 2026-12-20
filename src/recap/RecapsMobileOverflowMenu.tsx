import type { Dispatch, RefObject, SetStateAction } from "react";
import { LayoutGrid, List, MoreHorizontal } from "lucide-react";
import type { RecapActivationFilter } from "@/lib/activationBucket";
import type { RecapTriageFilter } from "./recapTriage";
import { ghostBtn, type SortKey, type StatusKey } from "./recapListHelpers";

export type RecapsTypeChip = {
  key: RecapActivationFilter;
  label: string;
  count?: number | null;
};

export interface RecapsMobileOverflowMenuProps {
  containerRef: RefObject<HTMLDivElement | null>;
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onWarmOps: () => void;
  sortKey: SortKey;
  setSortKey: (next: SortKey) => void;
  activationFilter: RecapActivationFilter;
  setActivationFilter: (next: RecapActivationFilter) => void;
  datePreset: "30d" | "60d" | "90d" | "all" | "custom";
  applyDatePreset: (preset: "30d" | "60d" | "90d" | "all") => void;
  triageFilter: RecapTriageFilter;
  setTriageFilter: Dispatch<SetStateAction<RecapTriageFilter>>;
  triageEnabled: boolean;
  triageReady: boolean;
  triageCounts: { clean: number; needsEyes: number };
  pipelineKey: StatusKey;
  isClient: boolean;
  flagsEnabled: boolean;
  typeChips: readonly RecapsTypeChip[];
  density: "cards" | "compact";
  setDensity: (next: "cards" | "compact") => void;
  unlistedSkusOnly: boolean;
  setUnlistedSkusOnly: Dispatch<SetStateAction<boolean>>;
  unlistedSkuCount: number;
  hasRemovableChips: boolean;
  onOpenOps: () => void;
  onShowAllPublished: () => void;
  onPinCurrentView: () => void;
}

/**
 * Mobile (< sm) overflow menu tucking secondary date window, activation type,
 * triage, view layout, sort, export, and pin controls.
 */
export function RecapsMobileOverflowMenu({
  containerRef,
  open,
  onToggleOpen,
  onClose,
  onWarmOps,
  sortKey,
  setSortKey,
  activationFilter,
  setActivationFilter,
  datePreset,
  applyDatePreset,
  triageFilter,
  setTriageFilter,
  triageEnabled,
  triageReady,
  triageCounts,
  pipelineKey,
  isClient,
  flagsEnabled,
  typeChips,
  density,
  setDensity,
  unlistedSkusOnly,
  setUnlistedSkusOnly,
  unlistedSkuCount,
  hasRemovableChips,
  onOpenOps,
  onShowAllPublished,
  onPinCurrentView,
}: RecapsMobileOverflowMenuProps) {
  return (
    <div className="relative shrink-0 sm:hidden" ref={containerRef}>
      <button
        type="button"
        data-testid="recaps-mobile-more-btn"
        onClick={onToggleOpen}
        onPointerEnter={onWarmOps}
        onFocus={onWarmOps}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More recap actions"
        className="rounded-[8px] px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        style={
          open ||
          sortKey !== "date-desc" ||
          activationFilter !== "all" ||
          datePreset !== "30d" ||
          triageFilter !== "all" ||
          (!isClient && unlistedSkusOnly)
            ? {
                ...ghostBtn,
                borderColor: "var(--spark-text)",
                background: "var(--spark-selected-bg)",
                color: "var(--spark-text)",
              }
            : ghostBtn
        }
      >
        <MoreHorizontal size={14} strokeWidth={1.9} aria-hidden="true" />
        <span>Filters</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Mobile recap toolbar actions"
          className="absolute right-0 top-full mt-2 z-40 w-60 max-w-[calc(100vw-2rem)] max-h-[75dvh] overflow-y-auto p-1.5 rounded-xl flex flex-col gap-0.5"
          style={{
            background: "var(--spark-surface, var(--spark-bg))",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
          }}
        >
          <span
            className="mono text-[11px] uppercase px-2.5 pt-1 pb-0.5"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-text-meta)",
            }}
          >
            Date window
          </span>
          <div className="grid grid-cols-2 gap-1 px-1 pb-1">
            {(
              [
                ["30d", "30 days"],
                ["60d", "60 days"],
                ["90d", "90 days"],
                ["all", "All time"],
              ] as const
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                role="menuitemradio"
                aria-checked={datePreset === p}
                onClick={() => {
                  applyDatePreset(p);
                  onClose();
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                style={{
                  background:
                    datePreset === p
                      ? "rgba(var(--spark-ok-rgb),0.16)"
                      : "transparent",
                  color:
                    datePreset === p
                      ? "var(--spark-ok-ink)"
                      : "var(--spark-text)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            role="separator"
            className="my-1"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          />
          <span
            className="mono text-[11px] uppercase px-2.5 pt-0.5 pb-0.5"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-text-meta)",
            }}
          >
            Type
          </span>
          {typeChips.map((chip) => {
            const active = activationFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setActivationFilter(chip.key);
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer"
                style={{
                  background: active
                    ? "rgba(var(--spark-ok-rgb),0.16)"
                    : "transparent",
                  color: active ? "var(--spark-ok-ink)" : "var(--spark-text)",
                }}
              >
                <span>{chip.label}</span>
                {typeof chip.count === "number" ? (
                  <span className="mono text-[11px] opacity-70 tab-num">
                    {chip.count}
                  </span>
                ) : null}
              </button>
            );
          })}
          {!isClient &&
            pipelineKey === "needs_review" &&
            triageEnabled &&
            triageReady &&
            (triageCounts.clean > 0 || triageCounts.needsEyes > 0) && (
              <>
                <div
                  role="separator"
                  className="my-1"
                  style={{
                    borderTop:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                />
                <span
                  className="mono text-[11px] uppercase px-2.5 pt-0.5 pb-0.5"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Triage
                </span>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={triageFilter === "clean"}
                  onClick={() => {
                    setTriageFilter((prev) =>
                      prev === "clean" ? "all" : "clean",
                    );
                    onClose();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
                  style={{
                    background:
                      triageFilter === "clean"
                        ? "var(--spark-ok-bg)"
                        : "transparent",
                    color:
                      triageFilter === "clean"
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text)",
                  }}
                >
                  <span>Clean to approve</span>
                  <span className="mono text-[11px] opacity-80">
                    {triageCounts.clean}
                  </span>
                </button>
                {triageCounts.needsEyes > 0 ? (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={triageFilter === "needs_eyes"}
                    onClick={() => {
                      setTriageFilter((prev) =>
                        prev === "needs_eyes" ? "all" : "needs_eyes",
                      );
                      onClose();
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
                    style={{
                      background:
                        triageFilter === "needs_eyes"
                          ? "rgba(239, 90, 42, 0.12)"
                          : "transparent",
                      color:
                        triageFilter === "needs_eyes"
                          ? "var(--spark-orange)"
                          : "var(--spark-text)",
                    }}
                  >
                    <span>Needs Eyes</span>
                    <span className="mono text-[11px] opacity-80">
                      {triageCounts.needsEyes}
                    </span>
                  </button>
                ) : null}
              </>
            )}
          <div
            role="separator"
            className="my-1"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          />
          <span
            className="mono text-[11px] uppercase px-2.5 pt-1 pb-0.5"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-text-meta)",
            }}
          >
            View
          </span>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={density === "cards"}
            onClick={() => {
              setDensity("cards");
              onClose();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left inline-flex items-center gap-2 cursor-pointer"
            style={{
              background:
                density === "cards"
                  ? "rgba(var(--spark-ok-rgb),0.16)"
                  : "transparent",
              color:
                density === "cards"
                  ? "var(--spark-ok-ink)"
                  : "var(--spark-text)",
            }}
          >
            <LayoutGrid size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Cards view</span>
          </button>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={density === "compact"}
            onClick={() => {
              setDensity("compact");
              onClose();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left inline-flex items-center gap-2 cursor-pointer"
            style={{
              background:
                density === "compact"
                  ? "rgba(var(--spark-ok-rgb),0.16)"
                  : "transparent",
              color:
                density === "compact"
                  ? "var(--spark-ok-ink)"
                  : "var(--spark-text)",
            }}
          >
            <List size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Scan view</span>
          </button>
          <div
            role="separator"
            className="my-1"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          />
          <span
            className="mono text-[11px] uppercase px-2.5 pt-0.5 pb-0.5"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-text-meta)",
            }}
          >
            Sort
          </span>
          {(
            [
              ["date-desc", "Newest first"],
              ["date-asc", "Oldest first"],
              ...(flagsEnabled
                ? ([["needs-eyes", "Needs Eyes first"]] as const)
                : []),
              ["eng-desc", "Most engagements"],
              ["sold-desc", "Most products sold"],
            ] as readonly (readonly [SortKey, string])[]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="menuitemradio"
              aria-checked={sortKey === key}
              onClick={() => {
                setSortKey(key);
                onClose();
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
              style={{
                background:
                  sortKey === key
                    ? "rgba(var(--spark-ok-rgb),0.16)"
                    : "transparent",
                color:
                  sortKey === key
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text)",
              }}
            >
              {label}
            </button>
          ))}
          <div
            role="separator"
            className="my-1"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          />
          {!isClient ? (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={unlistedSkusOnly}
              onClick={() => {
                setUnlistedSkusOnly((prev) => !prev);
                onClose();
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
              style={{
                background: unlistedSkusOnly
                  ? "rgba(239, 90, 42, 0.12)"
                  : "transparent",
                color: unlistedSkusOnly
                  ? "var(--spark-orange)"
                  : "var(--spark-text)",
              }}
            >
              <span>Unlisted SKUs</span>
              {unlistedSkuCount > 0 ? (
                <span className="mono text-[11px] opacity-80">
                  {unlistedSkuCount}
                </span>
              ) : null}
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onOpenOps();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
            style={{ color: "var(--spark-text)", background: "transparent" }}
          >
            Export CSV / Sheets…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onShowAllPublished();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
            style={{ color: "var(--spark-text)", background: "transparent" }}
          >
            All published
          </button>
          {hasRemovableChips || !isClient ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onPinCurrentView();
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
              style={{ color: "var(--spark-text)", background: "transparent" }}
            >
              + Pin current view
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
