import React, { type MouseEvent } from "react";
import { Link } from "react-router";
import { ArrowUpRight } from "lucide-react";
import {
  computeRankedBarItems,
  type RankedBarListInputRow,
  type RankedDisplayMode,
} from "./rankedBarListMath";
import { RowRevealAction } from "./RowRevealAction";

function isPlainLeftClick(e: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey
  );
}

/** Segmented `# Absolute / % Relative` pill toggle for ranked bar list headers. */
export const RankedBarModeToggle: React.FC<{
  mode: RankedDisplayMode;
  onChange: (next: RankedDisplayMode) => void;
  ariaLabel?: string;
}> = ({ mode, onChange, ariaLabel = "Bar value display" }) => (
  <div className="pill-group" role="group" aria-label={ariaLabel}>
    <button
      type="button"
      onClick={() => onChange("absolute")}
      aria-pressed={mode === "absolute"}
      className={`pill-btn whitespace-nowrap ${mode === "absolute" ? "on" : ""}`}
      title="Scale bars by absolute count"
    >
      # Absolute
    </button>
    <button
      type="button"
      onClick={() => onChange("relative")}
      aria-pressed={mode === "relative"}
      className={`pill-btn whitespace-nowrap ${mode === "relative" ? "on" : ""}`}
      title="Scale bars by % share of total"
    >
      % Relative
    </button>
  </div>
);

export interface RankedBarListProps {
  rows: ReadonlyArray<RankedBarListInputRow>;
  /** Whole split total for accurate `% share` even when a large tail is omitted as an aside. */
  total?: number;
  mode: RankedDisplayMode;
  nonAdditive?: boolean;
  ariaLabel?: string;
  onRowSelect?: (row: RankedBarListInputRow, index: number) => void;
  formatValue?: (n: number) => string;
  /** Optional trailing action, shown on row hover or focus (e.g. Build Buyer Pack). */
  renderRowAction?: (row: RankedBarListInputRow, index: number) => React.ReactNode;
  /** How many buttons that is, so they never cover the row's name. */
  rowButtons?: "one" | "two";
}

/**
 * Interactive HTML ranked bar list: renders full, non-truncated store/state/SKU/brand
 * names over a subtle proportional fill bar with right-aligned tabular count & % share.
 */
export const RankedBarList: React.FC<RankedBarListProps> = ({
  rows,
  total,
  mode,
  nonAdditive = false,
  ariaLabel,
  onRowSelect,
  formatValue,
  renderRowAction,
  rowButtons,
}) => {
  const items = computeRankedBarItems(rows, {
    total,
    mode,
    nonAdditive,
    formatValue,
  });

  // The tag tells venues from stores, so a list of only venues needs none.
  const mixed = items.some((item) => !item.venue && !item.quiet);

  return (
    <ul
      role="list"
      aria-label={ariaLabel}
      data-ranked-bar-list="true"
      className="@container m-0 p-0 list-none flex flex-col gap-1.5"
    >
      {items.map((item, idx) => {
        // An event venue has no store page or filter to open.
        const clickable = Boolean(!item.quiet && !item.venue && (item.href || onRowSelect));
        const fillBg = item.quiet
          ? "rgba(var(--spark-ink-rgb), 0.045)"
          : item.isLeader
            ? "rgba(var(--spark-ok-rgb), 0.14)"
            : "rgba(var(--spark-ink-rgb), 0.08)";

        const content = (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 rounded-[7px] transition-[width] duration-200"
              style={{
                width: `${item.fillPct}%`,
                background: fillBg,
              }}
            />
            <span className={`relative z-[1] flex items-center gap-x-2 min-w-0 flex-1 pr-3 ${item.sublabel ? "flex-wrap" : ""}`}>
              <span
                className={`text-sm leading-snug break-words ${
                  item.quiet
                    ? "font-normal italic"
                    : clickable
                      ? "font-medium group-hover:underline underline-offset-2"
                      : "font-medium"
                }`}
                style={{
                  color: item.quiet
                    ? "var(--spark-text-secondary)"
                    : "var(--spark-text)",
                }}
              >
                {item.label}
              </span>
              {item.venue && mixed ? (
                <span
                  className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium shrink-0"
                  style={{
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-meta)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  venue
                </span>
              ) : null}
              {item.sublabel ? (
                <span
                  className="hidden sm:inline text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  · {item.sublabel}
                </span>
              ) : null}
              {clickable ? (
                <ArrowUpRight
                  size={13}
                  strokeWidth={1.9}
                  aria-hidden="true"
                  className="shrink-0 opacity-0 group-hover:opacity-75 transition-opacity"
                  style={{ color: "var(--spark-text-secondary)" }}
                />
              ) : null}
            </span>

            <span className="relative z-[1] flex items-baseline justify-end gap-2.5 shrink-0 tab-num">
              <span
                className="text-sm font-semibold whitespace-nowrap"
                style={{
                  color: item.quiet
                    ? "var(--spark-text-secondary)"
                    : "var(--spark-text)",
                }}
              >
                {item.primaryText}
              </span>
              {item.secondaryText ? (
                <span
                  className="text-xs font-medium whitespace-nowrap text-right min-w-[3.25rem]"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {item.secondaryText}
                </span>
              ) : null}
            </span>
          </>
        );

        const rowClass =
          "group relative w-full flex items-center justify-between gap-2 min-h-[36px] px-3 py-1.5 rounded-[7px] text-left transition-colors";
        const rowStyle: React.CSSProperties = {
          background: "rgba(var(--spark-ink-rgb), 0.02)",
        };
        const actionEl =
          !item.quiet && renderRowAction ? renderRowAction(rows[idx], idx) : null;

        if (clickable && item.href) {
          return (
            <li key={item.key} className="group/row relative flex flex-wrap items-center gap-1.5">
              <Link
                to={item.href}
                onClick={(e) => {
                  if (!onRowSelect || !isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onRowSelect(rows[idx], idx);
                }}
                className={`${rowClass} flex-1 min-w-0 no-underline hover:bg-[var(--spark-surface-2)]`}
                style={rowStyle}
                title={item.label}
              >
                {content}
              </Link>
              {actionEl ? <RowRevealAction label={item.label} overRow buttons={rowButtons}>{actionEl}</RowRevealAction> : null}
            </li>
          );
        }

        if (clickable && onRowSelect) {
          return (
            <li key={item.key} className="group/row relative flex flex-wrap items-center gap-1.5">
              <button
                data-print-keep
                type="button"
                onClick={() => onRowSelect(rows[idx], idx)}
                className={`${rowClass} flex-1 min-w-0 border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]`}
                style={rowStyle}
                title={item.label}
              >
                {content}
              </button>
              {actionEl ? <RowRevealAction label={item.label} overRow buttons={rowButtons}>{actionEl}</RowRevealAction> : null}
            </li>
          );
        }

        return (
          <li key={item.key} className="group/row relative flex flex-wrap items-center gap-1.5">
            <div className={`${rowClass} flex-1 min-w-0`} style={rowStyle} title={item.label}>
              {content}
            </div>
            {actionEl ? <RowRevealAction label={item.label} overRow buttons={rowButtons}>{actionEl}</RowRevealAction> : null}
          </li>
        );
      })}
    </ul>
  );
};
