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

/** `# Absolute / % Relative` switch for ranked bar list headers. */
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
  /**
   * Products: where the list is narrow, each name gets a line to itself over its
   * figures, so two products of one brand never look the same.
   */
  nameOnOwnLine?: boolean;
}

/**
 * Interactive HTML ranked bar list: the whole name and its figures on one line, the
 * product's one thin bar underneath. A long name takes a second line; it is never cut.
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
  nameOnOwnLine = false,
}) => {
  const items = computeRankedBarItems(rows, {
    total,
    mode,
    nonAdditive,
    formatValue,
  });

  // The tag tells venues from stores, so a list of only venues needs none.
  const mixed = items.some((item) => !item.venue && !item.quiet);
  // One width for the second figure keeps the first in a straight column.
  const secondWidth = Math.max(0, ...items.map((item) => item.secondaryText?.length ?? 0));

  return (
    <ul
      role="list"
      aria-label={ariaLabel}
      data-ranked-bar-list="true"
      className="@container m-0 p-0 list-none flex flex-col gap-1"
    >
      {items.map((item, idx) => {
        // An event venue has no store page or filter to open.
        const clickable = Boolean(!item.quiet && !item.venue && (item.href || onRowSelect));

        const content = (
          <>
            <span className="spark-rank-line">
              <span className="spark-rank-name">
                <span
                  className={`spark-rank-label ${item.isLeader && !item.quiet ? "font-semibold" : ""}`}
                >
                  {item.label}
                </span>
                {item.sublabel ? (
                  <span className="spark-rank-sub">{` · ${item.sublabel}`}</span>
                ) : null}
                {item.venue && mixed ? (
                  <span className="spark-rank-sub">{" · venue"}</span>
                ) : null}
                {/* Takes no width, or an arrow nobody sees yet would push itself onto a second line. */}
                {clickable ? (
                  <ArrowUpRight
                    size={13}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="inline-block ml-1 -mr-[17px] align-baseline opacity-0 group-hover:opacity-75 transition-opacity [@media(hover:none)]:hidden"
                  />
                ) : null}
              </span>
              <span
                className="spark-rank-figures"
                style={
                  secondWidth > 0
                    ? { gridTemplateColumns: `auto max(3.25rem, ${secondWidth}ch)` }
                    : undefined
                }
              >
                <span>{item.primaryText}</span>
                {secondWidth > 0 ? <span>{item.secondaryText}</span> : null}
              </span>
            </span>
            <span aria-hidden="true" className="spark-bar">
              <span
                data-ranked-bar="true"
                className="transition-[width] duration-200"
                style={{ width: `${item.fillPct}%` }}
              />
            </span>
          </>
        );

        const row = {
          className: "spark-rank-row group",
          title: item.label,
          "data-quiet": item.quiet || undefined,
          "data-name-on-own-line": nameOnOwnLine || undefined,
        };
        const actionEl =
          !item.quiet && renderRowAction ? renderRowAction(rows[idx], idx) : null;
        // A row without a button keeps its figure in line with the rows that have one.
        const gap = renderRowAction ? <span aria-hidden="true" className="spark-row-gap" /> : null;

        let rowEl: React.ReactNode;
        if (clickable && item.href) {
          rowEl = (
            <Link
              {...row}
              to={item.href}
              onClick={(e) => {
                if (!onRowSelect || !isPlainLeftClick(e)) return;
                e.preventDefault();
                onRowSelect(rows[idx], idx);
              }}
            >
              {content}
            </Link>
          );
        } else if (clickable && onRowSelect) {
          rowEl = (
            <button {...row} data-print-keep type="button" onClick={() => onRowSelect(rows[idx], idx)}>
              {content}
            </button>
          );
        } else {
          rowEl = <div {...row}>{content}</div>;
        }

        return (
          <li key={item.key} className="group/row relative flex flex-wrap items-center gap-1.5">
            {rowEl}
            {actionEl ? (
              <RowRevealAction label={item.label} overRow buttons={rowButtons}>
                {actionEl}
              </RowRevealAction>
            ) : (
              gap
            )}
          </li>
        );
      })}
    </ul>
  );
};
