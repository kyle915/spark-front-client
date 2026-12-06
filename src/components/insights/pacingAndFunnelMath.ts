export interface BulletGoalInput {
  current: number;
  target: number;
  year: number;
  now?: Date;
}

export interface BulletGoalMetrics {
  current: number;
  target: number;
  pacePct: number;
  fillWidthPct: number;
  elapsedPct: number;
  gap: number;
  overTarget: number;
  weeksLeft: number;
  weeklyNeed: number | null;
  status: "ahead" | "behind" | "unset";
  statusLabel: string;
  paceDeltaPts: number | null;
}

export function computeYearElapsedPct(year: number, now: Date = new Date()): number {
  const start = new Date(year, 0, 1);
  const end = new Date(year + 1, 0, 1);
  const total = end.getTime() - start.getTime();
  const done = Math.min(Math.max(now.getTime() - start.getTime(), 0), total);
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

export function computeWeeksRemainingInYear(year: number, now: Date = new Date()): number {
  const end = new Date(year + 1, 0, 1);
  const ms = Math.max(end.getTime() - now.getTime(), 0);
  return Math.max(1, Math.ceil(ms / (7 * 24 * 60 * 60 * 1000)));
}

/**
 * Pure math for PaceToGoalHero's horizontal bullet bar with vertical Year elapsed marker.
 */
export function computeBulletGoalMetrics({
  current,
  target,
  year,
  now = new Date(),
}: BulletGoalInput): BulletGoalMetrics {
  const safeCurrent = Number.isFinite(current) ? Math.max(0, current) : 0;
  const safeTarget = Number.isFinite(target) ? Math.max(0, target) : 0;
  const elapsedPct = computeYearElapsedPct(year, now);
  const weeksLeft = computeWeeksRemainingInYear(year, now);

  if (safeTarget <= 0) {
    return {
      current: safeCurrent,
      target: 0,
      pacePct: 0,
      fillWidthPct: 0,
      elapsedPct,
      gap: 0,
      overTarget: 0,
      weeksLeft,
      weeklyNeed: null,
      status: "unset",
      statusLabel: "No target set",
      paceDeltaPts: null,
    };
  }

  const pacePct = (safeCurrent / safeTarget) * 100;
  const fillWidthPct = Math.max(0, Math.min(100, Math.round(pacePct * 10) / 10));
  const gap = Math.max(safeTarget - safeCurrent, 0);
  const overTarget = Math.max(safeCurrent - safeTarget, 0);
  const weeklyNeed = Math.ceil(gap / weeksLeft);
  const paceDeltaPts = Math.round(pacePct - elapsedPct);
  const status = pacePct >= elapsedPct ? "ahead" : "behind";
  const statusLabel =
    overTarget > 0
      ? "Goal met"
      : paceDeltaPts > 0
        ? `+${paceDeltaPts} pts ahead of pace`
        : paceDeltaPts === 0
          ? "Right on calendar pace"
          : `${paceDeltaPts} pts behind calendar pace`;

  return {
    current: safeCurrent,
    target: safeTarget,
    pacePct,
    fillWidthPct,
    elapsedPct,
    gap,
    overTarget,
    weeksLeft,
    weeklyNeed,
    status,
    statusLabel,
    paceDeltaPts,
  };
}

export interface ActivationBucketInput {
  key: string;
  label: string;
  count: number;
}

export interface StackedMixSegment {
  key: string;
  label: string;
  count: number;
  sharePct: number;
  active: boolean;
}

/**
 * Pure math for collapsing By activation type into one segmented 100% stacked bar.
 */
export function computeStackedMixSegments(
  buckets: ReadonlyArray<ActivationBucketInput>,
): {
  segments: StackedMixSegment[];
  total: number;
  demoted: boolean;
} {
  const display = buckets.filter((b) => b.key !== "other" || b.count > 0);
  const total = display.reduce((sum, b) => sum + Math.max(0, b.count), 0);
  const zeroCount = display.filter((b) => b.count <= 0).length;
  const demoted = total === 0 || zeroCount >= Math.max(1, display.length - 1);

  const segments = display.map((b) => {
    const count = Math.max(0, b.count);
    const sharePct = total > 0 ? Math.round((count / total) * 100) : 0;
    return {
      key: b.key,
      label: b.label,
      count,
      sharePct,
      active: count > 0,
    };
  });

  return { segments, total, demoted };
}

export interface FunnelStepView {
  key: "engaged" | "sampled" | "sold";
  label: string;
  count: number;
  barPct: number;
  note?: string;
}

export interface FunnelConversionData {
  steps: [FunnelStepView, FunnelStepView, FunnelStepView];
  /** Conversion badge from Engaged -> Sampled (e.g. "78.4%" or "100%"). */
  engagedToSampledBadge: string | null;
  /** Conversion badge from Sampled -> Sold (e.g. "24.5%"). */
  sampledToSoldBadge: string | null;
  /** True when we have at least one non-zero step to show. */
  hasData: boolean;
}

const formatStepPct = (num: number, denom: number): string | null => {
  if (!Number.isFinite(num) || !Number.isFinite(denom) || denom <= 0 || num < 0) {
    return null;
  }
  const raw = Math.min(100, (num / denom) * 100);
  const rounded = Math.round(raw * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
};

/**
 * Builds the 3-stage Engaged -> Sampled -> Sold funnel with honest step-to-step
 * conversion badges and zero division-by-zero risks.
 */
export function computeFunnelSteps(opts: {
  engaged?: number | null;
  sampled?: number | null;
  sold?: number | null;
  explicitConvPct?: number | null;
}): FunnelConversionData {
  const safeSampled = Math.max(0, Math.round(opts.sampled ?? 0));
  const safeSold = Math.max(0, Math.round(opts.sold ?? 0));
  const rawEngaged = Math.max(0, Math.round(opts.engaged ?? 0));
  const effectiveEngaged = Math.max(rawEngaged, safeSampled);
  const distinctEngaged = rawEngaged > safeSampled;

  const base = Math.max(effectiveEngaged, safeSampled, safeSold, 1);
  const engagedToSampledBadge =
    effectiveEngaged > 0 && safeSampled > 0
      ? formatStepPct(safeSampled, effectiveEngaged)
      : null;

  let sampledToSoldBadge: string | null = null;
  if (
    typeof opts.explicitConvPct === "number" &&
    Number.isFinite(opts.explicitConvPct) &&
    opts.explicitConvPct > 0 &&
    safeSold > 0
  ) {
    const r = Math.round(opts.explicitConvPct * 10) / 10;
    sampledToSoldBadge = `${Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)}%`;
  } else if (safeSampled > 0 && safeSold > 0) {
    sampledToSoldBadge = formatStepPct(safeSold, safeSampled);
  }

  return {
    steps: [
      {
        key: "engaged",
        label: "Engaged",
        count: effectiveEngaged,
        barPct: effectiveEngaged > 0 ? 100 : 0,
        note: distinctEngaged ? "shoppers reached" : "incl. sampled",
      },
      {
        key: "sampled",
        label: "Sampled",
        count: safeSampled,
        barPct:
          safeSampled > 0
            ? Math.max(6, Math.min(100, Math.round((safeSampled / base) * 100)))
            : 0,
        note: "tasted product",
      },
      {
        key: "sold",
        label: "Sold",
        count: safeSold,
        barPct:
          safeSold > 0
            ? Math.max(4, Math.min(100, Math.round((safeSold / base) * 100)))
            : 0,
        note: "units purchased",
      },
    ],
    engagedToSampledBadge,
    sampledToSoldBadge,
    hasData: effectiveEngaged > 0 || safeSampled > 0 || safeSold > 0,
  };
}
