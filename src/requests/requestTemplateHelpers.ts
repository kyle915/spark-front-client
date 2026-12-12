/**
 * Pure helpers + localStorage fallback for Saved Request Templates on
 * SparkRequestCreate. Templates sync cross-device via `myPreferences.prefs.requestTemplates`
 * and mirror to `@spark.requestTemplates.v1` so they paint immediately on load.
 */

export const REQUEST_TEMPLATES_STORAGE_KEY = "@spark.requestTemplates.v1";
export const REQUEST_TEMPLATES_PREFS_KEY = "requestTemplates";
export const MAX_SAVED_REQUEST_TEMPLATES = 20;

export interface SavedRequestTemplate {
  id: string;
  name: string;
  tenantId?: string;
  /** Activation type / tactic ID (`requestTypeId`). */
  tactic?: string;
  /** Optional display name fallback if tactic IDs differ across environments. */
  tacticName?: string;
  productIds?: string[];
  startTime?: string;
  endTime?: string;
  baCount?: number;
  /** Distributor ID (`distributorId`). */
  distributor?: string;
  /** Optional distributor display name. */
  distributorName?: string;
  notes?: string;
  /** Selected co-brand sibling tenant IDs. */
  coBrandIds?: string[];
  /** Optional full co-brand selection map (sibling tenantId -> SKU IDs). */
  coBrandSelection?: Record<string, string[]>;
  updatedAt: string;
}

export type SavedRequestTemplateInput = Omit<
  SavedRequestTemplate,
  "id" | "updatedAt"
> & {
  id?: string;
  updatedAt?: string;
};

