export interface WeekPoint {
  readonly consumers: number;
  readonly recaps: number;
}

export interface RecentDecline {
  pct: number;
  recent: number;
  before: number;
  recentRecaps: number;
  beforeRecaps: number;
  fewerRecaps: boolean;
}

/** Below this, two slow weeks are noise rather than a trend. */
const MIN_BEFORE_CONSUMERS = 100;
const MIN_BEFORE_RECAPS = 3;
const MIN_DROP_PCT = 20;

/**
 * The last two full weeks against the two before them, when they fell by a
 * fifth or more. A long window can be up overall while the program is slowing,
 * and the headline change hides that. The week in progress is never counted.
 */
export function recentDecline(
  weeks: ReadonlyArray<WeekPoint>,
  provisionalIndex: number | null,
): RecentDecline | null {
  const full = provisionalIndex === null ? weeks : weeks.slice(0, provisionalIndex);
  if (full.length < 4) return null;
  const sum = (rows: ReadonlyArray<WeekPoint>, key: keyof WeekPoint) =>
    rows.reduce((total, w) => total + Math.max(0, w[key]), 0);
  const last = full.slice(-2);
  const prev = full.slice(-4, -2);
  const recent = sum(last, "consumers");
  const before = sum(prev, "consumers");
  const recentRecaps = sum(last, "recaps");
  const beforeRecaps = sum(prev, "recaps");
  if (before < MIN_BEFORE_CONSUMERS || beforeRecaps < MIN_BEFORE_RECAPS) return null;
  const pct = Math.round(((before - recent) / before) * 100);
  if (pct < MIN_DROP_PCT) return null;
  return {
    pct,
    recent,
    before,
    recentRecaps,
    beforeRecaps,
    fewerRecaps: recentRecaps < beforeRecaps,
  };
}
