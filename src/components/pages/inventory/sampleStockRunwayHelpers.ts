/**
 * Pure helpers for proportional Weeks-of-Supply Runway Bars and
 * 1-click 3PL Restock Briefs on `/sample-stock`.
 */

export interface RunwayBarMeta {
  pct: number;
  tone: "urgent" | "watch" | "healthy" | "unknown";
  label: string;
  fillCss: string;
  textCss: string;
}

const FULL_RUNWAY_WEEKS = 8;

export function computeRunwayBarMeta(
  weeksOfSupply: number | null | undefined,
  isLowStock: boolean,
): RunwayBarMeta {
  if (weeksOfSupply == null || !Number.isFinite(weeksOfSupply)) {
    return {
      pct: isLowStock ? 12 : 0,
      tone: isLowStock ? "urgent" : "unknown",
      label: "—",
      fillCss: isLowStock
        ? "var(--spark-orange, #ef5a2a)"
        : "var(--spark-border)",
      textCss: isLowStock
        ? "var(--spark-flag-ink, #a8340f)"
        : "var(--spark-text-meta)",
    };
  }

  const clamped = Math.max(0, weeksOfSupply);
  const rawPct = Math.min(100, Math.round((clamped / FULL_RUNWAY_WEEKS) * 100));
  const pct = clamped > 0 ? Math.max(8, rawPct) : 0;
  const label = `${clamped.toFixed(1).replace(/\.0$/, "")}w`;

  if (isLowStock || clamped <= 2) {
    return {
      pct,
      tone: "urgent",
      label,
      fillCss: "var(--spark-orange, #ef5a2a)",
      textCss: "var(--spark-flag-ink, #a8340f)",
    };
  }

  if (clamped < 4) {
    return {
      pct,
      tone: "watch",
      label,
      fillCss: "#d97706",
      textCss: "#92400e",
    };
  }

  return {
    pct,
    tone: "healthy",
    label,
    fillCss: "var(--spark-ok-ink, #2b4c08)",
    textCss: "var(--spark-ok-ink, #2b4c08)",
  };
}

export interface SampleStockBriefItem {
  market: string;
  skuLabel?: string | null;
  productName?: string | null;
  quantityOnHand: number;
  unitType: string;
  lowStockThreshold: number;
  isLowStock: boolean;
  upcomingDemosInMarket: number;
  estimatedCasesNeeded?: number | null;
  estimatedWeeksOfSupply?: number | null;
  projectedRunoutDate?: string | null;
}

export function format3plRestockBrief(opts: {
  brandName?: string | null;
  items: ReadonlyArray<SampleStockBriefItem>;
}): string {
  const brand = (opts.brandName || "Brand").trim();
  const flagged = opts.items
    .filter(
      (item) =>
        item.isLowStock ||
        (item.estimatedWeeksOfSupply != null &&
          item.estimatedWeeksOfSupply < 4),
    )
    .sort((a, b) => {
      const wa = a.estimatedWeeksOfSupply ?? (a.isLowStock ? 0 : 999);
      const wb = b.estimatedWeeksOfSupply ?? (b.isLowStock ? 0 : 999);
      if (wa !== wb) return wa - wb;
      return a.market.localeCompare(b.market);
    });

  const dateIso = new Date().toISOString().slice(0, 10);
  if (flagged.length === 0) {
    return `${brand} — 3PL Sample Stock Restock Brief (${dateIso})\nAll tracked markets have 4+ weeks of supply on hand with zero low-stock alerts.`;
  }

  const totalRecommended = flagged.reduce((sum, item) => {
    const shortfall = Math.max(
      item.lowStockThreshold - item.quantityOnHand,
      (item.estimatedCasesNeeded ?? 0) - item.quantityOnHand,
      0,
    );
    return sum + shortfall;
  }, 0);

  const lines: string[] = [
    `${brand} — 3PL Sample Stock Restock Brief (${dateIso})`,
    `Priority markets (< 4w runway or low stock): ${flagged.length} · Est. replenishment needed: ${totalRecommended} cases`,
    "",
  ];

  for (const item of flagged) {
    const sku = (item.skuLabel || item.productName || "Sample stock").trim();
    const shortfall = Math.max(
      item.lowStockThreshold - item.quantityOnHand,
      (item.estimatedCasesNeeded ?? 0) - item.quantityOnHand,
      0,
    );
    const runway =
      item.estimatedWeeksOfSupply != null
        ? `${item.estimatedWeeksOfSupply.toFixed(1).replace(/\.0$/, "")}w supply`
        : "low stock";
    const runout = item.projectedRunoutDate
      ? `, est. runout ${item.projectedRunoutDate}`
      : "";
    const shipText =
      shortfall > 0
        ? `Ship +${shortfall} ${item.unitType}`
        : `Verify buffer (threshold ${item.lowStockThreshold})`;
    lines.push(
      `• ${item.market} — ${sku}: ${item.quantityOnHand} ${item.unitType} on hand (${runway}, ${item.upcomingDemosInMarket} demos booked next 60d${runout}) → ${shipText}`,
    );
  }

  return lines.join("\n").trim();
}

