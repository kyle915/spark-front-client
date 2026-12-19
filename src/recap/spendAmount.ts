/**
 * Walk-up (and ops) dollar spend fields.
 *
 * Ambiguous 4+ digit whole numbers with no period (2489) are rejected so a
 * missing decimal is never silently saved as thousands. 1–3 digit whole dollars
 * (38 -> 38.00), comma decimals from non-US keyboards (38,50 -> 38.50), and
 * standard decimals (24.89, 24.8, 2489.00) are stored as a numeric string
 * (no "$"). Existing saved values are not rewritten here.
 */

export const SPEND_CENTS_MESSAGE =
  "Enter dollars and cents, like 24.89 (use 2489.00 if you really mean two thousand).";

const PHOTO_TYPE = /photo|image/;

function fieldName(name: string | null | undefined): string {
  return (name ?? "").trim();
}

function fieldType(typeName: string | null | undefined): string {
  return (typeName ?? "").trim().toLowerCase();
}

/**
 * True for typed dollar fields (Account Spend Amount, Spend Amount, a
 * number-type Product Spend, …). Photo buckets named Product Spend and
 * receipt upload fields are not dollar inputs.
 */
export function isSpendAmountField(field: {
  name?: string | null;
  type?: string | null;
}): boolean {
  const name = fieldName(field.name);
  const type = fieldType(field.type);
  if (!name || PHOTO_TYPE.test(type)) return false;
  if (name.includes("?")) return false;
  if (/\breceipts?\b/i.test(name) && !/\bamount\b/i.test(name)) return false;
  if (/\bused\b/i.test(name) && !/\bamount\b/i.test(name)) return false;

  if (/product\s*spend/i.test(name)) return true;

  return /account\s*spend|spend\s*amount|amount\s*spent|total\s*spend|corporate\s*card\s*spend/i.test(
    name,
  );
}

/**
 * Digits and at most one decimal point. Accepts comma decimals from non-US
 * phone keyboards (e.g. "38,50", "38,") while still stripping thousands commas
 * (e.g. "2,489", "2,489.00"), "$", and spaces.
 */
export function sanitizeSpendAmountInput(raw: string): string {
  const cleaned = String(raw ?? "").replace(/[^0-9.,]/g, "");
  const normalized =
    !cleaned.includes(".") && /^\d*,\d{0,2}$/.test(cleaned)
      ? cleaned.replace(",", ".")
      : cleaned;
  let out = "";
  let seenDot = false;
  for (const ch of normalized) {
    if (ch >= "0" && ch <= "9") {
      out += ch;
      continue;
    }
    if (ch === "." && !seenDot) {
      seenDot = true;
      out += ch;
    }
  }
  return out;
}

function parsedDollars(cleaned: string): number | null {
  if (!cleaned || cleaned === ".") return null;
  if (cleaned.includes(".")) {
    if (!/^\d*\.\d*$/.test(cleaned)) return null;
  } else if (!/^\d{1,3}$/.test(cleaned)) {
    return null;
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Null when blank, a 1-3 digit whole dollar amount (38), or a decimal dollar
 * amount (24.89, 38,50). Returns the cents message for ambiguous 4+ digit
 * whole numbers (2489) or invalid figures.
 */
export function spendAmountError(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed === "$") return null;
  const cleaned = sanitizeSpendAmountInput(trimmed);
  if (parsedDollars(cleaned) == null) return SPEND_CENTS_MESSAGE;
  return null;
}

/**
 * One-tap disambiguation options for an ambiguous 4+ digit whole number
 * (e.g. "2489" -> ["24.89", "2489.00"]). Returns null otherwise.
 */
export function spendAmountSuggestions(
  raw: string | null | undefined,
): { cents: string; whole: string } | null {
  const cleaned = sanitizeSpendAmountInput(String(raw ?? ""));
  if (!/^\d{4,}$/.test(cleaned)) return null;
  const cents = `${cleaned.slice(0, -2)}.${cleaned.slice(-2)}`;
  const whole = `${cleaned}.00`;
  return { cents, whole };
}

/**
 * Canonical dollar string ("24.80", "2489.00") or null when blank.
 * Null when the value is not a valid dollar amount — callers must not
 * use that to wipe a legacy whole-number already stored on a recap.
 */
export function spendAmountStored(
  raw: string | null | undefined,
): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed === "$") return null;
  if (spendAmountError(trimmed)) return null;
  const n = parsedDollars(sanitizeSpendAmountInput(trimmed));
  if (n == null) return null;
  return n.toFixed(2);
}

/**
 * Ops edits of an already-saved whole number (2489) must still save the
 * rest of the recap. A changed value, or any new walk-up submit, is checked.
 */
export function spendAmountSubmitError(
  raw: string | null | undefined,
  original?: string | null,
): string | null {
  if (original != null) {
    const next = sanitizeSpendAmountInput(String(raw ?? ""));
    const prev = sanitizeSpendAmountInput(String(original));
    if (next === prev) return null;
  }
  return spendAmountError(raw);
}
