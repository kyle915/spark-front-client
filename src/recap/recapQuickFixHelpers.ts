import {
  extractProductsSampledTypes,
  isProductsSampledMultiselect,
  optionSkuName,
  splitChoiceOptionsWithUnlisted,
} from "./productsSampledQty";

export interface QuickFixCustomField {
  id: string;
  name?: string | null;
  value?: string | null;
  options?: ReadonlyArray<string | null> | null;
  customFieldValueId?: string | null;
  customFieldType?: { name?: string | null } | null;
}

export interface QuickFixProductSample {
  id?: string | null;
  quantity?: number | null;
  product?: {
    id?: string | null;
    name?: string | null;
  } | null;
}

export interface QuickFixRecapDetailLike {
  customRecapTemplate?: {
    layout?: unknown;
  } | null;
  customField?: ReadonlyArray<QuickFixCustomField | null> | null;
  customRecapProductSample?: ReadonlyArray<QuickFixProductSample | null> | null;
}

export interface UnlistedRecapCleanup {
  unlistedLabels: string[];
  cleanedFieldEdits: Record<string, string>;
  cleanedSampleQuantities: Array<{ productId: string; quantity: number }> | null;
}

export interface DetectUnlistedRecapOptions {
  /**
   * Active product IDs permitted for this recap's tenant/template. When
   * non-empty, any positive CustomRecapProductSample row whose product.id is
   * absent (cross-brand, archived, or outside allowed template product types)
   * is flagged and stripped — even on SKU-grid recaps without a "Products
   * Sampled" multiselect field.
   */
  allowedProductIds?: ReadonlySet<string> | ReadonlyArray<string> | null;
}

const NUMBER_TYPE_SET = new Set([
  "number",
  "integer",
  "int",
  "numeric",
  "forminputinteger",
]);

const QUICK_KPI_NAME_RE =
  /consumers?\s+sampled|people\s+engaged|engagements?|cans?\s+sold|packs?\s+sold|bottles?\s+sold|cases?\s+sold|units?\s+sold|products?\s+sold|samples?\s+(?:poured|distributed|given|served)|first[\s-]*time/i;

const EXCLUDE_QUICK_COUNT_RE = /spend|cost|dollar|price|mileage|miles|photo|image|receipt/i;

function parseFieldChoices(raw: string | null | undefined, isMulti: boolean): string[] {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v ?? "").trim()).filter(Boolean);
      }
    } catch {
      /* fall through to plain split */
    }
  }
  if (isMulti && trimmed.includes(",")) {
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [trimmed];
}

function normKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*(?:—|–|·|•|\s-\s)\s*/g, " — ")
    .replace(/\s+/g, " ");
}

/**
 * Inspect a custom recap's choice fields and product samples for values that
 * sit outside the template's current allowed options / product lines, and
 * compute the exact field-edit + productSamples payload to strip them cleanly.
 */
