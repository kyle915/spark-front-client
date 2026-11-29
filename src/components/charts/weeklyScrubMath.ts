import type { ReportChartMetric } from "@/components/pages/reports/programReportHelpers";
import { formatPercentDelta } from "@/components/pages/reports/programReportHelpers";
import type { KpiDirection } from "@/motion/StudioKpiCard";
import { splitDeltaLabel } from "@/motion/sparklineMath";

export interface WeeklyBucketPoint {
  consumers: number;
  recaps: number;
}

export interface WeeklyScrubDelta {
  direction: KpiDirection;
  label: string;
  sublabel?: string;
}

export interface WeeklyScrubReadout {
  value: number;
  contextLabel: string;
  delta: WeeklyScrubDelta | null;
  isHovering: boolean;
  note?: string | null;
}

export interface ComputeWeeklyScrubReadoutInput {
  labels: ReadonlyArray<string>;
  values: ReadonlyArray<number>;
  rows?: ReadonlyArray<WeeklyBucketPoint> | null;
  metric?: ReportChartMetric;
  hoveredIndex: number | null;
  alignedPrior?: ReadonlyArray<number | null> | null;
  priorRows?: ReadonlyArray<WeeklyBucketPoint> | null;
  priorShortLabel?: string;
  restingContextLabel?: string;
}

const sanitizeNonNeg = (n: number | null | undefined): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0;

/**
 * Computes the resting aggregate headline number across weekly rows.
 * For `"avg"`, computes the weighted period average (`sum(consumers) / sum(recaps)`),
 * never the sum of per-week averages.
 */
export function computeWeeklyRestingAggregate(
  rows: ReadonlyArray<WeeklyBucketPoint>,
  metric: ReportChartMetric,
): number {
  if (rows.length === 0) return 0;
  if (metric === "avg") {
    let totalConsumers = 0;
    let totalRecaps = 0;
    for (const row of rows) {
      totalConsumers += sanitizeNonNeg(row.consumers);
      totalRecaps += sanitizeNonNeg(row.recaps);
    }
    return totalRecaps > 0 ? Math.round(totalConsumers / totalRecaps) : 0;
  }
  if (metric === "activations") {
    let totalRecaps = 0;
    for (const row of rows) {
      totalRecaps += sanitizeNonNeg(row.recaps);
    }
    return totalRecaps;
  }
  let totalConsumers = 0;
  for (const row of rows) {
    totalConsumers += sanitizeNonNeg(row.consumers);
  }
  return totalConsumers;
}

/**
 * Computes a clean, division-by-zero-safe delta descriptor suitable for `KpiDeltaBadge`.
 * Never emits `NaN` or `Infinity`.
 */
export function computeBucketDelta(
  current: number,
  previous: number | null | undefined,
  priorContextLabel: string,
): WeeklyScrubDelta | null {
  if (
    !Number.isFinite(current) ||
    previous == null ||
    !Number.isFinite(previous)
  ) {
    return null;
  }
  const cleanContext = priorContextLabel.trim() || "prior";
  if (previous <= 0) {
    if (current > 0) {
      return {
        direction: "flat",
        label: "New",
        sublabel: `vs 0 ${cleanContext}`,
      };
    }
    return {
      direction: "flat",
      label: "0%",
      sublabel: `vs ${cleanContext}`,
    };
  }

  const badge = formatPercentDelta(current, previous, cleanContext);
  if (!badge) return null;
  const { figure, context } = splitDeltaLabel(badge.text);
  return {
    direction: badge.direction,
    label: figure,
    sublabel: context ?? undefined,
  };
}

/**
 * Computes the headline readout (`CountReel` value, context label, and delta badge)
 * for either the resting window or an actively scrubbed weekly bucket.
 */
export function computeWeeklyScrubReadout({
  labels,
  values,
  rows,
  metric = "sampled",
  hoveredIndex,
  alignedPrior = null,
  priorRows = null,
  priorShortLabel = "prior window",
  restingContextLabel,
}: ComputeWeeklyScrubReadoutInput): WeeklyScrubReadout {
  const safeValues = values.map((v) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0,
  );
  const activeIdx =
    hoveredIndex !== null &&
    Number.isInteger(hoveredIndex) &&
    hoveredIndex >= 0 &&
    hoveredIndex < safeValues.length
      ? hoveredIndex
      : null;

  if (activeIdx === null) {
    const value = rows
      ? computeWeeklyRestingAggregate(rows, metric)
      : safeValues.reduce((sum, v) => sum + sanitizeNonNeg(v), 0);

    const defaultRestingContext =
      safeValues.length === 0
        ? "No weeks"
        : metric === "avg"
          ? "Period avg"
          : safeValues.length === 1
            ? labels[0] || "1 week"
            : `${safeValues.length}-week total`;

    const contextLabel = restingContextLabel || defaultRestingContext;

    let delta: WeeklyScrubDelta | null = null;
    if (alignedPrior != null && priorRows != null) {
      const priorAgg = computeWeeklyRestingAggregate(priorRows, metric);
      delta = computeBucketDelta(value, priorAgg, priorShortLabel);
    }

    return {
      value,
      contextLabel,
      delta,
      isHovering: false,
      note: null,
    };
  }

  const value = safeValues[activeIdx] ?? 0;
  const contextLabel = labels[activeIdx] || `Week ${activeIdx + 1}`;

  if (alignedPrior != null) {
    const priorVal = alignedPrior[activeIdx];
    if (priorVal == null || !Number.isFinite(priorVal)) {
      return {
        value,
        contextLabel,
        delta: null,
        isHovering: true,
        note: `No ${priorShortLabel} data`,
      };
    }
    return {
      value,
      contextLabel,
      delta: computeBucketDelta(value, priorVal, priorShortLabel),
      isHovering: true,
      note: null,
    };
  }

  if (activeIdx > 0) {
    const prevVal = safeValues[activeIdx - 1];
    return {
      value,
      contextLabel,
      delta: computeBucketDelta(value, prevVal, "prev wk"),
      isHovering: true,
      note: null,
    };
  }

  return {
    value,
    contextLabel,
    delta: null,
    isHovering: true,
    note: safeValues.length <= 1 ? "Single week" : "First week",
  };
}
