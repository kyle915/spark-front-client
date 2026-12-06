/**
 * Shared read-state persistence and same-tab/cross-tab reactivity for Alerts.
 *
 * `SparkAlerts.tsx` reads `Request.createdAt` / `Request.updatedAt`
 * (`"2026-12-05 01:23:45.123456+00:00"`), while `useSidebarCounts.ts` reads
 * `sidebarAlertCandidates` serialized via `_serialize_dt(..., offset_minutes=0)`
 * (`"2026-12-05T01:23:45.123456"`). Normalizing timestamps to canonical UTC ISO
 * ensures both surfaces produce identical keys and backwards-compatibly match
 * keys already persisted in `localStorage`.
 */

export type AlertNotifKind = "request" | "approval" | "decline";

export const ALERTS_READ_KEY = "@spark.alerts.readKeys.v1";
export const ALERTS_CLEARED_AT_KEY = "@spark.alerts.clearedAtByTenant.v1";
export const ALERTS_READ_CHANGED_EVENT = "spark:alerts-read-changed";

const MAX_STORED_READ_KEYS = 500;

function hasTimezoneSuffix(iso: string): boolean {
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso);
}

/**
 * Parse timestamps from either Strawberry `str(datetime)`
 * (`"2026-12-05 01:23:45.123456+00:00"`) or `_serialize_dt(..., offset_minutes=0)`
 * (`"2026-12-05T01:23:45.123456"`) consistently as UTC epoch milliseconds.
 */
export function parseAlertUtcMs(raw: string | null | undefined): number {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return Number.NaN;

  // Replace space separator between date and time with 'T'
  let normalized = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
  // Normalize microsecond precision to 3-digit milliseconds for cross-engine parity
  normalized = normalized.replace(/\.(\d{3})\d+/, ".$1");
  // Append UTC 'Z' when naive (server `_serialize_dt` already normalized to UTC)
  if (!hasTimezoneSuffix(normalized)) {
    normalized = `${normalized}Z`;
  }
  return Date.parse(normalized);
}

function prefixForKind(kind: AlertNotifKind): "req" | "approval" | "decline" {
  return kind === "request" ? "req" : kind;
}

export function buildAlertReadKey(
  kind: AlertNotifKind,
  id: string,
  rawTimestamp: string | null | undefined,
): string {
  const ms = parseAlertUtcMs(rawTimestamp);
  const token = Number.isFinite(ms)
    ? new Date(ms).toISOString()
    : String(rawTimestamp ?? "").trim();
  return `${prefixForKind(kind)}:${String(id)}:${token}`;
}

/**
 * Normalize legacy or newly written read keys so previously saved keys
 * (`"approval:<id>:2026-12-05 01:23:45.123456+00:00"`) match canonical keys
 * (`"approval:<id>:2026-12-05T01:23:45.123Z"`).
 */
export function normalizeStoredAlertKey(rawKey: string): string {
  const trimmed = String(rawKey ?? "").trim();
  const match = trimmed.match(/^(req|request|approval|decline):([^:]+):([\s\S]+)$/);
  if (!match) return trimmed;
  const rawKind = match[1];
  const id = match[2];
  const rawTs = match[3];
  const kind: AlertNotifKind =
    rawKind === "req" || rawKind === "request"
      ? "request"
      : rawKind === "approval"
        ? "approval"
        : "decline";
  return buildAlertReadKey(kind, id, rawTs);
}

function tenantWatermarkKey(tenantId: string | null | undefined): string {
  const clean = String(tenantId ?? "").trim();
  return clean || "__all__";
}

function loadRawKeyList(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(ALERTS_READ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function loadClearedAtMap(): Record<string, number> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(ALERTS_CLEARED_AT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export interface AlertReadState {
  readKeys: Set<string>;
  clearedAtMs: number;
}

export function loadAlertReadState(
  tenantId?: string | null,
): AlertReadState {
  const readKeys = new Set<string>();
  for (const rawKey of loadRawKeyList()) {
    readKeys.add(rawKey);
    readKeys.add(normalizeStoredAlertKey(rawKey));
  }
  const clearedMap = loadClearedAtMap();
  const specific = clearedMap[tenantWatermarkKey(tenantId)] ?? 0;
  const globalFallback = clearedMap.__all__ ?? 0;
  const clearedAtMs = Math.max(specific, globalFallback);
  return { readKeys, clearedAtMs };
}

export function isAlertUnread(args: {
  kind: AlertNotifKind;
  id: string;
  timestamp: string | null | undefined;
  readKeys: ReadonlySet<string>;
  clearedAtMs?: number;
}): boolean {
  const canonicalKey = buildAlertReadKey(args.kind, args.id, args.timestamp);
  if (args.readKeys.has(canonicalKey)) return false;

  const clearedAtMs = args.clearedAtMs ?? 0;
  if (clearedAtMs > 0) {
    const ms = parseAlertUtcMs(args.timestamp);
    if (Number.isFinite(ms) && ms <= clearedAtMs) {
      return false;
    }
  }
  return true;
}

function emitAlertsReadChanged(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(ALERTS_READ_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function saveNormalizedReadKeys(keysToAdd: Iterable<string>): void {
  if (typeof localStorage === "undefined") return;
  try {
    const merged = new Set<string>();
    for (const rawKey of loadRawKeyList()) {
      merged.add(normalizeStoredAlertKey(rawKey));
    }
    for (const key of keysToAdd) {
      merged.add(normalizeStoredAlertKey(key));
    }
    const list = Array.from(merged);
    const trimmed =
      list.length > MAX_STORED_READ_KEYS
        ? list.slice(list.length - MAX_STORED_READ_KEYS)
        : list;
    localStorage.setItem(ALERTS_READ_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore quota */
  }
}

export function markAlertKeysRead(keys: Iterable<string>): void {
  saveNormalizedReadKeys(keys);
  emitAlertsReadChanged();
}

export function markAllAlertsReadForTenant(
  tenantId: string | null | undefined,
  keys: Iterable<string>,
  clearedAtMs: number = Date.now(),
): void {
  saveNormalizedReadKeys(keys);
  if (typeof localStorage !== "undefined") {
    try {
      const map = loadClearedAtMap();
      const tKey = tenantWatermarkKey(tenantId);
      const safeMs =
        Number.isFinite(clearedAtMs) && clearedAtMs > 0
          ? clearedAtMs
          : Date.now();
      map[tKey] = Math.max(map[tKey] ?? 0, safeMs);
      localStorage.setItem(ALERTS_CLEARED_AT_KEY, JSON.stringify(map));
    } catch {
      /* ignore quota */
    }
  }
  emitAlertsReadChanged();
}

export function subscribeAlertsReadChanged(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleLocal = () => onChange();
  const handleStorage = (ev: StorageEvent) => {
    if (
      ev.key === null ||
      ev.key === ALERTS_READ_KEY ||
      ev.key === ALERTS_CLEARED_AT_KEY
    ) {
      onChange();
    }
  };

  window.addEventListener(ALERTS_READ_CHANGED_EVENT, handleLocal);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(ALERTS_READ_CHANGED_EVENT, handleLocal);
    window.removeEventListener("storage", handleStorage);
  };
}
