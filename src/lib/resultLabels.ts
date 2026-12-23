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
 * True when a product has units of its own, but its rate also counts a share of
 * sales totals given for several products. Its units then do not make its rate:
 * 5 of its own beside 35.0% of 100. The margin covers the rounding of both.
 */
export const soldPartlyByProduct = (sku: {
  readonly unitsSold?: number | null;
  readonly conversionPct?: number | null;
  readonly conversionSampledBase?: number | null;
}): boolean => {
  const units = sku.unitsSold ?? 0;
  const base = sku.conversionSampledBase ?? 0;
  const behindRate = ((sku.conversionPct ?? 0) / 100) * base;
  return units > 0 && behindRate - units > 1 + base * 0.0005;
};

/** "70 approved recaps" / "1 approved recap". */
export const approvedRecapsLabel = (recaps: number): string =>
  `${count(recaps)} approved ${recaps === 1 ? "recap" : "recaps"}`;
