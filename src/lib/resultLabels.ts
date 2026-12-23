/** The words beside conversion, purchase intent and event counts. */

export const CONVERSION_TIP =
  "Units sold ÷ people or samples counted for conversion on retail and on-premise recaps. Each recap uses the count it recorded. Field events are left out.";

export const PURCHASE_INTENT_TIP =
  "People who said they would buy ÷ people sampled on recaps that recorded an answer.";

export const BRAND_AWARENESS_TIP =
  "People who already knew the brand ÷ people sampled on recaps that recorded an answer.";

export const EVENTS_TIP =
  "Events dated in this window with at least one approved recap. An event with two recaps counts once.";

const count = (n: number): string => Math.round(n).toLocaleString("en-US");

/** "of 3,393 counted for conversion"; null when the base is not known. */
export function countedForConversion(base: number | null | undefined): string | null {
  return typeof base === "number" && base > 0
    ? `of ${count(base)} counted for conversion`
    : null;
}

/** "701 sold of 3,393 counted for conversion"; null when the base is not known. */
export function soldOfCounted(
  sold: number | null | undefined,
  base: number | null | undefined,
): string | null {
  const counted = countedForConversion(base);
  return counted && typeof sold === "number" ? `${count(sold)} sold ${counted}` : null;
}

/**
 * True when a product has a conversion rate but no units of its own. Its recaps
 * gave one sales total for several products: the server counts none of those
 * units for the product and takes the rate from those demos' totals. The
 * product's sold count is then not known, so "0 sold" would be wrong.
 */
export const soldNotByProduct = (sku: {
  readonly unitsSold?: number | null;
  readonly conversionPct?: number | null;
}): boolean => !sku.unitsSold && (sku.conversionPct ?? 0) > 0;

export const SOLD_NOT_BY_PRODUCT_TIP =
  "Recaps gave one sales total for several products, so this product has no sold count of its own. Its conversion takes a share of those totals, based on its samples.";

/** Follows the conversion rate of a product that is `soldNotByProduct`. */
export const FROM_SHARED_TOTALS = "from shared sales totals";

/**
 * How far rate × base can be from the units behind it, because the server
 * rounds the rate to 0.1 and the base to a whole count. One unit more or less
 * is past it, until the base is so large that a unit does not show in the rate.
 */
const roundingMargin = (pct: number, base: number): number =>
  pct / 200 + base * 0.0005 + 0.001;

/**
 * True when a product has units of its own, but its rate also counts a share of
 * sales totals given for several products. Its units then do not make its rate:
 * 5 of its own beside 35.0% of 100.
 */
export const soldPartlyByProduct = (sku: {
  readonly unitsSold?: number | null;
  readonly conversionPct?: number | null;
  readonly conversionSampledBase?: number | null;
}): boolean => {
  const units = sku.unitsSold ?? 0;
  const base = sku.conversionSampledBase ?? 0;
  const pct = sku.conversionPct ?? 0;
  return units > 0 && (pct / 100) * base - units > roundingMargin(pct, base);
};

/**
 * True when a product sold units that its rate leaves out: the demo recorded no
 * people or samples to divide them by. 40 units beside 20.0% of 150, or beside
 * no rate.
 */
export const soldBesideRate = (sku: {
  readonly unitsSold?: number | null;
  readonly conversionPct?: number | null;
  readonly conversionSampledBase?: number | null;
}): boolean => {
  const units = sku.unitsSold ?? 0;
  if (!(units > 0)) return false;
  const pct = sku.conversionPct;
  if (pct == null) return true;
  const base = sku.conversionSampledBase ?? 0;
  return base > 0 && units - (pct / 100) * base > roundingMargin(pct, base);
};

/**
 * One rate for several products: their units over the counts their own rates
 * divide by. Null unless every product's units make its rate, because the units
 * behind a rate are not sent on their own.
 */
export function combinedProductConversion(
  skus: ReadonlyArray<{
    readonly unitsSold?: number | null;
    readonly samplesCount: number;
    readonly conversionPct?: number | null;
    readonly conversionSampledBase?: number | null;
  }>,
): number | null {
  let units = 0;
  let base = 0;
  for (const sku of skus) {
    // Older saved buyer packs do not carry the count; check against the samples.
    const counted = {
      ...sku,
      conversionSampledBase: sku.conversionSampledBase ?? sku.samplesCount,
    };
    if (soldNotByProduct(counted) || soldPartlyByProduct(counted) || soldBesideRate(counted)) {
      return null;
    }
    units += Math.max(0, counted.unitsSold ?? 0);
    base += Math.max(0, counted.conversionSampledBase);
  }
  return base > 0 && units > 0 ? Math.round((units / base) * 1000) / 10 : null;
}

/** "70 approved recaps" / "1 approved recap". */
export const approvedRecapsLabel = (recaps: number): string =>
  `${count(recaps)} approved ${recaps === 1 ? "recap" : "recaps"}`;