export function detectUnlistedRecapSelections(
  detail: QuickFixRecapDetailLike | null | undefined,
  opts?: DetectUnlistedRecapOptions | null,
): UnlistedRecapCleanup {
  const unlistedLabels: string[] = [];
  const seenUnlisted = new Set<string>();
  const cleanedFieldEdits: Record<string, string> = {};

  if (!detail) {
    return { unlistedLabels, cleanedFieldEdits, cleanedSampleQuantities: null };
  }

  const allowedIdSet: ReadonlySet<string> | null = (() => {
    const raw = opts?.allowedProductIds;
    if (!raw) return null;
    if (raw instanceof Set) {
      return raw.size > 0 ? raw : null;
    }
    const set = new Set(
      Array.from(raw, (id) => String(id).trim()).filter(Boolean),
    );
    return set.size > 0 ? set : null;
  })();

  const fields = (detail.customField ?? []).filter(
    (f): f is QuickFixCustomField => Boolean(f && f.id),
  );
  const allowedProductTypes = extractProductsSampledTypes(
    detail.customRecapTemplate?.layout,
  );
  const allowedSampleSkuNames = new Set<string>();

  for (const field of fields) {
    const typeName = (field.customFieldType?.name ?? "").trim().toLowerCase();
    const isMulti = typeName.includes("multi");
    const isSelect = typeName.includes("select");
    const options = (field.options ?? [])
      .map((o) => String(o ?? "").trim())
      .filter(Boolean);

    if (options.length > 0 && isProductsSampledMultiselect(field)) {
      for (const opt of options) {
        const sku = optionSkuName(opt).trim().toLowerCase();
        if (sku) allowedSampleSkuNames.add(sku);
      }
    }

    if (!isSelect || options.length === 0) continue;

    const selected = parseFieldChoices(field.value, isMulti);
    if (selected.length === 0) continue;

    const { unlistedSelected } = splitChoiceOptionsWithUnlisted(options, selected);
    if (unlistedSelected.length === 0) continue;

    const unlistedNormSet = new Set(unlistedSelected.map(normKey));
    for (const u of unlistedSelected) {
      const k = normKey(u);
      if (!seenUnlisted.has(k)) {
        seenUnlisted.add(k);
        unlistedLabels.push(u);
      }
    }

    const kept = selected.filter((s) => !unlistedNormSet.has(normKey(s)));
    cleanedFieldEdits[String(field.id)] = isMulti
      ? JSON.stringify(kept)
      : (kept[0] ?? "");
  }

  // Also strip positive CustomRecapProductSample rows whose product falls
  // outside the template's allowed SKU names when productsSampledProductTypes
  // is configured (or when unlisted labels matched those product names).
  const samples = (detail.customRecapProductSample ?? []).filter(
    (s): s is QuickFixProductSample => Boolean(s && s.product?.id),
  );
  let cleanedSampleQuantities: Array<{ productId: string; quantity: number }> | null =
    null;

  if (samples.length > 0) {
    const unlistedSkuNames = new Set(
      unlistedLabels.map((lbl) => optionSkuName(lbl).trim().toLowerCase()),
    );
    const hasScopedTypes =
      Boolean(allowedProductTypes && allowedProductTypes.length > 0) &&
      allowedSampleSkuNames.size > 0;

    let droppedAnySample = false;
    const keptSamples: Array<{ productId: string; quantity: number }> = [];

    for (const row of samples) {
      const qty = Number(row.quantity ?? 0);
      const productId = String(row.product?.id ?? "");
      const productName = (row.product?.name ?? "").trim();
      const lowerName = productName.toLowerCase();
      if (!productId || qty <= 0) continue;

      const isOutByAllowedIds =
        allowedIdSet !== null && !allowedIdSet.has(productId);
      const isOutByType =
        hasScopedTypes && lowerName !== "" && !allowedSampleSkuNames.has(lowerName);
      const isOutByUnlisted =
        lowerName !== "" &&
        unlistedSkuNames.has(lowerName) &&
        !allowedSampleSkuNames.has(lowerName);

      if (isOutByAllowedIds || isOutByType || isOutByUnlisted) {
        droppedAnySample = true;
        const displayLabel = productName || `Product ${productId}`;
        const k = normKey(displayLabel);
        if (!seenUnlisted.has(k) && !(lowerName && unlistedSkuNames.has(lowerName))) {
          seenUnlisted.add(k);
          unlistedLabels.push(displayLabel);
        }
      } else {
        keptSamples.push({ productId, quantity: Math.round(qty) });
      }
    }

    if (droppedAnySample) {
      cleanedSampleQuantities = keptSamples;
    }
  }

  return {
    unlistedLabels,
    cleanedFieldEdits,
    cleanedSampleQuantities,
  };
}

/**
 * Extract compact numeric KPI fields (sampled, engaged, cans/packs/units sold)
 * for inline editing inside RecapQuickPeekSheet without overwhelming ops.
 */
export function extractQuickEditableCountFields(
  fields: ReadonlyArray<QuickFixCustomField | null> | null | undefined,
): QuickFixCustomField[] {
  const out: QuickFixCustomField[] = [];
  for (const field of fields ?? []) {
    if (!field?.id) continue;
    const name = (field.name ?? "").trim();
    if (!name || EXCLUDE_QUICK_COUNT_RE.test(name)) continue;
    const typeName = (field.customFieldType?.name ?? "").trim().toLowerCase();
    const isNumericType = NUMBER_TYPE_SET.has(typeName);
    const isKpiName = QUICK_KPI_NAME_RE.test(name);
    if (isKpiName && (isNumericType || !typeName || typeName === "text")) {
      out.push(field);
    }
  }
  return out;
}
