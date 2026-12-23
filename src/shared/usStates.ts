import {
  chainRowKey,
  currentRetailer,
  inChains,
  retailerOfStore,
  storeNameOf,
  walkinPlace,
  type RetailerRenames,
} from "./chainNames";
import { US_STATE_CODES } from "./usStateList";

export { US_STATE_CODES, US_STATES, type UsStateOption } from "./usStateList";

/**
 * Normalize US state codes (uppercase 2-letter alpha, deduped in order).
 * Mirrors `spark-api/utils/graphql/territory.py:normalize_states`.
 */
export function normalizeTerritoryStates(
  states: readonly (string | null | undefined)[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of states) {
    const code = (raw ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) continue;
    if (!seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

/**
 * Retail chain names, each chain once ("HEB" and "H-E-B" are one), in the
 * spelling it was first chosen in.
 * Mirrors `spark-api/utils/graphql/territory.py:normalize_chains`.
 */
export function normalizeTerritoryChains(
  chains: readonly (string | null | undefined)[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of chains) {
    const cleaned = (raw ?? "").replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const key = chainRowKey(cleaned) || cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

/** The chains behind a list of store names, each once, by its report name. */
export const chainsInStoreNames = (
  names: readonly (string | null | undefined)[],
  renames?: RetailerRenames,
) => normalizeTerritoryChains(names.map((name) => retailerOfStore(storeNameOf([name]), renames)));

/** Chosen chains by the names reports use now. Unchanged ones stay as written. */
export function currentChains(
  chains: readonly string[],
  renames: RetailerRenames | undefined,
): string[] {
  return normalizeTerritoryChains(
    chains.map((chain) => {
      const now = currentRetailer(chain, renames);
      return chainRowKey(now) === chainRowKey(chain) ? chain : now;
    }),
  );
}

const ADDRESS_STATE_ZIP_RE = /,\s*([A-Za-z]{2})\s*(?:\d{5}(?:-\d{4})?)?(?:\s*,\s*USA?)?$/i;
const ADDRESS_STATE_TOKEN_RE = /(?:,|\s)\s*([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?\s*$/;

export function extractStateCodeFromAddress(
  address: string | null | undefined,
): string | null {
  const raw = (address ?? "").trim();
  if (!raw) return null;
  const m1 = ADDRESS_STATE_ZIP_RE.exec(raw);
  if (m1) {
    const code = m1[1].toUpperCase();
    if (US_STATE_CODES.has(code)) return code;
  }
  const m2 = ADDRESS_STATE_TOKEN_RE.exec(raw);
  if (m2) {
    const code = m2[1].toUpperCase();
    if (US_STATE_CODES.has(code)) return code;
  }
  // Also handle standalone ", ST " before city/country fragments
  const commaParts = raw.split(",").map((p) => p.trim());
  for (let i = commaParts.length - 1; i >= 0; i -= 1) {
    const tokenMatch = /^([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/.exec(
      commaParts[i],
    );
    if (tokenMatch) {
      const code = tokenMatch[1].toUpperCase();
      if (US_STATE_CODES.has(code)) return code;
    }
  }
  return null;
}

export interface TerritoryMatchCandidate {
  stateCode?: string | null;
  address?: string | null;
  retailerNames?: readonly (string | null | undefined)[];
}

export interface TerritoryFilterScope {
  states: readonly string[];
  chains: readonly string[];
  /** Names staff combined, for rows that still carry the name as typed. */
  renames?: RetailerRenames;
}

/**
 * Mirror backend territory filter semantics:
 * - Both `states` and `chains` empty -> matches everything.
 * - `states` non-empty -> stateCode (or extracted address state) must be in `states`.
 * - `chains` non-empty -> the store is in one of the chains. The first real name in
 *   `retailerNames` decides, and "Target" is not "Target Liquor".
 * - Both non-empty -> AND across states and chains.
 */
export function matchesTerritory(
  item: TerritoryMatchCandidate,
  scope: TerritoryFilterScope,
): boolean {
  const states = normalizeTerritoryStates(scope.states);
  const chains = normalizeTerritoryChains(scope.chains);
  if (states.length === 0 && chains.length === 0) return true;

  if (states.length > 0) {
    const explicit = (item.stateCode ?? "").trim().toUpperCase();
    const resolved =
      explicit && /^[A-Z]{2}$/.test(explicit)
        ? explicit
        : extractStateCodeFromAddress(item.address);
    if (!resolved || !states.includes(resolved)) return false;
  }

  return inChains(storeNameOf(item.retailerNames ?? []), chains, item.address, scope.renames);
}

export interface TerritoryEventLike {
  readonly address?: string | null;
  readonly name?: string | null;
  readonly state?: { readonly code?: string | null } | null;
  readonly location?: {
    readonly state?: { readonly code?: string | null } | null;
  } | null;
  readonly retailer?: { readonly name?: string | null } | null;
  readonly request?: {
    readonly retailerName?: string | null;
    readonly state?: { readonly code?: string | null } | null;
    readonly retailer?: { readonly name?: string | null } | null;
  } | null;
}

export function matchesTerritoryEvent(
  event: TerritoryEventLike,
  scope: TerritoryFilterScope,
): boolean {
  const stateCode =
    event.state?.code ??
    event.location?.state?.code ??
    event.request?.state?.code ??
    null;
  return matchesTerritory(
    {
      stateCode,
      address: event.address,
      retailerNames: [
        event.retailer?.name,
        event.request?.retailer?.name,
        event.request?.retailerName,
        walkinPlace(event.name),
      ],
    },
    scope,
  );
}

export function formatTerritorySummary(
  states: readonly string[],
  chains: readonly string[],
): string {
  const normStates = normalizeTerritoryStates(states);
  const normChains = normalizeTerritoryChains(chains);
  const parts: string[] = [];
  if (normStates.length > 0) {
    if (normStates.length <= 2) {
      parts.push(normStates.join(", "));
    } else {
      parts.push(`${normStates.slice(0, 2).join(", ")} +${normStates.length - 2}`);
    }
  }
  if (normChains.length > 0) {
    if (normStates.length === 0) {
      parts.push(
        normChains.length === 1
          ? normChains[0]
          : `${normChains[0]} +${normChains.length - 1}`,
      );
    } else {
      parts.push(
        normChains.length === 1
          ? normChains[0]
          : `${normChains.length} chains`,
      );
    }
  }
  return parts.join(" · ");
}
