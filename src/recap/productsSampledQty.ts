/**
 * Bridge "Products Sampled" multiselect pills → CustomRecapProductSample rows.
 *
 * BA forms store selections as option strings like
 * `Sparkling Water — Mt. Death`. Spark's Product Samples grid is keyed by
 * Product catalog ids + quantity. These helpers match an option to a Product
 * (by `Category — Name` or SKU name) so the submit path can send
 * `productSamples: [{ productId, quantity }]`.
 *
 * Pill labels prefer the live Product catalog (`catalogSampleOptions`) so a
 * SKU added in /products appears without re-seeding CustomField.options.
 */

export type SampleProductRef = {
  id: string;
  name: string;
  /** ProductType name when known (e.g. "Sparkling Water"). */
  category?: string | null;
};

/**
 * Per-SKU count copy a template opts into via `layout.sampleQtyLabel` /
 * `layout.sampleQtyTotalLabel` (Torch Event Activation: "Cans sampled").
 * Empty strings when the template has none — callers keep their generic copy.
 */
export function sampleQtyLabels(layout: unknown): { perSku: string; total: string } {
  let obj: unknown = layout;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch {
      obj = null;
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { perSku: "", total: "" };
  }
  const rec = obj as Record<string, unknown>;
  const perSku = typeof rec.sampleQtyLabel === "string" ? rec.sampleQtyLabel.trim() : "";
  let total =
    typeof rec.sampleQtyTotalLabel === "string" ? rec.sampleQtyTotalLabel.trim() : "";
  if (perSku && !total) total = `Total ${perSku.charAt(0).toLowerCase()}${perSku.slice(1)}`;
  return { perSku, total };
}

/**
 * Extracts `layout.productsSampledProductTypes` from a template layout JSON
 * (object or serialized string), e.g. `["The Finnish Long Drink"]` on Mark
 * Anthony Brands' Retail Sampling template. Returns `null` when unset.
 */
