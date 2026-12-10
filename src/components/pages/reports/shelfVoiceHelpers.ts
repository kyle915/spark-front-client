/**
 * Pure filtering, sorting, MSRP price-drift, benchmark, and merchandising brief
 * helpers for the Shelf Compliance, Pricing & Competitor Voice Hub (`/shelf-voice`).
 */
import { extractRetailerBannerName } from "@/store/buyerPackStore";

export type ShelfStoreSortKey =
  | "attention"
  | "store"
  | "last_audited"
  | "osa"
  | "facings"
  | "price"
  | "msrp_drift"
  | "missing_tags"
  | "oos_visits";

export type ShelfSortDir = "asc" | "desc";

export type ShelfStoreFilter =
  | "all"
  | "attention"
  | "oos"
  | "missing_tag"
  | "price_drift"
  | "low_facings";

export type ShelfPhotoFilter = "all" | "oos" | "missing_tag" | "on_shelf";

export interface ShelfStoreLike {
  readonly storeKey: string;
  readonly storeName: string;
  readonly market: string;
  readonly stateCode: string;
  readonly visitCount: number;
  readonly latestDate: string;
  readonly latestRecapUuid: string;
  readonly latestStatus: string;
  readonly onShelfVisits: number;
  readonly notFoundVisits: number;
  readonly osaRatePct?: number | null;
  readonly missingTagVisits: number;
  readonly oosGapVisits: number;
  readonly latestFacings?: number | null;
  readonly avgFacings?: number | null;
  readonly latestPrice?: string | null;
  readonly priceDriftPct?: number | null;
  readonly stockoutSignal: string;
  readonly competitorPromo: string;
  readonly hasBeforeAfter: boolean;
  readonly shelfLevel?: string;
  readonly adjacentCompetitors?: readonly string[];
}

export interface ShelfPhotoLike {
  readonly fileId: string;
  readonly photoUrl: string;
  readonly bucketName: string;
  readonly storeKey: string;
  readonly storeName: string;
  readonly market: string;
  readonly stateCode: string;
  readonly eventDate: string;
  readonly recapUuid: string;
  readonly productOnShelf: string;
  readonly facings?: number | null;
  readonly priceTagVisible: string;
  readonly price?: string | null;
  readonly outOfStockGap: string;
  readonly shelfLevel?: string;
  readonly adjacentCompetitors?: readonly string[];
}

export function shelfLevelLabel(level: string | null | undefined): string {
  switch ((level ?? "").toLowerCase()) {
    case "eye_level":
      return "Eye level";
    case "endcap":
      return "Endcap";
    case "cooler":
      return "Cooler";
    case "top":
      return "Top shelf";
    case "mid":
      return "Mid shelf";
    case "bottom":
      return "Bottom shelf";
    default:
      return "";
  }
}

export const MSRP_DRIFT_THRESHOLD_PCT = 5;
export const LOW_FACINGS_THRESHOLD = 2;

