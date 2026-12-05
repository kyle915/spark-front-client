export interface RawOosStore {
  storeKey: string;
  storeName: string;
  market: string;
  stateCode: string;
  latestDate: string;
  latestRecapUuid: string;
  latestStatus: string;
  notFoundVisits: number;
  oosGapVisits: number;
  latestFacings?: number | null;
  latestPrice?: string | null;
  stockoutSignal: string;
  skus: readonly string[];
}

export interface RawOosPhoto {
  fileId: string;
  photoUrl: string;
  bucketName: string;
  storeKey: string;
  storeName: string;
  eventDate: string;
  recapUuid: string;
  productOnShelf: string;
  outOfStockGap: string;
}

export type ShelfAlertSeverity = "out_of_stock" | "low_shelf";

export interface ShelfOosRadarItem {
  storeKey: string;
  storeName: string;
  locationLabel: string;
  latestDate: string;
  latestRecapUuid: string;
  severity: ShelfAlertSeverity;
  statusLabel: string;
  skus: string[];
  stockoutSignal: string;
  latestFacings: number | null;
  photoUrl: string | null;
  photoDate: string | null;
}

function normStoreMatchKey(storeKey: string, storeName: string): string {
  return (storeKey || storeName).trim().toLowerCase();
}

export function buildShelfOosRadarItems(
  stores: ReadonlyArray<RawOosStore>,
  photos: ReadonlyArray<RawOosPhoto>,
  filters?: { retailer?: string; market?: string },
): ShelfOosRadarItem[] {
  const retailerNeedle = (filters?.retailer ?? "").trim().toLowerCase();
  const marketNeedle = (filters?.market ?? "").trim().toLowerCase();

  const photosByKey = new Map<string, RawOosPhoto[]>();
  for (const p of photos) {
    if (!p.photoUrl) continue;
    const key = normStoreMatchKey(p.storeKey, p.storeName);
    if (!key) continue;
    const list = photosByKey.get(key) ?? [];
    list.push(p);
    photosByKey.set(key, list);
  }
  for (const list of photosByKey.values()) {
    list.sort((a, b) => {
      const aOos = a.productOnShelf === "no" || a.outOfStockGap === "yes" ? 1 : 0;
      const bOos = b.productOnShelf === "no" || b.outOfStockGap === "yes" ? 1 : 0;
      if (aOos !== bOos) return bOos - aOos;
      return b.eventDate.localeCompare(a.eventDate);
    });
  }

  const out: ShelfOosRadarItem[] = [];
  for (const s of stores) {
    if (retailerNeedle && !s.storeName.toLowerCase().includes(retailerNeedle)) {
      continue;
    }
    if (marketNeedle) {
      const locHay = `${s.market} ${s.stateCode}`.toLowerCase();
      if (!locHay.includes(marketNeedle)) continue;
    }

    const isOos = s.latestStatus === "not_found";
    const isLow =
      !isOos &&
      (s.oosGapVisits > 0 ||
        Boolean(s.stockoutSignal.trim()) ||
        (s.latestFacings != null && s.latestFacings <= 1));

    if (!isOos && !isLow) continue;

    const matchKey = normStoreMatchKey(s.storeKey, s.storeName);
    const matchedPhoto = photosByKey.get(matchKey)?.[0] ?? null;
    const locationParts = [s.market, s.stateCode].filter(Boolean);
    const locationLabel = Array.from(new Set(locationParts)).join(", ");

    out.push({
      storeKey: s.storeKey,
      storeName: s.storeName,
      locationLabel,
      latestDate: s.latestDate,
      latestRecapUuid: s.latestRecapUuid,
      severity: isOos ? "out_of_stock" : "low_shelf",
      statusLabel: isOos
        ? "Out of stock on shelf"
        : s.oosGapVisits > 0
          ? "Shelf gap / low stock"
          : s.latestFacings != null && s.latestFacings <= 1
            ? `Low facings (${s.latestFacings})`
            : "Stockout risk reported",
      skus: [...s.skus],
      stockoutSignal: s.stockoutSignal.trim(),
      latestFacings: s.latestFacings ?? null,
      photoUrl: matchedPhoto?.photoUrl ?? null,
      photoDate: matchedPhoto?.eventDate ?? null,
    });
  }

  out.sort((a, b) => {
    const aRank = a.severity === "out_of_stock" ? 0 : 1;
    const bRank = b.severity === "out_of_stock" ? 0 : 1;
    if (aRank !== bRank) return aRank - bRank;
    return b.latestDate.localeCompare(a.latestDate);
  });

  return out;
}

export function buildBuyerRestockNote(
  item: ShelfOosRadarItem,
  opts?: { brandName?: string | null; origin?: string },
): string {
  const brand = (opts?.brandName ?? "").trim();
  const place = item.locationLabel ? ` (${item.locationLabel})` : "";
  const header = brand
    ? `Restock Alert — ${brand} at ${item.storeName}${place}`
    : `Restock Alert — ${item.storeName}${place}`;
  const lines = [
    header,
    `Status: ${item.statusLabel}${item.latestDate ? ` · audited ${item.latestDate}` : ""}`,
  ];
  if (item.skus.length > 0) {
    lines.push(`SKUs: ${item.skus.join(", ")}`);
  }
  if (item.stockoutSignal) {
    lines.push(`Field note: ${item.stockoutSignal}`);
  }
  if (item.photoUrl) {
    lines.push(`Shelf photo: ${item.photoUrl}`);
  }
  if (item.latestRecapUuid) {
    const base =
      (opts?.origin ?? "").replace(/\/$/, "") ||
      "https://client.igniteproductions.co";
    lines.push(`Recap: ${base}/recap/view-custom/${item.latestRecapUuid}`);
  }
  return lines.join("\n");
}

export function buildBulkBuyerRestockDigest(
  items: ReadonlyArray<ShelfOosRadarItem>,
  opts?: { brandName?: string | null; origin?: string },
): string {
  if (items.length === 0) return "";
  const brand = (opts?.brandName ?? "").trim();
  const oosCount = items.filter((i) => i.severity === "out_of_stock").length;
  const lowCount = items.length - oosCount;
  const summaryParts = [
    oosCount > 0 ? `${oosCount} out-of-stock` : null,
    lowCount > 0 ? `${lowCount} low-shelf` : null,
  ].filter(Boolean);
  const title = `${brand ? `${brand} · ` : ""}Shelf Restock Digest (${summaryParts.join(", ")})`;
  return [
    title,
    ...items.map((item) => buildBuyerRestockNote(item, opts)),
  ].join("\n\n");
}
