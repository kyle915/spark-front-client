import { useEffect, useState } from "react";
import { fetchQuery, useRelayEnvironment } from "react-relay/hooks";
import { AccountMapQuery } from "@/api/queries/AccountMapQuery";
import type { AccountMapQuery as AccountMapQueryType } from "@/api/queries/__generated__/AccountMapQuery.graphql";
import { isPlottable } from "@/shared/map/mapFit";

export interface PlanAccountStore {
  key: string;
  name: string;
  retailerName: string;
  address: string;
  city: string;
  stateCode: string;
  lat: number | null;
  lng: number | null;
  visitCount: number;
}

interface CachedResult {
  stores: PlanAccountStore[];
  retailerSuggestions: string[];
  stateSuggestions: string[];
}

const FALLBACK_STATE_SUGGESTIONS = [
  "CA",
  "TX",
  "FL",
  "NY",
  "IL",
  "CO",
  "AZ",
  "WA",
];

const cache = new Map<string, CachedResult>();

function buildStores(
  rawPins: AccountMapQueryType["response"]["accountMapPins"],
): CachedResult {
  const byKey = new Map<string, PlanAccountStore>();
  const retailerCounts = new Map<string, number>();
  const stateCounts = new Map<string, number>();

  for (const pin of rawPins ?? []) {
    if (!pin) continue;
    const name = (pin.name || pin.retailerName || "").trim();
    const address = (pin.address || "").trim();
    if (!name && !address) continue;

    const retailerName = (pin.retailerName || name).trim();
    const city = (pin.locationName || "").trim();
    const stateCode = (pin.stateCode || "").trim().toUpperCase().slice(0, 2);
    const dedupeKey = (
      pin.storeKey ||
      `${name.toLowerCase()}|${address.toLowerCase()}`
    ).trim();

    if (retailerName) {
      retailerCounts.set(
        retailerName,
        (retailerCounts.get(retailerName) ?? 0) + 1,
      );
    }
    if (/^[A-Z]{2}$/.test(stateCode)) {
      stateCounts.set(stateCode, (stateCounts.get(stateCode) ?? 0) + 1);
    }

    const lat =
      typeof pin.lat === "number" &&
      typeof pin.lng === "number" &&
      isPlottable(pin.lat, pin.lng)
        ? pin.lat
        : null;
    const lng = lat !== null ? (pin.lng as number) : null;

    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, {
        key: dedupeKey,
        name: name || address,
        retailerName,
        address,
        city,
        stateCode,
        lat,
        lng,
        visitCount: pin.visitCount ?? 0,
      });
    } else if (existing.lat === null && lat !== null) {
      existing.lat = lat;
      existing.lng = lng;
    }
  }

  const stores = Array.from(byKey.values()).sort((a, b) => {
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    return a.name.localeCompare(b.name);
  });

  const retailerSuggestions = Array.from(retailerCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 14)
    .map(([label]) => label);

  const stateSuggestions =
    stateCounts.size > 0
      ? Array.from(stateCounts.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 12)
          .map(([code]) => code)
      : [...FALLBACK_STATE_SUGGESTIONS];

  return { stores, retailerSuggestions, stateSuggestions };
}

/**
 * Lazily fetches Account Map stores for Plans pickers (never suspends parent).
 * Cached in memory per tenantId so opening Create/Edit/Add drawers stays snappy.
 */
export function usePlanAccountStores(
  tenantId: string | null,
  enabled: boolean,
): {
  stores: PlanAccountStore[];
  retailerSuggestions: string[];
  stateSuggestions: string[];
  loading: boolean;
} {
  const environment = useRelayEnvironment();
  const cacheKey = tenantId ?? "__default__";
  const cached = cache.get(cacheKey);
  const [result, setResult] = useState<CachedResult>(
    () =>
      cached ?? {
        stores: [],
        retailerSuggestions: [],
        stateSuggestions: [...FALLBACK_STATE_SUGGESTIONS],
      },
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const hit = cache.get(cacheKey);
    if (hit) {
      setResult(hit);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchQuery<AccountMapQueryType>(
      environment,
      AccountMapQuery,
      {
        tenantId: tenantId || null,
        first: 500,
        offset: 0,
      },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((data) => {
        if (cancelled) return;
        const built = buildStores(data?.accountMapPins ?? []);
        cache.set(cacheKey, built);
        setResult(built);
      })
      .catch(() => {
        // Store picker is an enhancement; manual entry still works cleanly.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, enabled, environment, tenantId]);

  return {
    stores: result.stores,
    retailerSuggestions: result.retailerSuggestions,
    stateSuggestions: result.stateSuggestions,
    loading,
  };
}
