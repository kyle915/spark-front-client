import { retailerMatchesSearch } from "@/utils/retailerOptionLabel";
import { haversineMiles, isFiniteLatLng, type LatLng } from "./storeProximity";

export type StoreSuggestion = {
  name: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
};

/** Distance in miles from `gps` to `store`, or null when either lacks coords. */
export function storeDistanceMiles(
  store: StoreSuggestion,
  gps: LatLng | null | undefined,
): number | null {
  if (!isFiniteLatLng(gps)) return null;
  if (store.lat == null || store.lng == null) return null;
  const point = { lat: Number(store.lat), lng: Number(store.lng) };
  if (!isFiniteLatLng(point)) return null;
  return haversineMiles(gps, point);
}

/** Roster accounts whose trading name or address contains every typed word. */
export function matchingStores(
  stores: readonly StoreSuggestion[],
  query: string,
  limit = 8,
): StoreSuggestion[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const hits: StoreSuggestion[] = [];
  for (const store of stores) {
    if (!store.address.trim()) continue;
    if (!retailerMatchesSearch(store, q)) continue;
    hits.push(store);
    if (hits.length >= limit) break;
  }
  return hits;
}

const NEARBY_RANK_MILES = 5;

/**
 * Matching stores sorted so doors near the BA's phone appear first instead of
 * yesterday's store in another city (e.g. Chandler Circle K ahead of Phoenix).
 * Falls back to `matchingStores` unchanged when no GPS fix is available.
 */
export function rankMatchingStores(
  stores: readonly StoreSuggestion[],
  query: string,
  gps: LatLng | null | undefined,
  limit = 8,
): StoreSuggestion[] {
  if (!isFiniteLatLng(gps)) return matchingStores(stores, query, limit);
  const q = query.trim();
  if (q.length < 2) return [];
  const matched: Array<{
    store: StoreSuggestion;
    index: number;
    miles: number | null;
  }> = [];
  for (let i = 0; i < stores.length; i += 1) {
    const store = stores[i];
    if (!store.address.trim()) continue;
    if (!retailerMatchesSearch(store, q)) continue;
    matched.push({
      store,
      index: i,
      miles: storeDistanceMiles(store, gps),
    });
  }
  matched.sort((a, b) => {
    const aNear = a.miles !== null && a.miles <= NEARBY_RANK_MILES;
    const bNear = b.miles !== null && b.miles <= NEARBY_RANK_MILES;
    if (aNear !== bNear) return aNear ? -1 : 1;
    if (a.miles !== null && b.miles !== null) {
      if (a.miles !== b.miles) return a.miles - b.miles;
    }
    return a.index - b.index;
  });
  return matched.slice(0, limit).map((row) => row.store);
}

/** A picker label that names the store. Walk-in event titles are not names. */
export function storeNameForPicker(store: StoreSuggestion): string {
  const name = store.name.trim();
  const address = store.address.trim();
  if (!name) return "";
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(name)) return "";
  if (/\b20\d{2}-\d{2}-\d{2}\b/.test(name)) return "";
  if (address && name.toLowerCase().includes(address.toLowerCase())) return "";
  return name;
}

/** Typed text that reads like a street address: a number, then a street. */
export function looksLikeAddress(query: string): boolean {
  return /\d{1,6}\s+\S*[A-Za-z]{2,}/.test(query.trim());
}

/**
 * What to tell someone who typed an address the list doesn't know.
 *
 * A store we have never heard of is normal — ambassadors work new accounts
 * all the time, and staff map them afterwards. Saying nothing made people
 * think the address had been refused, so they picked a listed store that
 * was not where they were standing.
 */
export function newLocationNote(
  query: string,
  hits: readonly StoreSuggestion[],
): string | null {
  if (hits.length > 0 || !looksLikeAddress(query)) return null;
  return "New location. That's fine: continue and your shift is logged at this address.";
}

