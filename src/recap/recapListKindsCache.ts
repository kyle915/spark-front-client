/**
 * Per-tenant `recapListKinds` localStorage cache (`hasLegacy` / `hasCustom`).
 *
 * Eliminates the 2-RTT cold-boot waterfall on `/recaps/list` and `prefetchHotRelayData`
 * where `CustomRecapsListQuery` previously waited for `RecapListKindsQuery` to finish
 * over the network before mounting.
 */

export interface CachedRecapListKinds {
  hasLegacy: boolean;
  hasCustom: boolean;
}

interface StoredRecapListKinds extends CachedRecapListKinds {
  cachedAt: number;
}

const STORAGE_PREFIX = "@spark.recapListKinds.v1:";
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function recapListKindsStorageKey(tenantId: string): string {
  return `${STORAGE_PREFIX}${tenantId.trim()}`;
}

export function readCachedRecapListKinds(
  tenantId: string | null | undefined,
): CachedRecapListKinds | null {
  const clean = (tenantId ?? "").trim();
  if (!clean || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(recapListKindsStorageKey(clean));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRecapListKinds>;
    if (
      typeof parsed?.hasLegacy !== "boolean" ||
      typeof parsed?.hasCustom !== "boolean"
    ) {
      return null;
    }
    if (
      typeof parsed.cachedAt === "number" &&
      Date.now() - parsed.cachedAt > TTL_MS
    ) {
      return null;
    }
    return {
      hasLegacy: parsed.hasLegacy,
      hasCustom: parsed.hasCustom,
    };
  } catch {
    return null;
  }
}

export function writeCachedRecapListKinds(
  tenantId: string | null | undefined,
  kinds: { hasLegacy?: boolean | null; hasCustom?: boolean | null } | null | undefined,
): void {
  const clean = (tenantId ?? "").trim();
  if (!clean || !kinds || typeof localStorage === "undefined") return;
  try {
    const payload: StoredRecapListKinds = {
      hasLegacy: Boolean(kinds.hasLegacy),
      hasCustom: Boolean(kinds.hasCustom),
      cachedAt: Date.now(),
    };
    localStorage.setItem(recapListKindsStorageKey(clean), JSON.stringify(payload));
  } catch {
    /* ignore storage quota / private mode */
  }
}
