import type { Store } from "./accountStores";
import type { StoreSignalRow } from "./storeSignals";
import { extractRetailerBannerName } from "@/store/buyerPackStore";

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

export interface MapViewportBoundsLike {
  north: number;
  south: number;
  east: number;
  west: number;
}

/**
 * Value equality for map viewport bounds so redundant camera/DOM callbacks
 * with unchanged coordinates never trigger unnecessary React state updates.
 */
export function areMapViewportBoundsEqual(
  a: MapViewportBoundsLike | null | undefined,
  b: MapViewportBoundsLike | null | undefined,
  epsilon = 1e-5,
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    Math.abs(a.north - b.north) <= epsilon &&
    Math.abs(a.south - b.south) <= epsilon &&
    Math.abs(a.east - b.east) <= epsilon &&
    Math.abs(a.west - b.west) <= epsilon
  );
}

/** Decide whether a downward touch drag on the mobile store sheet should dismiss it. */
export function shouldDismissSwipeDown(
  deltaY: number,
  velocityPxPerMs = 0,
): boolean {
  if (!Number.isFinite(deltaY) || deltaY <= 0) return false;
  return deltaY >= 48 || (deltaY >= 24 && velocityPxPerMs >= 0.45);
}

export type AccountMapListSortKey =
  | "default"
  | "most_overdue"
  | "attention"
  | "recent_demo"
  | "name_asc";

const DAY_MS = 86_400_000;

/** Whole calendar days elapsed since an ISO date string, or null when missing/invalid. */
export function daysSinceIsoDate(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed.length === 10 ? `${trimmed}T12:00:00Z` : trimmed);
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / DAY_MS));
}

/** Find active field signals for one store and render a concise single-line summary. */
export function summarizeStoreSignalText(
  store: { key: string; name: string; state?: string | null },
  signals: ReadonlyArray<StoreSignalRow>,
): string {
  const normName = store.name.trim().toLowerCase();
  const normState = (store.state ?? "").trim().toUpperCase();
  const matched = signals.filter((sig) => {
    if (sig.storeKey && sig.storeKey === store.key) return true;
    const sigName = sig.storeName.trim().toLowerCase();
    const sigState = sig.stateCode.trim().toUpperCase();
    return Boolean(
      sigName &&
        sigName === normName &&
        (!sigState || !normState || sigState === normState),
    );
  });
  if (matched.length === 0) return "";
  const parts: string[] = [];
  for (const sig of matched.slice(0, 2)) {
    if (sig.stockoutRisk.trim()) parts.push(`OOS: ${sig.stockoutRisk.trim()}`);
    if (sig.reorderOpportunity.trim()) {
      parts.push(`Reorder: ${sig.reorderOpportunity.trim()}`);
    }
    if (sig.competitorPromo.trim()) {
      const comp = sig.competitorBrand.trim()
        ? `${sig.competitorBrand.trim()}: ${sig.competitorPromo.trim()}`
        : sig.competitorPromo.trim();
      parts.push(`Promo: ${comp}`);
    }
  }
  return Array.from(new Set(parts)).join(" · ");
}