export interface TemplateStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function asNonEmptyString(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringList(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of val) {
    if (typeof item !== "string" && typeof item !== "number") continue;
    const s = String(item).trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function asCoBrandSelection(
  val: unknown,
): Record<string, string[]> | undefined {
  if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
  const rec = val as Record<string, unknown>;
  const out: Record<string, string[]> = {};
  let count = 0;
  for (const [k, v] of Object.entries(rec)) {
    const key = k.trim();
    if (!key) continue;
    const ids = asStringList(v);
    if (ids) {
      out[key] = ids;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

function clampTemplateBaCount(val: unknown): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  const rounded = Math.round(val);
  if (rounded < 1) return 1;
  if (rounded > 20) return 20;
  return rounded;
}

function slugPart(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || "template";
}

export function createRequestTemplateId(
  name: string,
  tenantId?: string,
): string {
  const prefix = tenantId ? `${slugPart(tenantId)}_` : "";
  const rand = Math.random().toString(36).slice(2, 8);
  return `tpl_${prefix}${slugPart(name)}_${Date.now().toString(36)}${rand}`;
}

function normalizeTemplateRecord(
  raw: unknown,
  fallbackIndex: number,
): SavedRequestTemplate | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const name = asNonEmptyString(rec.name);
  if (!name) return null;

  const tenantId = asNonEmptyString(rec.tenantId);
  const id =
    asNonEmptyString(rec.id) ??
    `tpl_${tenantId ? `${slugPart(tenantId)}_` : ""}${slugPart(name)}_${fallbackIndex}`;

  const tactic = asNonEmptyString(rec.tactic);
  const tacticName = asNonEmptyString(rec.tacticName);
  const productIds = asStringList(rec.productIds);
  const startTime = asNonEmptyString(rec.startTime);
  const endTime = asNonEmptyString(rec.endTime);
  const baCount = clampTemplateBaCount(rec.baCount);
  const distributor = asNonEmptyString(rec.distributor);
  const distributorName = asNonEmptyString(rec.distributorName);
  const notes = typeof rec.notes === "string" ? rec.notes : undefined;
  const coBrandSelection = asCoBrandSelection(rec.coBrandSelection);
  const rawCoBrandIds = asStringList(rec.coBrandIds);
  const coBrandIds =
    rawCoBrandIds ??
    (coBrandSelection ? Object.keys(coBrandSelection) : undefined);
  const updatedAt =
    asNonEmptyString(rec.updatedAt) ?? new Date(0).toISOString();

  const normalized: SavedRequestTemplate = {
    id,
    name,
    updatedAt,
  };
  if (tenantId !== undefined) normalized.tenantId = tenantId;
  if (tactic !== undefined) normalized.tactic = tactic;
  if (tacticName !== undefined) normalized.tacticName = tacticName;
  if (productIds !== undefined) normalized.productIds = productIds;
  if (startTime !== undefined) normalized.startTime = startTime;
  if (endTime !== undefined) normalized.endTime = endTime;
  if (baCount !== undefined) normalized.baCount = baCount;
  if (distributor !== undefined) normalized.distributor = distributor;
  if (distributorName !== undefined) {
    normalized.distributorName = distributorName;
  }
  if (notes !== undefined) normalized.notes = notes;
  if (coBrandIds !== undefined) normalized.coBrandIds = coBrandIds;
  if (coBrandSelection !== undefined) {
    normalized.coBrandSelection = coBrandSelection;
  }
  return normalized;
}

function compareByUpdatedDesc(
  a: SavedRequestTemplate,
  b: SavedRequestTemplate,
): number {
  const ta = Date.parse(a.updatedAt);
  const tb = Date.parse(b.updatedAt);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return tb - ta;
  }
  return b.updatedAt.localeCompare(a.updatedAt);
}

function scopeKey(t: { name: string; tenantId?: string }): string {
  return `${(t.tenantId ?? "").trim().toLowerCase()}::${t.name.trim().toLowerCase()}`;
}

/**
 * Parse saved request templates from `myPreferences.prefs` (an object with
 * `.requestTemplates`), a raw template array, or a JSON string.
 *
 * When `tenantId` is passed, returns templates scoped to that tenant plus any
 * global templates (where `tenantId` is omitted), hiding other tenants' items.
 */
export function parseSavedRequestTemplates(
  prefsJson: unknown,
  tenantId?: string | null,
): SavedRequestTemplate[] {
  if (prefsJson == null) return [];
  let source: unknown = prefsJson;
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) return [];
    try {
      source = JSON.parse(trimmed) as unknown;
    } catch {
      return [];
    }
  }

  let rawList: unknown[] = [];
  if (Array.isArray(source)) {
    rawList = source;
  } else if (source && typeof source === "object") {
    const candidate = (source as Record<string, unknown>)[
      REQUEST_TEMPLATES_PREFS_KEY
    ];
    if (Array.isArray(candidate)) {
      rawList = candidate;
    }
  }

  const byId = new Map<string, SavedRequestTemplate>();
  for (let i = 0; i < rawList.length; i += 1) {
    const parsed = normalizeTemplateRecord(rawList[i], i);
    if (!parsed) continue;
    const prev = byId.get(parsed.id);
    if (!prev || compareByUpdatedDesc(parsed, prev) < 0) {
      byId.set(parsed.id, parsed);
    }
  }

  const normalizedTenant = asNonEmptyString(tenantId ?? undefined);
  const list = Array.from(byId.values()).filter((t) => {
    if (!normalizedTenant) return true;
    return !t.tenantId || t.tenantId === normalizedTenant;
  });

  list.sort(compareByUpdatedDesc);
  return list.slice(0, MAX_SAVED_REQUEST_TEMPLATES);
}

/**
 * Upsert a request template into `list`, deduplicating by `id` or
 * case-insensitive `name` within the same `tenantId` scope and capping
 * the result to `maxCount` (default 20) newest templates.
 */
