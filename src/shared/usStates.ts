export interface UsStateOption {
  code: string;
  name: string;
}

export const US_STATES: readonly UsStateOption[] = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
];

export const US_STATE_CODES: ReadonlySet<string> = new Set(
  US_STATES.map((s) => s.code),
);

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
 * Normalize retail chain names (collapsed whitespace, case-insensitively deduped).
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
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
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
}

/**
 * Mirror backend territory filter semantics:
 * - Both `states` and `chains` empty -> matches everything.
 * - `states` non-empty -> stateCode (or extracted address state) must be in `states`.
 * - `chains` non-empty -> at least one retailerName must contain one of `chains` (case-insensitive).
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

  if (chains.length > 0) {
    const names = (item.retailerNames ?? [])
      .map((n) => (n ?? "").trim().toLowerCase())
      .filter(Boolean);
    if (names.length === 0) return false;
    const hit = chains.some((chain) => {
      const needle = chain.toLowerCase();
      return names.some((name) => name.includes(needle));
    });
    if (!hit) return false;
  }

  return true;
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
        event.name,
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