/** Sort the Account Map right-hand store rail cleanly without mutating the source list. */
export function sortAccountMapListStores<T extends Store>(
  stores: readonly T[],
  sortKey: AccountMapListSortKey,
  opts: {
    signalKeys: ReadonlySet<string>;
    overdueKeys: ReadonlySet<string>;
    nowMs?: number;
  },
): T[] {
  if (sortKey === "default") return [...stores];
  const nowMs = opts.nowMs ?? Date.now();
  return [...stores].sort((a, b) => {
    if (sortKey === "name_asc") {
      return a.name.localeCompare(b.name);
    }
    if (sortKey === "recent_demo") {
      const ad = a.lastVisitDate || "";
      const bd = b.lastVisitDate || "";
      if (!ad && !bd) return a.name.localeCompare(b.name);
      if (!ad) return 1;
      if (!bd) return -1;
      const cmp = bd.localeCompare(ad);
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    }
    if (sortKey === "most_overdue") {
      const aDays = daysSinceIsoDate(a.lastVisitDate, nowMs);
      const bDays = daysSinceIsoDate(b.lastVisitDate, nowMs);
      // Visited doors overdue >45d rise to the top, followed by never-visited dark doors,
      // then recently visited doors.
      const rank = (s: Store, d: number | null) => {
        if (d != null && d >= 45) return 0;
        if (s.coverage === "never_visited") return 1;
        if (d != null) return 2;
        return 3;
      };
      const rDiff = rank(a, aDays) - rank(b, bDays);
      if (rDiff !== 0) return rDiff;
      if (aDays != null && bDays != null && aDays !== bDays) {
        return bDays - aDays;
      }
      return a.name.localeCompare(b.name);
    }
    // "attention": active OOS/reorder signals first, then overdue >45d, then dark doors.
    const aSig = opts.signalKeys.has(a.key) ? 1 : 0;
    const bSig = opts.signalKeys.has(b.key) ? 1 : 0;
    if (aSig !== bSig) return bSig - aSig;
    const aOver = opts.overdueKeys.has(a.key) ? 1 : 0;
    const bOver = opts.overdueKeys.has(b.key) ? 1 : 0;
    if (aOver !== bOver) return bOver - aOver;
    const aDark = a.coverage === "never_visited" ? 1 : 0;
    const bDark = b.coverage === "never_visited" ? 1 : 0;
    if (aDark !== bDark) return bDark - aDark;
    const aDays = daysSinceIsoDate(a.lastVisitDate, nowMs) ?? -1;
    const bDays = daysSinceIsoDate(b.lastVisitDate, nowMs) ?? -1;
    if (aDays !== bDays) return bDays - aDays;
    return a.name.localeCompare(b.name);
  });
}

export function formatAccountMapCoverageBrief(opts: {
  brandName: string;
  filterLabel?: string;
  stores: readonly Store[];
  overdueKeys: ReadonlySet<string>;
  signalKeys: ReadonlySet<string>;
  signals: ReadonlyArray<StoreSignalRow>;
  nowMs?: number;
}): string {
  const { brandName, filterLabel, stores, overdueKeys, signalKeys, signals } = opts;
  const nowMs = opts.nowMs ?? Date.now();
  let sampled = 0;
  let repeat = 0;
  let planned = 0;
  let neverVisited = 0;
  let overdue45 = 0;
  let activeSignals = 0;

  for (const s of stores) {
    if (s.coverage === "sampled") sampled += 1;
    else if (s.coverage === "repeat") repeat += 1;
    else if (s.coverage === "never_visited") neverVisited += 1;
    if (s.planned) planned += 1;
    const days = daysSinceIsoDate(s.lastVisitDate, nowMs);
    if ((days != null && days >= 45) || overdueKeys.has(s.key)) overdue45 += 1;
    if (signalKeys.has(s.key)) activeSignals += 1;
  }

  const visited = sampled + repeat;
  const visitedPct = stores.length > 0 ? Math.round((visited / stores.length) * 100) : 0;
  const scopeTitle = filterLabel ? `${brandName} — Territory Coverage Brief (${filterLabel})` : `${brandName} — Territory Coverage Brief`;

  const lines: string[] = [
    scopeTitle,
    `• Footprint: ${stores.length.toLocaleString("en-US")} doors · ${visited.toLocaleString("en-US")} activated (${visitedPct}%: ${sampled} sampled, ${repeat} repeat) · ${planned} visit planned`,
    `• Whitespace & urgency: ${neverVisited.toLocaleString("en-US")} unvisited dark doors · ${overdue45.toLocaleString("en-US")} overdue (>45d since last demo)${
      activeSignals > 0 ? ` · ${activeSignals} active shelf/reorder signal${activeSignals === 1 ? "" : "s"}` : ""
    }`,
  ];

  const priority = sortAccountMapListStores(stores, "attention", {
    signalKeys,
    overdueKeys,
    nowMs,
  }).slice(0, 5);

  if (priority.length > 0) {
    lines.push("", "Top priority doors to book next:");
    for (const s of priority) {
      const days = daysSinceIsoDate(s.lastVisitDate, nowMs);
      const banner = extractRetailerBannerName(s.name);
      const sigText = summarizeStoreSignalText(s, signals);
      const statusNote = sigText
        ? sigText
        : days != null
          ? `${days}d since last demo`
          : s.planned
            ? "Visit planned"
            : "Never visited";
      lines.push(
        `- ${s.name}${s.market ? ` (${s.market})` : ""}${
          banner && !s.name.toLowerCase().startsWith(banner.toLowerCase())
            ? ` [${banner}]`
            : ""
        }: ${statusNote}`,
      );
    }
  }

  return lines.join("\n");
}
