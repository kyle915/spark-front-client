const SCALAR_VALUE_RE =
  /^(?:[$€£+-]?\s*\d[\d,.\s%/:aApPmM-]*|yes|no|n\/a|none|true|false|[a-z0-9]{1,8})$/i;

const PROSE_PROMPT_RE =
  /\b(feedback|notes?|comments?|highlights?|takeaways?|differently|demographics|describe|explain|anything\b|summary|observations?|quote|reaction|thoughts?)\b/i;

/**
 * Decides whether a recap custom field belongs in a side-by-side compact
 * key/value row (`label` left, `value` right) vs. a stacked block (`label`
 * above full-width wrapped prose `value`).
 *
 * Prevents 25–50 char sentences (e.g. "Store was really busy during the…",
 * "White 30-80 year olds mixed…", "Great job you were able to sell…") from
 * colliding with multi-word question prompts or clipping inside narrow cards.
 */
export function isCompactRecapMetricRow(
  rawValue: string | null | undefined,
  opts?: {
    label?: string | null;
    sectionName?: string | null;
    fieldKind?: string | null;
  },
): boolean {
  const kind = (opts?.fieldKind ?? "").trim().toLowerCase();
  if (kind === "textarea" || kind === "longtext" || kind === "paragraph") {
    return false;
  }

  const value = (rawValue ?? "").trim();
  if (value.includes("\n")) return false;

  const promptText = `${opts?.sectionName ?? ""} ${opts?.label ?? ""}`;
  if (!value) {
    return !PROSE_PROMPT_RE.test(promptText);
  }

  // Numbers, currency, percentages, times, and Yes/No always fit side-by-side.
  if (value.length <= 24 && SCALAR_VALUE_RE.test(value)) {
    return true;
  }

  // Qualitative feedback / demographics / notes prompts stack vertically when
  // answered with prose.
  if (PROSE_PROMPT_RE.test(promptText)) {
    return false;
  }

  const words = value.split(/\s+/).filter(Boolean);
  if (value.length > 22 || words.length > 3) {
    return false;
  }

  const cleanLabel = (opts?.label ?? "").trim();
  if (cleanLabel.length > 42 && words.length > 1) {
    return false;
  }

  return true;
}
