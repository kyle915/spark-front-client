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

/** "70 approved recaps" / "1 approved recap". */
export const approvedRecapsLabel = (recaps: number): string =>
  `${count(recaps)} approved ${recaps === 1 ? "recap" : "recaps"}`;
