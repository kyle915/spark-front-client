import React, { type KeyboardEvent } from "react";
import { KpiDeltaBadge } from "@/motion/StudioKpiCard";
import { fusedKpiGridClass, type FusedKpiTabItem } from "./fusedKpiTabs";

export interface FusedKpiHeaderBandProps {
  items: ReadonlyArray<FusedKpiTabItem>;
  /** Currently active tab key when used as a chart metric switcher. */
  activeKey?: string | null;
  /** Selecting a tab switches the attached chart series below. */
  onSelect?: (key: string) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Hairline-divided KPI header band fused directly to the top of a chart card.
 * Clicking a KPI tab switches the active chart series below it while displaying
 * tabular numerals and delta pills.
 */
export const FusedKpiHeaderBand: React.FC<FusedKpiHeaderBandProps> = ({
  items,
  activeKey = null,
  onSelect,
  ariaLabel = "Chart KPI metrics",
  className = "",
}) => {
  if (items.length === 0) return null;
  const interactive = typeof onSelect === "function";

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (!interactive || items.length < 2) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSelect(items[(idx + 1) % items.length].key);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSelect(items[(idx - 1 + items.length) % items.length].key);
    }
  };

  return (
    <div
      role={interactive ? "tablist" : undefined}
      aria-label={ariaLabel}
      data-fused-kpi-band="true"
      className={`grid ${fusedKpiGridClass(items.length)} overflow-hidden ${className}`.trim()}
      style={{
        borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      {items.map((item, idx) => {
        const isActive = interactive && activeKey === item.key;

        const cellInner = (
          <>
            {interactive ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] transition-opacity duration-150"
                style={{
                  background: "var(--spark-lime)",
                  opacity: isActive ? 1 : 0,
                }}
              />
            ) : null}

            <div className="w-full min-w-0">
              <p
                className="text-xs font-medium m-0 leading-snug"
                style={{
                  color: isActive
                    ? "var(--spark-text)"
                    : "var(--spark-text-secondary)",
                }}
              >
                {item.label}
              </p>
              <div
                className={`display tab-num mt-1.5 font-semibold leading-none ${
                  item.untracked
                    ? "text-sm font-normal"
                    : "text-xl sm:text-2xl"
                }`}
                style={{
                  color: item.untracked
                    ? "var(--spark-text-meta)"
                    : "var(--spark-text)",
                  letterSpacing: item.untracked ? undefined : "-0.03em",
                }}
              >
                {item.figure}
              </div>
            </div>

            {item.delta ? (
              <div className="mt-2">
                <KpiDeltaBadge
                  direction={item.delta.direction}
                  label={item.delta.label}
                  sublabel={item.delta.sublabel}
                />
              </div>
            ) : null}

            {item.note ? (
              <p
                className="text-[11px] tab-num m-0 mt-1.5 leading-snug w-full"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {item.note}
              </p>
            ) : null}
          </>
        );

        const cellStyle: React.CSSProperties = {
          background: isActive ? "var(--spark-surface-2)" : "transparent",
          borderLeft:
            idx > 0
              ? "1px solid var(--spark-hairline, var(--spark-border))"
              : undefined,
          borderTop:
            idx >= 2
              ? "1px solid var(--spark-hairline, var(--spark-border))"
              : undefined,
        };

        const resetTopBorderClass =
          idx < 2
            ? ""
            : items.length >= 5
              ? "xl:!border-t-0"
              : items.length === 4
                ? "lg:!border-t-0"
                : "sm:!border-t-0";

        if (interactive) {
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(item.key)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              title={item.title}
              className={`relative flex flex-col items-start text-left px-4 py-3.5 sm:px-5 sm:py-4 min-w-0 border-0 cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)] ${resetTopBorderClass}`}
              style={cellStyle}
            >
              {cellInner}
            </button>
          );
        }

        return (
          <div
            key={item.key}
            title={item.title}
            className={`relative flex flex-col items-start text-left px-4 py-3.5 sm:px-5 sm:py-4 min-w-0 ${resetTopBorderClass}`}
            style={cellStyle}
          >
            {cellInner}
          </div>
        );
      })}
    </div>
  );
};
