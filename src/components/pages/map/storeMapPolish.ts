export interface CoverageInput {
  all: number;
  sampled: number;
  repeat: number;
  planned: number;
  neverVisited: number;
}

export interface AccountCoverageSummary {
  totalStores: number;
  visitedCount: number;
  visitedPct: number;
  repeatCount: number;
  plannedCount: number;
  neverVisitedCount: number;
  headline: string;
}

/** Compute % of target stores with >= 1 filed recap (sampled + repeat). */
export function computeAccountCoverageSummary(
  counts: CoverageInput,
): AccountCoverageSummary {
  const totalStores = Math.max(0, counts.all);
  const visitedCount = Math.max(0, counts.sampled + counts.repeat);
  const visitedPct =
    totalStores > 0
      ? Math.min(100, Math.round((visitedCount / totalStores) * 100))
      : 0;
  const headline =
    totalStores === 0
      ? "0% sampled"
      : `${visitedPct}% sampled (${visitedCount.toLocaleString("en-US")} of ${totalStores.toLocaleString("en-US")})`;

  return {
    totalStores,
    visitedCount,
    visitedPct,
    repeatCount: Math.max(0, counts.repeat),
    plannedCount: Math.max(0, counts.planned),
    neverVisitedCount: Math.max(0, counts.neverVisited),
    headline,
  };
}

export interface WaveStoreSummaryItem {
  market?: string | null;
  state?: string | null;
}

export interface WaveIslandSummary {
  storeCount: number;
  marketCount: number;
  stateCount: number;
  topMarkets: string[];
  overflowMarkets: number;
  summaryLabel: string;
}

/** Summarize checked stores for the floating Account Map Wave Builder Island. */
export function summarizeWaveIsland(
  stores: ReadonlyArray<WaveStoreSummaryItem>,
  maxMarketPills = 3,
): WaveIslandSummary {
  const storeCount = stores.length;
  const marketTallies = new Map<string, { label: string; count: number }>();
  const states = new Set<string>();

  for (const s of stores) {
    const st = (s.state || "").trim().toUpperCase();
    if (st) states.add(st);
    const rawMarket = (s.market || st || "").trim();
    if (rawMarket) {
      const key = rawMarket.toLowerCase();
      const prev = marketTallies.get(key);
      if (prev) prev.count += 1;
      else marketTallies.set(key, { label: rawMarket, count: 1 });
    }
  }

  const orderedMarkets = [...marketTallies.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map((m) => m.label);

  const marketCount = orderedMarkets.length;
  const topMarkets = orderedMarkets.slice(0, maxMarketPills);
  const overflowMarkets = Math.max(0, marketCount - topMarkets.length);

  const parts = [
    `${storeCount.toLocaleString("en-US")} ${storeCount === 1 ? "store" : "stores"}`,
  ];
  if (marketCount > 0) {
    parts.push(
      `${marketCount.toLocaleString("en-US")} ${marketCount === 1 ? "market" : "markets"}`,
    );
  } else if (states.size > 0) {
    parts.push(
      `${states.size.toLocaleString("en-US")} ${states.size === 1 ? "state" : "states"}`,
    );
  }

  return {
    storeCount,
    marketCount,
    stateCount: states.size,
    topMarkets,
    overflowMarkets,
    summaryLabel: parts.join(" · "),
  };
}

/**
 * Step backward (`-1` via `[`) or forward (`+1` via `]`) across placed map pins.
 * Wraps seamlessly at either end and starts at the first (or last) pin when
 * nothing is currently selected.
 */
export function stepStorePinKey(
  placedStores: ReadonlyArray<{ key: string }>,
  currentKey: string | null,
  delta: -1 | 1,
): string | null {
  const n = placedStores.length;
  if (n === 0) return null;
  const idx = currentKey
    ? placedStores.findIndex((s) => s.key === currentKey)
    : -1;
  if (idx === -1) {
    return delta > 0 ? placedStores[0].key : placedStores[n - 1].key;
  }
  return placedStores[(idx + delta + n) % n].key;
}

export interface MapPopoverPlacement {
  left: number;
  top: number;
  placement: "above" | "below";
  arrowOffsetX: number;
  visible: boolean;
}

/**
 * Compute clamped container pixel coordinates for the custom `.spark-card`
 * map popover so it tracks its pin without clipping against map edges.
 */
export function computeMapPopoverPlacement({
  pinX,
  pinY,
  containerWidth,
  containerHeight,
  cardWidth = 316,
  cardHeight = 256,
  pinOffset = 22,
  margin = 12,
}: {
  pinX: number;
  pinY: number;
  containerWidth: number;
  containerHeight: number;
  cardWidth?: number;
  cardHeight?: number;
  pinOffset?: number;
  margin?: number;
}): MapPopoverPlacement {
  const visible =
    Number.isFinite(pinX) &&
    Number.isFinite(pinY) &&
    pinX >= -48 &&
    pinX <= containerWidth + 48 &&
    pinY >= -48 &&
    pinY <= containerHeight + 48;

  const maxLeft = Math.max(margin, containerWidth - cardWidth - margin);
  const left = Math.min(maxLeft, Math.max(margin, pinX - cardWidth / 2));

  const roomAbove = pinY - pinOffset - margin;
  const placement: "above" | "below" =
    roomAbove >= cardHeight || pinY > containerHeight * 0.58 ? "above" : "below";

  const rawTop =
    placement === "above"
      ? pinY - cardHeight - pinOffset
      : pinY + pinOffset;
  const maxTop = Math.max(margin, containerHeight - cardHeight - margin);
  const top = Math.min(maxTop, Math.max(margin, rawTop));

  const arrowOffsetX = Math.min(
    Math.max(20, pinX - left),
    Math.max(20, cardWidth - 20),
  );

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
    arrowOffsetX: Math.round(arrowOffsetX),
    visible,
  };
}

/** Decide whether a downward touch drag on the mobile store sheet should dismiss it. */
export function shouldDismissSwipeDown(
  deltaY: number,
  velocityPxPerMs = 0,
): boolean {
  if (!Number.isFinite(deltaY) || deltaY <= 0) return false;
  return deltaY >= 48 || (deltaY >= 24 && velocityPxPerMs >= 0.45);
}
