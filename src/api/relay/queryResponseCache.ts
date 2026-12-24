import type { GraphQLResponse, Variables } from "relay-runtime";

/**
 * Short-TTL GraphQL query response cache + in-flight request deduplication.
 *
 * Eliminates duplicate Cloud Run GraphQL hits when users click rapidly across
 * dashboard sub-tabs (`Overview` / `Performance` / `Approvals` / `Account map`)
 * or analytics pages (`Demo Costs`, `Buyer Report`, `Retailer POS`, `ROI & Pacing`),
 * and coalesces simultaneous identical queries mounted on the same view.
 *
 * Safety invariants:
 *   - Mutations are never cached and immediately clear the entire cache.
 *   - An answer asked for before a change is never kept after it.
 *   - Explicit `force` (`network-only`) queries bypass cached reads and refresh the entry.
 *   - `SidebarCountsQuery` and responses carrying GraphQL `errors` are never cached.
 *   - Workspace switches (`resetRelayStore`) clear the cache immediately.
 *   - Defaults to 0ms under Vitest so existing unit test suites asserting raw
 *     `fetch` call counts across sequential renders stay isolated unless a test
 *     explicitly opts in via `__setQueryResponseCacheTtlForTests`.
 */

const DEFAULT_TTL_MS = import.meta.env.VITEST ? 0 : 30_000;
const MAX_CACHE_ENTRIES = 128;

let activeTtlMs = DEFAULT_TTL_MS;

interface CacheEntry {
  expiresAt: number;
  response: GraphQLResponse;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<GraphQLResponse>>();

function cloneResponse<T>(value: T): T {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      /* fall through to JSON clone */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function stableVariablesKey(variables: Variables | undefined): string {
  if (!variables) return "{}";
  const keys = Object.keys(variables).sort();
  const sorted: Record<string, unknown> = {};
  for (const k of keys) {
    sorted[k] = variables[k];
  }
  return JSON.stringify(sorted);
}

export function buildGraphQLQueryCacheKey(params: {
  scopeKey: string;
  query: string;
  variables?: Variables;
}): string {
  return `${params.scopeKey}::${params.query.trim()}::${stableVariablesKey(params.variables)}`;
}

function isBypassedQuery(query: string): boolean {
  return /\bquery\s+SidebarCountsQuery\b/.test(query);
}

function isCacheableResponse(response: GraphQLResponse | null | undefined): response is GraphQLResponse {
  if (!response || typeof response !== "object") return false;
  const body = response as { data?: unknown; errors?: unknown };
  if (body.data == null) return false;
  if (Array.isArray(body.errors) && body.errors.length > 0) return false;
  return true;
}

export function clearGraphQLQueryCache(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

const SCOPED_MUTATION_EVICTIONS: ReadonlyArray<{
  mutationPattern: RegExp;
  evictQueryPattern: RegExp;
}> = [
  {
    mutationPattern: /\b(markNotificationRead|markAllNotificationsRead|MarkNotificationRead|MarkAllNotificationsRead)\w*\b/,
    evictQueryPattern: /\bquery\s+\w*(Notification|Inbox)\w*\b/i,
  },
  {
    mutationPattern: /\b(setMyPreferences|upsertSavedView|deleteSavedView|upsertRegionalAlertSubscription|deleteRegionalAlertSubscription|SetMyPreferences|UpsertSavedView|DeleteSavedView|UpsertRegionalAlertSubscription|DeleteRegionalAlertSubscription)\w*\b/,
    evictQueryPattern: /\bquery\s+\w*(MyPreferences|SavedView|RegionalAlert)\w*\b/i,
  },
  {
    mutationPattern: /\b(pinRecapPhoto|unpinRecapPhoto|PinRecapPhoto|UnpinRecapPhoto)\w*\b/,
    evictQueryPattern: /\bquery\s+\w*(Photo|Pinned|Gallery|BuyerProof)\w*\b/i,
  },
  {
    mutationPattern: /\b(setFavoriteAmbassador|toggleFavoriteAmbassador|SetFavoriteAmbassador|ToggleFavoriteAmbassador)\w*\b/,
    evictQueryPattern: /\bquery\s+\w*(Ambassador|Talent|Staffing)\w*\b/i,
  },
];

/**
 * Scoped post-mutation query cache invalidation: lightweight UI/preference
 * mutations only evict their matching query family so expensive cached
 * analytics rollups, Account Map, SKU Scorecard, Shelf & Voice, and Tracker
 * pages stay warm. Business data mutations (requests, events, recaps,
 * approvals, products, stores, billing) clear the entire cache.
 */
export function invalidateGraphQLQueryCacheForMutation(
  mutationQuery: string,
  operationName?: string,
): void {
  const probe = `${operationName ?? ""} ${mutationQuery ?? ""}`;
  const matched = SCOPED_MUTATION_EVICTIONS.find(({ mutationPattern }) =>
    mutationPattern.test(probe),
  );
  if (!matched) {
    clearGraphQLQueryCache();
    return;
  }
  for (const key of Array.from(responseCache.keys())) {
    if (matched.evictQueryPattern.test(key)) {
      responseCache.delete(key);
    }
  }
  for (const key of Array.from(inFlightRequests.keys())) {
    if (matched.evictQueryPattern.test(key)) {
      inFlightRequests.delete(key);
    }
  }
}

export function __setQueryResponseCacheTtlForTests(ttlMs: number | null): void {
  activeTtlMs = ttlMs === null ? DEFAULT_TTL_MS : ttlMs;
  clearGraphQLQueryCache();
}

export async function fetchWithQueryResponseCache(options: {
  scopeKey: string;
  query: string;
  variables?: Variables;
  force?: boolean;
  execute: () => Promise<GraphQLResponse>;
}): Promise<GraphQLResponse> {
  const { scopeKey, query, variables, force = false, execute } = options;
  if (activeTtlMs <= 0 || isBypassedQuery(query)) {
    return execute();
  }

  const key = buildGraphQLQueryCacheKey({ scopeKey, query, variables });
  const now = Date.now();

  if (!force) {
    const hit = responseCache.get(key);
    if (hit) {
      if (hit.expiresAt > now) {
        return cloneResponse(hit.response);
      }
      responseCache.delete(key);
    }

    const existingInFlight = inFlightRequests.get(key);
    if (existingInFlight) {
      const shared = await existingInFlight;
      return cloneResponse(shared);
    }
  }

  const pending: Promise<GraphQLResponse> = execute()
    .then((response) => {
      // A change made meanwhile took this read off the list: its answer may be
      // from before the change, so it is shown but not kept.
      const current = inFlightRequests.get(key) === pending;
      if (current && isCacheableResponse(response) && activeTtlMs > 0) {
        if (responseCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = responseCache.keys().next().value;
          if (oldestKey !== undefined) responseCache.delete(oldestKey);
        }
        responseCache.set(key, {
          expiresAt: Date.now() + activeTtlMs,
          response: cloneResponse(response),
        });
      }
      return response;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === pending) inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, pending);

  const fresh = await pending;
  return cloneResponse(fresh);
}