export type SampleStockSortKey =
  | "runway"
  | "on_hand"
  | "upcoming_demos"
  | "est_needed"
  | "market"
  | "sku";

export type SampleStockSortDir = "asc" | "desc";

export interface SortableSampleStockLike {
  readonly market: string;
  readonly skuLabel?: string | null;
  readonly productName?: string | null;
  readonly quantityOnHand: number;
  readonly upcomingDemosInMarket?: number | null;
  readonly estimatedCasesNeeded?: number | null;
  readonly estimatedWeeksOfSupply?: number | null;
  readonly isLowStock: boolean;
}

function compareNullableStockNum(
  a: number | null | undefined,
  b: number | null | undefined,
  dir: SampleStockSortDir,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === "asc" ? a - b : b - a;
}

export function sortSampleStockItems<T extends SortableSampleStockLike>(
  items: ReadonlyArray<T>,
  sortKey: SampleStockSortKey,
  sortDir: SampleStockSortDir,
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case "runway":
        cmp = compareNullableStockNum(
          a.estimatedWeeksOfSupply,
          b.estimatedWeeksOfSupply,
          sortDir,
        );
        break;
      case "on_hand":
        cmp =
          sortDir === "asc"
            ? a.quantityOnHand - b.quantityOnHand
            : b.quantityOnHand - a.quantityOnHand;
        break;
      case "upcoming_demos": {
        const ua = a.upcomingDemosInMarket ?? 0;
        const ub = b.upcomingDemosInMarket ?? 0;
        cmp = sortDir === "asc" ? ua - ub : ub - ua;
        break;
      }
      case "est_needed":
        cmp = compareNullableStockNum(
          a.estimatedCasesNeeded,
          b.estimatedCasesNeeded,
          sortDir,
        );
        break;
      case "market":
        cmp = a.market.localeCompare(b.market, undefined, {
          sensitivity: "base",
        });
        if (sortDir === "desc") cmp = -cmp;
        break;
      case "sku": {
        const sa = (a.skuLabel || a.productName || "").trim();
        const sb = (b.skuLabel || b.productName || "").trim();
        cmp = sa.localeCompare(sb, undefined, { sensitivity: "base" });
        if (sortDir === "desc") cmp = -cmp;
        break;
      }
    }
    if (cmp !== 0) return cmp;
    if (a.isLowStock !== b.isLowStock) return a.isLowStock ? -1 : 1;
    const marketTie = a.market.localeCompare(b.market, undefined, {
      sensitivity: "base",
    });
    if (marketTie !== 0) return marketTie;
    return (a.skuLabel || a.productName || "").localeCompare(
      b.skuLabel || b.productName || "",
      undefined,
      { sensitivity: "base" },
    );
  });
  return copy;
}

export interface SampleStockTotalsSummary {
  rowCount: number;
  marketCount: number;
  totalOnHand: number;
  totalUpcomingDemos: number;
  totalEstimatedNeeded: number | null;
  lowStockCount: number;
  urgentRunwayCount: number;
  medianWeeksOfSupply: number | null;
}

export function summarizeSampleStockTotals(
  items: ReadonlyArray<SortableSampleStockLike>,
): SampleStockTotalsSummary {
  const markets = new Set<string>();
  let totalOnHand = 0;
  let totalUpcomingDemos = 0;
  let estimatedNeededSum = 0;
  let hasEstimatedNeeded = false;
  let lowStockCount = 0;
  let urgentRunwayCount = 0;
  const runways: number[] = [];

  for (const item of items) {
    if (item.market) markets.add(item.market);
    totalOnHand += item.quantityOnHand || 0;
    totalUpcomingDemos += item.upcomingDemosInMarket || 0;
    if (item.estimatedCasesNeeded != null) {
      estimatedNeededSum += item.estimatedCasesNeeded;
      hasEstimatedNeeded = true;
    }
    if (item.isLowStock) lowStockCount += 1;
    if (item.estimatedWeeksOfSupply != null) {
      runways.push(item.estimatedWeeksOfSupply);
      if (item.estimatedWeeksOfSupply <= 2) urgentRunwayCount += 1;
    }
  }

  let medianWeeksOfSupply: number | null = null;
  if (runways.length > 0) {
    runways.sort((a, b) => a - b);
    const mid = Math.floor(runways.length / 2);
    medianWeeksOfSupply =
      runways.length % 2 === 1
        ? runways[mid]
        : Number(((runways[mid - 1] + runways[mid]) / 2).toFixed(1));
  }

  return {
    rowCount: items.length,
    marketCount: markets.size,
    totalOnHand,
    totalUpcomingDemos,
    totalEstimatedNeeded: hasEstimatedNeeded
      ? Number(estimatedNeededSum.toFixed(1))
      : null,
    lowStockCount,
    urgentRunwayCount,
    medianWeeksOfSupply,
  };
}