export function extractProductsSampledTypes(layout: unknown): string[] | null {
  let obj: unknown = layout;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch {
      obj = null;
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return null;
  }
  const raw = (obj as Record<string, unknown>).productsSampledProductTypes;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const cleaned = raw
    .map((entry) => (typeof entry === "string" ? entry.trim() : String(entry ?? "").trim()))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Scopes a tenant product list to `allowedTypes` (matching `category`
 * case-insensitively). Falls back to the full list when `allowedTypes` is
 * empty or matches zero products so stale type filters never blank out a form.
 */
export function filterProductsByAllowedTypes<T extends { category?: string | null }>(
  products: readonly T[],
  allowedTypes: readonly string[] | null | undefined,
): T[] {
  if (!allowedTypes || allowedTypes.length === 0) return [...products];
  const wanted = new Set(
    allowedTypes.map((t) => t.trim().toLowerCase()).filter(Boolean),
  );
  if (wanted.size === 0) return [...products];
  const scoped = products.filter((p) =>
    wanted.has((p.category ?? "").trim().toLowerCase()),
  );
  return scoped.length > 0 ? scoped : [...products];
}

/**
 * Splits a choice field's template options from any currently-selected stored
 * values that are no longer in `options` (e.g. legacy SKUs or cross-line
 * selections from a multi-brand tenant) so edit forms always render removable
 * chips for them.
 */
export function splitChoiceOptionsWithUnlisted(
  options: readonly string[],
  selected: readonly string[],
): { listedOptions: string[]; unlistedSelected: string[] } {
  const listedSet = new Set(options);
  const seenUnlisted = new Set<string>();
  const unlistedSelected: string[] = [];
  for (const s of selected) {
    if (!s || !s.trim()) continue;
    if (listedSet.has(s) || seenUnlisted.has(s)) continue;
    seenUnlisted.add(s);
    unlistedSelected.push(s);
  }
  return { listedOptions: [...options], unlistedSelected };
}

/** True when a custom field is the LD-style Products Sampled multiselect. */
export function isProductsSampledMultiselect(field: {
  name?: string | null;
  type?: string | null;
}): boolean {
  const name = (field.name ?? "").trim().toLowerCase();
  const aliases = new Set([
    "products sampled",
    "cases dropped by sku",
    "cases by sku",
  ]);
  if (!aliases.has(name)) return false;
  const t = (field.type ?? "").toLowerCase();
  return t === "multiselect" || t.includes("multi");
}

/** True when template/program name is Product Seeding (cases, not cans). */
export function isProductSeedingContext(
  name: string | null | undefined,
): boolean {
  return /product\s*seeding/i.test(name ?? "");
}

/** A template per-SKU label that isn't counted in cans (e.g. "Samples distributed"). */
function nonCanQtyLabel(qtyLabel?: string | null): string {
  const label = (qtyLabel ?? "").trim();
  return label && !/\bcans?\b/i.test(label) ? label : "";
}

/** Qty unit label for Products Sampled / Cases-by-SKU pills. */
export function productSampleQtyUnit(
  contextName?: string | null,
  qtyLabel?: string | null,
): "cases" | "cans" | "qty" {
  if (isProductSeedingContext(contextName)) return "cases";
  return nonCanQtyLabel(qtyLabel) ? "qty" : "cans";
}

/**
 * Helper line under the SKU pills. Seeding asks for cases; sampling for cans
 * unless the template names its own count.
 */
export function productSampleQtyHelper(
  contextName?: string | null,
  qtyLabel?: string | null,
): string {
  if (isProductSeedingContext(contextName)) {
    return "Tap each SKU you dropped off, then enter how many cases.";
  }
  const label = nonCanQtyLabel(qtyLabel);
  return label
    ? `Tap each SKU you handed out, then enter ${label.toLowerCase()} for each.`
    : "Tap each SKU you handed out, then enter how many cans.";
}

/**
 * Pill labels from the tenant Product catalog — same `Type — Name` shape the
 * API resolves for Products Sampled. Empty catalog → caller keeps field.options.
 */
export function catalogSampleOptions(
  products: readonly SampleProductRef[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const sorted = [...products].sort((a, b) => {
    const ca = (a.category ?? "").localeCompare(b.category ?? "");
    if (ca !== 0) return ca;
    return a.name.localeCompare(b.name);
  });
  for (const p of sorted) {
    const name = (p.name ?? "").trim();
    if (!name) continue;
    const cat = (p.category ?? "").trim();
    const label = cat ? `${cat} — ${name}` : name;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/**
 * Category / brand-line prefix from an option label like
 * `The Finnish Long Drink — Pineapple` -> `The Finnish Long Drink`.
 * Returns `null` for bare SKU names without a separator.
 */
export function optionCategoryPrefix(option: string): string | null {
  const trimmed = option.trim();
  const dashParts = trimmed.split(/\s+[—–]\s+/);
  if (dashParts.length >= 2) {
    return dashParts[0]?.trim() || null;
  }
  const hyphenParts = trimmed.split(/\s+-\s+/);
  if (hyphenParts.length >= 2) {
    return hyphenParts[0]?.trim() || null;
  }
  return null;
}

/**
 * SKU name from an option label. LD uses an em dash (`—`); also accept en
 * dash / spaced hyphen so hand-edited options still match.
 */
export function optionSkuName(option: string): string {
  const trimmed = option.trim();
  const parts = trimmed.split(/\s+[—–]\s+/);
  if (parts.length >= 2) return parts.slice(1).join(" — ").trim();
  const hyphen = trimmed.split(/\s+-\s+/);
  if (hyphen.length >= 2) return hyphen.slice(1).join(" - ").trim();
  return trimmed;
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * True when `selected` already contains this pill (exact match or legacy bare
 * SKU name). Two labels carrying DIFFERENT explicit category prefixes (e.g.
 * `White Claw — Pineapple` vs `The Finnish Long Drink — Pineapple`) never match.
 */
export function sampleOptionSelected(
  option: string,
  selected: readonly string[],
): boolean {
  if (selected.includes(option)) return true;
  const optNorm = norm(option);
  const optCat = optionCategoryPrefix(option);
  const sku = norm(optionSkuName(option));
  return selected.some((s) => {
    if (s === option || norm(s) === optNorm) return true;
    const sCat = optionCategoryPrefix(s);
    if (optCat && sCat && norm(optCat) !== norm(sCat)) {
      return false;
    }
    return norm(optionSkuName(s)) === sku || norm(s) === sku;
  });
}

/**
 * Resolve a pill label to a Product catalog row. Prefers an exact
 * `Category — Name` match when the product carries a category; falls back to
 * a unique SKU-name match.
 */
export function matchProductForSampleOption(
  option: string,
  products: readonly SampleProductRef[],
): SampleProductRef | null {
  if (!option || products.length === 0) return null;
  const o = norm(option);
  const sku = norm(optionSkuName(option));

  for (const p of products) {
    const cat = (p.category ?? "").trim();
    if (!cat) continue;
    if (norm(`${cat} — ${p.name}`) === o) return p;
    if (norm(`${cat} - ${p.name}`) === o) return p;
  }

  const byName = products.filter((p) => norm(p.name) === sku);
  if (byName.length === 1) return byName[0] ?? null;
  if (byName.length > 1) {
    // Ambiguous bare names (e.g. "Sparkling Water" as both category + SKU):
    // prefer the option's category prefix when present.
    const prefix = option.split(/\s+[—–-]\s+/)[0]?.trim();
    if (prefix) {
      const pref = norm(prefix);
      const narrowed = byName.filter((p) => norm(p.category ?? "") === pref);
      if (narrowed.length === 1) return narrowed[0] ?? null;
    }
  }
  return null;
}

export type ProductSampleQty = { productId: string; quantity: number };

/**
 * Build the productSamples payload from selected pills + per-product qty
 * strings. Drops unmatched options, blanks, and non-positive quantities.
 */
export function productSamplesFromSelections(
  selectedOptions: readonly string[],
  quantitiesByProductId: Record<string, string>,
  products: readonly SampleProductRef[],
  parseQuantity: (raw: string) => number | null,
): ProductSampleQty[] {
  const out: ProductSampleQty[] = [];
  const seen = new Set<string>();
  for (const option of selectedOptions) {
    const product = matchProductForSampleOption(option, products);
    if (!product) continue;
    const id = String(product.id);
    if (seen.has(id)) continue;
    const n = parseQuantity(quantitiesByProductId[id] ?? "");
    if (n == null || !Number.isFinite(n) || n <= 0) continue;
    seen.add(id);
    out.push({ productId: id, quantity: Math.round(n) });
  }
  return out;
}
