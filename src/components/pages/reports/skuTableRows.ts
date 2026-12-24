import { soldNotByProduct } from "@/lib/resultLabels";

export interface SkuTableRow {
  readonly productId: string;
  readonly productName: string;
  readonly samplesCount: number;
  readonly unitsSold: number;
  readonly conversionPct?: number | null;
  readonly firstTimePct?: number | null;
  readonly quadrant: string;
}

export type SkuSortKey = "name" | "samples" | "sold" | "conversion" | "new";

export interface SkuSort {
  key: SkuSortKey;
  direction: "asc" | "desc";
}

/** A product's own units, or null when its recaps only gave a shared total. */
export const ownUnits = (row: SkuTableRow): number | null =>
  soldNotByProduct(row) ? null : row.unitsSold;

export const skuValue = (row: SkuTableRow, key: SkuSortKey): number | string | null => {
  switch (key) {
    case "name":
      return row.productName;
    case "samples":
      return row.samplesCount;
    case "sold":
      return ownUnits(row);
    case "conversion":
      return row.conversionPct ?? null;
    case "new":
      return row.firstTimePct ?? null;
  }
};

/**
 * Ranked by units sold, as long as every product has a count of its own. A
 * product sold under a shared total would else sit last for no fault of its
 * own, so then the ranking is by samples, which every product has.
 */
export const defaultSkuSort = (rows: ReadonlyArray<SkuTableRow>): SkuSort => ({
  key: rows.some((r) => r.unitsSold > 0) && !rows.some(soldNotByProduct) ? "sold" : "samples",
  direction: "desc",
});

/** Sorted by one column. A row with no figure there comes last either way. */
export function sortSkuRows<T extends SkuTableRow>(rows: ReadonlyArray<T>, sort: SkuSort): T[] {
  const way = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = skuValue(a, sort.key);
    const y = skuValue(b, sort.key);
    if (x == null || y == null) return x === y ? 0 : x == null ? 1 : -1;
    if (typeof x === "string" || typeof y === "string") {
      return way * String(x).localeCompare(String(y), "en-US", { numeric: true });
    }
    return way * (x - y) || b.samplesCount - a.samplesCount;
  });
}

/** What a press on a column's title does: that column, highest first, then turned round. */
export const nextSkuSort = (now: SkuSort, key: SkuSortKey): SkuSort =>
  now.key === key
    ? { key, direction: now.direction === "asc" ? "desc" : "asc" }
    : { key, direction: key === "name" ? "asc" : "desc" };

/** The two columns that add up. Rates and shares do not, so they have no total. */
export const skuTableTotals = (
  rows: ReadonlyArray<SkuTableRow>,
): { samples: number; sold: number } => ({
  samples: rows.reduce((sum, r) => sum + r.samplesCount, 0),
  sold: rows.reduce((sum, r) => sum + (ownUnits(r) ?? 0), 0),
});

const num = (n: number) => Math.round(n).toLocaleString("en-US");

/**
 * What the total row does not say by itself: units it cannot hold, and why it
 * is not the figure printed above the table.
 */
export function skuTotalNote(
  rows: ReadonlyArray<SkuTableRow>,
  totals: { samples: number; sold: number },
  above?: { samples: number; sold: number },
): string | null {
  const unknown = rows.filter((r) => ownUnits(r) == null).length;
  const parts = unknown
    ? [
        `Units sold for ${num(unknown)} ${unknown === 1 ? "product" : "products"} are not in this total, because their recaps gave one sales figure for several products.`,
      ]
    : [];
  const differ = [
    above && above.samples > 0 && above.samples !== totals.samples ? `${num(above.samples)} samples` : null,
    above && above.sold > 0 && above.sold !== totals.sold ? `${num(above.sold)} units` : null,
  ].filter(Boolean);
  if (differ.length > 0) {
    parts.push(
      `The total adds up what recaps recorded for each product listed here. The ${differ.join(" and ")} above are counted separately, so the two can differ.`,
    );
  }
  return parts.join(" ") || null;
}