export function parseMsrpTarget(
  rawInput: string,
  medianPrice: string | null | undefined,
): number | null {
  const cleaned = rawInput.replace(/[$,\s]/g, "").trim();
  if (cleaned) {
    const num = Number.parseFloat(cleaned);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  if (medianPrice) {
    const med = Number.parseFloat(medianPrice);
    return Number.isFinite(med) && med > 0 ? med : null;
  }
  return null;
}

export function computePriceDrift(
  observedPriceStr: string | null | undefined,
  targetMsrp: number | null,
): { deltaDollars: number; deltaPct: number; isDrift: boolean } | null {
  if (!observedPriceStr || targetMsrp == null || targetMsrp <= 0) return null;
  const obs = Number.parseFloat(observedPriceStr);
  if (!Number.isFinite(obs)) return null;
  const deltaDollars = Math.round((obs - targetMsrp) * 100) / 100;
  const deltaPct = Math.round(((obs - targetMsrp) / targetMsrp) * 1000) / 10;
  return {
    deltaDollars,
    deltaPct,
    isDrift: Math.abs(deltaPct) >= MSRP_DRIFT_THRESHOLD_PCT,
  };
}

export function storeHasShelfAttention(
  row: ShelfStoreLike,
  targetMsrp: number | null,
): boolean {
  if (row.notFoundVisits > 0 || row.oosGapVisits > 0 || row.missingTagVisits > 0) {
    return true;
  }
  if (row.stockoutSignal) return true;
  const drift = computePriceDrift(row.latestPrice, targetMsrp);
  if (drift?.isDrift) return true;
  if (row.latestFacings != null && row.latestFacings <= LOW_FACINGS_THRESHOLD) {
    return true;
  }
  return false;
}

export function filterShelfStores<T extends ShelfStoreLike>(
  rows: readonly T[],
  filter: ShelfStoreFilter,
  query: string,
  targetMsrp: number | null,
): T[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (q) {
      const hay = `${row.storeName} ${row.market} ${row.stateCode} ${row.stockoutSignal} ${row.competitorPromo}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filter === "all") return true;
    if (filter === "attention") return storeHasShelfAttention(row, targetMsrp);
    if (filter === "oos") {
      return row.notFoundVisits > 0 || row.oosGapVisits > 0 || Boolean(row.stockoutSignal);
    }
    if (filter === "missing_tag") return row.missingTagVisits > 0;
    if (filter === "price_drift") {
      return Boolean(computePriceDrift(row.latestPrice, targetMsrp)?.isDrift);
    }
    if (filter === "low_facings") {
      return row.latestFacings != null && row.latestFacings <= LOW_FACINGS_THRESHOLD;
    }
    return true;
  });
}

export function filterShelfPhotos<T extends ShelfPhotoLike>(
  photos: readonly T[],
  filter: ShelfPhotoFilter,
): T[] {
  if (filter === "all") return [...photos];
  if (filter === "oos") {
    return photos.filter(
      (p) => p.productOnShelf === "no" || p.outOfStockGap === "yes",
    );
  }
  if (filter === "missing_tag") {
    return photos.filter((p) => p.priceTagVisible === "no");
  }
  return photos.filter((p) => p.productOnShelf === "yes");
}

export interface MarketOsaRow {
  market: string;
  stores: number;
  auditedVisits: number;
  onShelfVisits: number;
  osaRatePct: number;
  missingTags: number;
}

export function aggregateOsaByMarket(
  stores: readonly ShelfStoreLike[],
): MarketOsaRow[] {
  const map = new Map<
    string,
    { stores: number; visits: number; onShelf: number; missingTags: number }
  >();
  for (const s of stores) {
    const label = s.market || s.stateCode || "Unmapped";
    const cur = map.get(label) ?? {
      stores: 0,
      visits: 0,
      onShelf: 0,
      missingTags: 0,
    };
    cur.stores += 1;
    cur.visits += s.visitCount;
    cur.onShelf += s.onShelfVisits;
    cur.missingTags += s.missingTagVisits;
    map.set(label, cur);
  }
  return Array.from(map.entries())
    .map(([market, v]) => ({
      market,
      stores: v.stores,
      auditedVisits: v.visits,
      onShelfVisits: v.onShelf,
      osaRatePct: v.visits > 0 ? Math.round((v.onShelf / v.visits) * 1000) / 10 : 0,
      missingTags: v.missingTags,
    }))
    .sort((a, b) => a.osaRatePct - b.osaRatePct || b.auditedVisits - a.auditedVisits);
}

export function trendBadgeMeta(trend: string): {
  label: string;
  bg: string;
  color: string;
  border: string;
} {
  if (trend === "rising") {
    return {
      label: "↑ Rising",
      bg: "rgba(239, 90, 42, 0.12)",
      color: "var(--spark-flag-ink, #a8340f)",
      border: "rgba(239, 90, 42, 0.35)",
    };
  }
  if (trend === "new") {
    return {
      label: "New",
      bg: "rgba(239, 90, 42, 0.10)",
      color: "var(--spark-flag-ink, #a8340f)",
      border: "rgba(239, 90, 42, 0.28)",
    };
  }
  if (trend === "cooling") {
    return {
      label: "↓ Cooling",
      bg: "var(--spark-ok-bg)",
      color: "var(--spark-ok-ink)",
      border: "var(--spark-ok-border)",
    };
  }
  return {
    label: "Steady",
    bg: "var(--spark-surface-2)",
    color: "var(--spark-text-meta)",
    border: "var(--spark-border)",
  };
}

function parseNumericPrice(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = Number.parseFloat(String(raw).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  dir: ShelfSortDir,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === "asc" ? a - b : b - a;
}

export function sortShelfStores<T extends ShelfStoreLike>(
  rows: readonly T[],
  sortKey: ShelfStoreSortKey,
  sortDir: ShelfSortDir,
  targetMsrp: number | null,
): T[] {
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case "store":
        cmp = a.storeName.localeCompare(b.storeName);
        if (sortDir === "desc") cmp = -cmp;
        break;
      case "last_audited": {
        const ad = a.latestDate || "";
        const bd = b.latestDate || "";
        if (!ad && !bd) cmp = 0;
        else if (!ad) cmp = 1;
        else if (!bd) cmp = -1;
        else cmp = sortDir === "asc" ? ad.localeCompare(bd) : bd.localeCompare(ad);
        break;
      }
      case "osa":
        cmp = compareNullableNumbers(
          a.osaRatePct ?? null,
          b.osaRatePct ?? null,
          sortDir,
        );
        break;
      case "facings":
        cmp = compareNullableNumbers(
          a.latestFacings ?? a.avgFacings ?? null,
          b.latestFacings ?? b.avgFacings ?? null,
          sortDir,
        );
        break;
      case "price":
        cmp = compareNullableNumbers(
          parseNumericPrice(a.latestPrice),
          parseNumericPrice(b.latestPrice),
          sortDir,
        );
        break;
      case "msrp_drift": {
        const aDrift =
          computePriceDrift(a.latestPrice, targetMsrp)?.deltaPct ??
          a.priceDriftPct ??
          null;
        const bDrift =
          computePriceDrift(b.latestPrice, targetMsrp)?.deltaPct ??
          b.priceDriftPct ??
          null;
        cmp = compareNullableNumbers(
          aDrift != null ? Math.abs(aDrift) : null,
          bDrift != null ? Math.abs(bDrift) : null,
          sortDir,
        );
        break;
      }
      case "missing_tags":
        cmp = compareNullableNumbers(a.missingTagVisits, b.missingTagVisits, sortDir);
        break;
      case "oos_visits": {
        const aOos = (a.oosGapVisits || 0) + (a.notFoundVisits || 0);
        const bOos = (b.oosGapVisits || 0) + (b.notFoundVisits || 0);
        cmp = compareNullableNumbers(aOos, bOos, sortDir);
        break;
      }
      case "attention":
      default: {
        const aAttn = storeHasShelfAttention(a, targetMsrp) ? 1 : 0;
        const bAttn = storeHasShelfAttention(b, targetMsrp) ? 1 : 0;
        cmp = sortDir === "asc" ? aAttn - bAttn : bAttn - aAttn;
        if (cmp === 0) {
          cmp = (b.latestDate || "").localeCompare(a.latestDate || "");
        }
        break;
      }
    }
    return cmp !== 0 ? cmp : a.storeName.localeCompare(b.storeName);
  });
}

export interface ShelfProgramBenchmark {
  totalStores: number;
  totalVisits: number;
  weightedOsaPct: number | null;
  avgFacings: number | null;
  medianPrice: string | null;
  avgAbsDriftPct: number | null;
  totalMissingTags: number;
  totalOosGaps: number;
  flaggedDoors: number;
}

export function computeShelfProgramBenchmark(
  rows: readonly ShelfStoreLike[],
  targetMsrp: number | null,
): ShelfProgramBenchmark {
  let totalVisits = 0;
  let totalOnShelf = 0;
  let totalMissingTags = 0;
  let totalOosGaps = 0;
  let flaggedDoors = 0;
  const facingsVals: number[] = [];
  const prices: number[] = [];
  const absDrifts: number[] = [];

  for (const row of rows) {
    totalVisits += row.visitCount;
    totalOnShelf += row.onShelfVisits;
    totalMissingTags += row.missingTagVisits;
    totalOosGaps += (row.oosGapVisits || 0) + (row.notFoundVisits || 0);
    if (storeHasShelfAttention(row, targetMsrp)) flaggedDoors += 1;

    const f = row.latestFacings ?? row.avgFacings;
    if (f != null && Number.isFinite(f)) facingsVals.push(f);

    const p = parseNumericPrice(row.latestPrice);
    if (p != null) prices.push(p);

    const drift =
      computePriceDrift(row.latestPrice, targetMsrp)?.deltaPct ??
      row.priceDriftPct ??
      null;
    if (drift != null && Number.isFinite(drift)) absDrifts.push(Math.abs(drift));
  }

  prices.sort((a, b) => a - b);
  let medianPrice: string | null = null;
  if (prices.length > 0) {
    const mid = Math.floor(prices.length / 2);
    const med =
      prices.length % 2 === 1
        ? prices[mid]
        : (prices[mid - 1] + prices[mid]) / 2;
    medianPrice = med.toFixed(2);
  }

  return {
    totalStores: rows.length,
    totalVisits,
    weightedOsaPct:
      totalVisits > 0
        ? Math.round((totalOnShelf / totalVisits) * 1000) / 10
        : null,
    avgFacings:
      facingsVals.length > 0
        ? Math.round(
            (facingsVals.reduce((s, n) => s + n, 0) / facingsVals.length) * 10,
          ) / 10
        : null,
    medianPrice,
    avgAbsDriftPct:
      absDrifts.length > 0
        ? Math.round(
            (absDrifts.reduce((s, n) => s + n, 0) / absDrifts.length) * 10,
          ) / 10
        : null,
    totalMissingTags,
    totalOosGaps,
    flaggedDoors,
  };
}

/**
 * Derive a single dominant retailer banner from the filtered shelf store rows
 * (returns `""` when stores are split across multiple unrelated banners).
 */
export function derivePrimaryShelfRetailer(
  rows: readonly ShelfStoreLike[],
): string {
  if (rows.length === 0) return "";
  const counts = new Map<string, { label: string; count: number }>();
  for (const row of rows) {
    const banner = extractRetailerBannerName(row.storeName);
    if (!banner) continue;
    const key = banner.toLowerCase();
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { label: banner, count: 1 });
  }
  const ranked = [...counts.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
  if (ranked.length === 0) return "";
  if (ranked.length === 1 || ranked[0].count / rows.length >= 0.5) {
    return ranked[0].label;
  }
  return "";
}

export interface ShelfMerchandisingBriefInput {
  brandName: string;
  startDate: string;
  endDate: string;
  targetMsrp: number | null;
  stores: readonly ShelfStoreLike[];
  beforeAfterCount?: number;
}

export function formatShelfMerchandisingBrief(
  input: ShelfMerchandisingBriefInput,
): string {
  const { brandName, startDate, endDate, targetMsrp, stores, beforeAfterCount = 0 } =
    input;
  const bench = computeShelfProgramBenchmark(stores, targetMsrp);
  const windowLabel =
    startDate && endDate ? `${startDate} to ${endDate}` : "All time";

  const lines: string[] = [
    `${brandName} — Shelf Compliance & Pricing Brief (${windowLabel})`,
    `• Audited footprint: ${bench.totalStores} doors (${bench.totalVisits} shelf audits)${
      bench.weightedOsaPct != null ? ` · ${bench.weightedOsaPct}% weighted OSA` : ""
    }${bench.avgFacings != null ? ` · ${bench.avgFacings} avg facings` : ""}`,
  ];

  const priceParts: string[] = [];
  if (bench.medianPrice) priceParts.push(`Median shelf price $${bench.medianPrice}`);
  if (targetMsrp != null) priceParts.push(`target MSRP $${targetMsrp.toFixed(2)}`);
  if (bench.avgAbsDriftPct != null) {
    priceParts.push(`avg ±${bench.avgAbsDriftPct}% drift`);
  }
  if (priceParts.length > 0) {
    lines.push(`• Pricing: ${priceParts.join(" · ")}`);
  }

  lines.push(
    `• Merchandising actions: ${bench.flaggedDoors} flagged door${
      bench.flaggedDoors === 1 ? "" : "s"
    } (${bench.totalOosGaps} OOS/not-found visits, ${bench.totalMissingTags} missing price tags)${
      beforeAfterCount > 0
        ? ` · ${beforeAfterCount} Before/After restock proof pair${
            beforeAfterCount === 1 ? "" : "s"
          }`
        : ""
    }`,
  );

  const priority = sortShelfStores(stores, "attention", "desc", targetMsrp)
    .filter((s) => storeHasShelfAttention(s, targetMsrp))
    .slice(0, 5);
  if (priority.length > 0) {
    lines.push("", "Priority doors:");
    for (const s of priority) {
      const drift = computePriceDrift(s.latestPrice, targetMsrp);
      const tags: string[] = [];
      if (s.notFoundVisits > 0 || s.oosGapVisits > 0) tags.push("OOS gap");
      if (s.missingTagVisits > 0) tags.push(`${s.missingTagVisits} missing tag`);
      if (drift?.isDrift && s.latestPrice) {
        tags.push(
          `$${s.latestPrice} (${drift.deltaPct > 0 ? "+" : ""}${drift.deltaPct}%)`,
        );
      }
      if (s.latestFacings != null && s.latestFacings <= LOW_FACINGS_THRESHOLD) {
        tags.push(`${s.latestFacings} facings`);
      }
      lines.push(
        `- ${s.storeName}${s.market ? ` (${s.market})` : ""}: ${
          tags.join(" · ") || s.stockoutSignal || "Needs review"
        }`,
      );
    }
  }

  return lines.join("\n");
}