export function upsertSavedRequestTemplate(
  list: ReadonlyArray<SavedRequestTemplate>,
  template: SavedRequestTemplateInput,
  maxCount: number = MAX_SAVED_REQUEST_TEMPLATES,
): SavedRequestTemplate[] {
  const trimmedName = (template.name ?? "").trim();
  if (!trimmedName) return list.slice(0, Math.max(0, maxCount));

  const normalizedTenant = asNonEmptyString(template.tenantId);
  const incomingKey = scopeKey({ name: trimmedName, tenantId: normalizedTenant });

  const existingMatch = list.find(
    (item) =>
      (template.id && item.id === template.id) || scopeKey(item) === incomingKey,
  );

  const id =
    asNonEmptyString(template.id) ??
    existingMatch?.id ??
    createRequestTemplateId(trimmedName, normalizedTenant);

  const updatedAt =
    asNonEmptyString(template.updatedAt) ?? new Date().toISOString();

  const normalized = normalizeTemplateRecord(
    {
      ...template,
      id,
      name: trimmedName,
      tenantId: normalizedTenant,
      updatedAt,
    },
    0,
  );
  if (!normalized) return list.slice(0, Math.max(0, maxCount));

  const remaining = list.filter(
    (item) => item.id !== normalized.id && scopeKey(item) !== incomingKey,
  );

  const cap = Math.max(1, Math.floor(maxCount));
  return [normalized, ...remaining].slice(0, cap);
}

/** Delete a saved request template by `id`. */
export function deleteSavedRequestTemplate(
  list: ReadonlyArray<SavedRequestTemplate>,
  id: string,
): SavedRequestTemplate[] {
  const target = id.trim();
  if (!target) return [...list];
  return list.filter((item) => item.id !== target);
}

/**
 * Merge remote `myPreferences` templates with localStorage fallback templates,
 * keeping the newer `updatedAt` record when an ID or `(tenantId, name)` collides.
 */
export function mergeSavedRequestTemplates(
  remote: ReadonlyArray<SavedRequestTemplate>,
  local: ReadonlyArray<SavedRequestTemplate>,
  maxCount: number = MAX_SAVED_REQUEST_TEMPLATES,
): SavedRequestTemplate[] {
  const byKey = new Map<string, SavedRequestTemplate>();
  const insert = (item: SavedRequestTemplate, preferOnTie: boolean) => {
    const key = scopeKey(item);
    const byIdMatch = Array.from(byKey.entries()).find(
      ([, v]) => v.id === item.id,
    );
    const existingKey = byKey.has(key) ? key : byIdMatch?.[0];
    const existing = existingKey ? byKey.get(existingKey) : undefined;
    if (!existing) {
      byKey.set(key, item);
      return;
    }
    const cmp = compareByUpdatedDesc(item, existing);
    if (cmp < 0 || (cmp === 0 && preferOnTie)) {
      if (existingKey && existingKey !== key) {
        byKey.delete(existingKey);
      }
      byKey.set(key, item);
    }
  };

  for (const item of local) insert(item, false);
  for (const item of remote) insert(item, true);

  const merged = Array.from(byKey.values());
  merged.sort(compareByUpdatedDesc);
  return merged.slice(0, Math.max(1, Math.floor(maxCount)));
}

function defaultTemplateStorage(): TemplateStorageLike | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    /* private mode / restricted environment */
  }
  return null;
}

export function readLocalRequestTemplates(
  tenantId?: string | null,
  storage?: TemplateStorageLike | null,
): SavedRequestTemplate[] {
  const target = storage === undefined ? defaultTemplateStorage() : storage;
  if (!target) return [];
  try {
    const raw = target.getItem(REQUEST_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    return parseSavedRequestTemplates(raw, tenantId);
  } catch {
    return [];
  }
}

export function writeLocalRequestTemplates(
  list: ReadonlyArray<SavedRequestTemplate>,
  storage?: TemplateStorageLike | null,
): void {
  const target = storage === undefined ? defaultTemplateStorage() : storage;
  if (!target) return;
  try {
    const capped = list.slice(0, MAX_SAVED_REQUEST_TEMPLATES);
    target.setItem(REQUEST_TEMPLATES_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    /* ignore quota / private mode errors */
  }
}
