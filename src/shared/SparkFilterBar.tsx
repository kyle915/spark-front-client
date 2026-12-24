import type { ReactNode } from "react";

/**
 * Consistent filter chrome — search slot + chips/controls with shared spacing.
 * Soft X density lives in `.spark-filter-bar` (square-ui / admin-kit patterns).
 */
export function SparkFilterBar({
  label,
  search,
  children,
  trailing,
  className = "",
}: {
  /** Names the bar for a screen reader. Not drawn: the page title is above it. */
  label?: string;
  search?: ReactNode;
  children?: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`spark-filter-bar ${className}`.trim()}
      role="toolbar"
      aria-label={label ?? "Filters"}
    >
      {search}
      {children}
      {trailing ? <span className="flex-1 min-w-[0.5rem]" /> : null}
      {trailing}
    </div>
  );
}

export default SparkFilterBar;
