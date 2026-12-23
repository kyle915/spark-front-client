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

/** The share of the target to print. It reads 100% only once nothing remains. */
export function goalPctShown(current: number, target: number): number {
  if (!(target > 0)) return 0;
  const pct = Math.max(0, Math.round((current / target) * 100));
  return current < target ? Math.min(99, pct) : pct;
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
} {
  const display = buckets.filter((b) => b.key !== "other" || b.count > 0);
  const total = display.reduce((sum, b) => sum + Math.max(0, b.count), 0);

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

  return { segments, total };
}

export interface ConversionSteps {
  /** People or samples counted for conversion. */
  counted: number;
  sold: number;
  /** The server's own rate for those two counts, or null when it gave none. */
  pct: string | null;
}

/**
 * The two counts behind the conversion rate. Consumers sampled is a different
 * total (it includes field events), so it is never a step here.
 */
export function conversionSteps(opts: {
  counted?: number | null;
  sold?: number | null;
  pct?: number | null;
}): ConversionSteps | null {
  const counted = Math.round(opts.counted ?? 0);
  const sold = Math.round(opts.sold ?? 0);
  if (!(counted > 0) || !(sold > 0)) return null;
  return {
    counted,
    sold,
    pct: opts.pct != null && Number.isFinite(opts.pct) ? `${opts.pct.toFixed(1)}%` : null,
  };
}
