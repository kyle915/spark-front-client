import type { ReactNode } from "react";
import type { KpiDirection } from "@/motion/StudioKpiCard";

export interface FusedKpiDelta {
  direction: KpiDirection;
  label: string;
  sublabel?: string;
}

export interface FusedKpiTabItem {
  key: string;
  label: string;
  figure: ReactNode;
  delta?: FusedKpiDelta | null;
  note?: ReactNode;
  sparklinePoints?: readonly number[];
  untracked?: boolean;
  /** Optional title tooltip on the tab button. */
  title?: string;
}

export interface MonthlyRatePoint {
  labels: string[];
  values: Array<number | null>;
  hasData: boolean;
}

/**
 * Derives a monthly conversion % series (`unitsSold / consumersSampled * 100`)
 * from `TenantKpisQuery.monthlyTrend` rows, leaving months with zero sampled null.
 */
export function computeMonthlyConversionSeries(
  rows: ReadonlyArray<{
    month: string;
    consumersSampled: number;
    unitsSold: number;
  }>,
): MonthlyRatePoint {
  const labels = rows.map((r) => r.month);
  const values = rows.map((r) => {
    if (r.consumersSampled <= 0 || r.unitsSold < 0) return null;
    const pct = (r.unitsSold / r.consumersSampled) * 100;
    return Number.isFinite(pct) ? Math.round(pct * 10) / 10 : null;
  });
  return {
    labels,
    values,
    hasData: values.some((v) => v !== null && v > 0),
  };
}

/** Resolves responsive grid column classes based on tab count. */
export function fusedKpiGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-1 sm:grid-cols-2";
  if (count === 3) return "grid-cols-1 sm:grid-cols-3";
  if (count === 4) return "grid-cols-2 lg:grid-cols-4";
  return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
}
