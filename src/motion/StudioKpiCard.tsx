import React from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { splitDeltaLabel } from "./sparklineMath";

export type KpiDirection = "up" | "down" | "flat";

/**
 * High-contrast, zero-truncation KPI delta badge across Client Home,
 * Executive Snapshot, Reports, and Shelf & Voice KPI cards.
 */
export const KpiDeltaBadge: React.FC<{
  direction: KpiDirection;
  label: React.ReactNode;
  sublabel?: React.ReactNode;
  invertGood?: boolean;
}> = ({ direction, label, sublabel, invertGood = false }) => {
  const isPositive =
    direction === "flat"
      ? null
      : invertGood
        ? direction === "down"
        : direction === "up";

  const style: React.CSSProperties =
    isPositive === true
      ? {
          background: "var(--spark-ok-bg, rgba(148, 224, 64, 0.15))",
          color: "var(--spark-ok-ink)",
          border: "1px solid var(--spark-ok-border, rgba(148, 224, 64, 0.34))",
        }
      : isPositive === false
        ? {
            background: "rgba(var(--spark-ink-rgb), 0.05)",
            color: "var(--spark-text-secondary)",
            border: "1px solid var(--spark-border)",
          }
        : {
            background: "var(--spark-surface)",
            color: "var(--spark-text-secondary)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
          };

  const parsed =
    typeof label === "string" && sublabel === undefined
      ? splitDeltaLabel(label)
      : null;

  const badgeContent = parsed ? parsed.figure : label;
  const trailingContext =
    sublabel !== undefined ? sublabel : (parsed?.context ?? null);

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 max-w-full">
      <span
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs tab-num whitespace-nowrap ${isPositive === true ? "font-semibold" : "font-medium"}`}
        style={style}
      >
        {direction === "up" ? (
          <TrendingUp size={11.5} strokeWidth={2.3} className="shrink-0" />
        ) : null}
        {direction === "down" ? (
          <TrendingDown size={11.5} strokeWidth={2.3} className="shrink-0" />
        ) : null}
        <span>{badgeContent}</span>
      </span>
      {trailingContext ? (
        <span
          className="text-xs font-medium tab-num whitespace-nowrap"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {trailingContext}
        </span>
      ) : null}
    </span>
  );
};

/**
 * @deprecated Inline SVG sparklines inside KPI tiles are retired per DESIGN.md.
 * Kept as a no-op export for backwards compatibility (renders zero SVG).
 */
export const MiniSparkline: React.FC<{
  points?: readonly number[];
  tone?: "positive" | "negative" | "neutral";
  width?: number;
  height?: number;
}> = () => null;

/**
 * Matching-height hairline skeleton for KPI items and cards (zero layout shift).
 */
export const StudioKpiSkeleton: React.FC<{
  variant?: "inline" | "card";
  label?: string;
}> = ({ variant = "card", label }) => {
  if (variant === "inline") {
    return (
      <div
        className="min-w-0 space-y-2 py-0.5"
        aria-busy="true"
        aria-label={label ? `Loading ${label}` : "Loading metric"}
      >
        <div
          className="h-3.5 w-28 rounded animate-pulse"
          style={{ background: "var(--spark-surface-2)" }}
        />
        <div
          className="h-8 w-24 rounded-md animate-pulse"
          style={{ background: "var(--spark-surface-2)" }}
        />
        <div
          className="h-4 w-32 rounded-full animate-pulse"
          style={{ background: "var(--spark-surface-2)" }}
        />
      </div>
    );
  }
  return (
    <div
      className="spark-card p-5 space-y-2.5"
      aria-busy="true"
      aria-label={label ? `Loading ${label}` : "Loading metric card"}
    >
      <div
        className="h-3.5 w-32 rounded animate-pulse"
        style={{ background: "var(--spark-surface-2)" }}
      />
      <div
        className="h-8 w-24 rounded-md animate-pulse"
        style={{ background: "var(--spark-surface-2)" }}
      />
      <div
        className="h-4 w-28 rounded-full animate-pulse"
        style={{ background: "var(--spark-surface-2)" }}
      />
    </div>
  );
};
