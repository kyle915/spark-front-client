import type { CSSProperties } from "react";
import { soldNotByProduct, soldPartlyByProduct } from "@/lib/resultLabels";
import type { SkuScorecardItemLike } from "./skuScorecardHelpers";
import type { EfficiencyRow } from "./fieldEfficiency";

export interface NumericRange {
  min: number;
  max: number;
}

/** Computes min and max across finite positive numbers in a column. */
export function computeNumericRange(
  values: ReadonlyArray<number | null | undefined>,
): NumericRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

/**
 * Single-hue cell tint alpha ramp (`0.06` at column min up to `0.24` at column max).
 * Returns null when the cell has no positive finite value.
 */
export function computeRateTintAlpha(
  value: number | null | undefined,
  range: NumericRange | null,
): number | null {
  if (
    !range ||
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0
  ) {
    return null;
  }
  const span = range.max - range.min;
  const ratio = span > 0 ? Math.max(0, Math.min(1, (value - range.min) / span)) : 0.65;
  return Math.round((0.06 + ratio * 0.18) * 1000) / 1000;
}

/**
 * Produces an inline cell background using `--spark-ok-rgb` (no hardcoded hexes)
 * when the `Values & colors` ramp is enabled.
 */
export function rateCellTintStyle(
  alpha: number | null,
  enabled: boolean,
): CSSProperties | undefined {
  if (!enabled || alpha == null || !Number.isFinite(alpha) || alpha <= 0) {
    return undefined;
  }
  return {
    background: `rgba(var(--spark-ok-rgb), ${alpha})`,
  };
}

/** Proportional micro-bar width percentage (0–100) under volume columns. */
export function computeMicroBarPct(
  value: number | null | undefined,
  max: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    !Number.isFinite(max) ||
    max <= 0
  ) {
    return 0;
  }
  return Math.min(100, Math.max(4, Math.round((value / max) * 100)));
}

export interface SkuTableFooterSummary {
  skuCount: number;
  totalDemos: number;
  totalSamples: number;
  totalUnitsSold: number;
  avgUnitsPerDemo: number | null;
  avgConversionPct: number | null;
  weightedUnitsPerDemo: number | null;
  weightedConversionPct: number | null;
  avgFirstTimePct: number | null;
}

const finiteAverage = (
  values: ReadonlyArray<number | null | undefined>,
): number | null => {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) {
      sum += v;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
};

/** Computes totals and averages for the sticky `Total / Avg` footer on `All SKUs`. */
export function computeSkuTableFooter(
  items: ReadonlyArray<
    SkuScorecardItemLike & { readonly conversionSampledBase?: number | null }
  >,
): SkuTableFooterSummary {
  const totalDemos = items.reduce((s, i) => s + Math.max(0, i.demosCount), 0);
  const totalSamples = items.reduce((s, i) => s + Math.max(0, i.samplesCount), 0);
  const totalUnitsSold = items.reduce((s, i) => s + Math.max(0, i.unitsSold), 0);
  const avgUnitsPerDemo = finiteAverage(items.map((i) => i.unitsPerDemo));
  const avgConversionPct = finiteAverage(items.map((i) => i.conversionPct));
  // Units recorded for several SKUs together are not in the total, so no rate
  // can be worked out from it.
  const unitsMissing = items.some((i) => soldNotByProduct(i) || soldPartlyByProduct(i));
  const weightedUnitsPerDemo = unitsMissing
    ? null
    : totalDemos > 0
      ? Math.round((totalUnitsSold / totalDemos) * 10) / 10
      : avgUnitsPerDemo;
  const weightedConversionPct = unitsMissing
    ? null
    : totalSamples > 0
      ? Math.round((totalUnitsSold / totalSamples) * 1000) / 10
      : avgConversionPct;
  const avgFirstTimePct = finiteAverage(items.map((i) => i.firstTimePct));
  return {
    skuCount: items.length,
    totalDemos,
    totalSamples,
    totalUnitsSold,
    avgUnitsPerDemo,
    avgConversionPct,
    weightedUnitsPerDemo,
    weightedConversionPct,
    avgFirstTimePct,
  };
}

export interface EfficiencyTableFooterSummary {
  rowCount: number;
  totalRecaps: number;
  totalSampled: number;
  totalSold: number;
  totalHours: number;
  avgSamplesPerHour: number | null;
  avgUnitsPerHour: number | null;
}

/**
 * Computes totals and weighted hourly averages (falling back to mean of row rates)
 * for the sticky `Total / Avg` footer on `EfficiencyTable`.
 */
export function computeEfficiencyTableFooter(
  rows: ReadonlyArray<EfficiencyRow>,
): EfficiencyTableFooterSummary {
  const totalRecaps = rows.reduce((s, r) => s + Math.max(0, r.recaps), 0);
  const totalSampled = rows.reduce((s, r) => s + Math.max(0, r.sampled), 0);
  const totalSold = rows.reduce((s, r) => s + Math.max(0, r.sold), 0);
  const totalHours = rows.reduce((s, r) => s + Math.max(0, r.hours), 0);

  const avgSamplesPerHour =
    totalHours > 0 && totalSampled > 0
      ? Math.round((totalSampled / totalHours) * 10) / 10
      : finiteAverage(rows.map((r) => r.samplesPerHour));

  const avgUnitsPerHour =
    totalHours > 0 && totalSold > 0
      ? Math.round((totalSold / totalHours) * 10) / 10
      : finiteAverage(rows.map((r) => r.unitsPerHour));

  return {
    rowCount: rows.length,
    totalRecaps,
    totalSampled,
    totalSold,
    totalHours,
    avgSamplesPerHour,
    avgUnitsPerHour,
  };
}
