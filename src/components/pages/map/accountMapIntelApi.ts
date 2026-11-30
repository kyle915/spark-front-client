import { commitMutation, fetchQuery } from "relay-runtime";
import type { GraphQLTaggedNode, MutationParameters } from "relay-runtime";
import environment from "@/api/relay/environment";
import { AccountMapPlaceIntelQuery } from "@/api/queries/AccountMapPlaceIntelQuery";
import type { AccountMapPlaceIntelQuery as AccountMapPlaceIntelQueryType } from "@api/queries/__generated__/AccountMapPlaceIntelQuery.graphql";
import { StoreProfileQuery } from "@/api/queries/StoreProfileQuery";
import type { StoreProfileQuery as StoreProfileQueryType } from "@api/queries/__generated__/StoreProfileQuery.graphql";
import { AccountMapNearbyProspectsQuery } from "@/api/queries/AccountMapNearbyProspectsQuery";
import type { AccountMapNearbyProspectsQuery as AccountMapNearbyProspectsQueryType } from "@api/queries/__generated__/AccountMapNearbyProspectsQuery.graphql";
import { RepairAccountMapPinsMutation } from "@/api/mutations/RepairAccountMapPinsMutation";
import type { RepairAccountMapPinsMutation as RepairAccountMapPinsMutationType } from "@api/mutations/__generated__/RepairAccountMapPinsMutation.graphql";
import { AccountMapOptimizeRouteMutation } from "@/api/mutations/AccountMapOptimizeRouteMutation";
import type { AccountMapOptimizeRouteMutation as AccountMapOptimizeRouteMutationType } from "@api/mutations/__generated__/AccountMapOptimizeRouteMutation.graphql";
import { AccountMapParseQueryMutation } from "@/api/mutations/AccountMapParseQueryMutation";
import type { AccountMapParseQueryMutation as AccountMapParseQueryMutationType } from "@api/mutations/__generated__/AccountMapParseQueryMutation.graphql";
import { CleanAccountListUploadMutation } from "@/api/mutations/CleanAccountListUploadMutation";
import type { CleanAccountListUploadMutation as CleanAccountListUploadMutationType } from "@api/mutations/__generated__/CleanAccountListUploadMutation.graphql";
import type { ListInput } from "./accountStores";

function mutate<T extends MutationParameters>(
  mutation: GraphQLTaggedNode,
  variables: T["variables"],
): Promise<T["response"]> {
  return new Promise((resolve, reject) => {
    commitMutation<T>(environment, {
      mutation,
      variables,
      onCompleted: (response, errors) => {
        if (errors && errors.length > 0) {
          reject(new Error(errors[0]?.message ?? "Request failed."));
        } else {
          resolve(response);
        }
      },
      onError: reject,
    });
  });
}

export type PlaceIntel = AccountMapPlaceIntelQueryType["response"]["accountMapPlaceIntel"];
export type ProspectPin =
  AccountMapNearbyProspectsQueryType["response"]["accountMapNearbyProspects"][number];
export type OptimizedRoute =
  AccountMapOptimizeRouteMutationType["response"]["accountMapOptimizeRoute"];
export type ParsedAiQuery =
  AccountMapParseQueryMutationType["response"]["accountMapParseQuery"];
export type CleanedUploadResult =
  CleanAccountListUploadMutationType["response"]["cleanAccountListUpload"];

const placeIntelMemo: Record<string, PlaceIntel> = {};

export type StorePinKpis = {
  visits: number;
  upcoming: number;
  approvedRecaps: number;
  consumers: number;
  unitsSold: number;
  conversion: number | null;
};

const storePinKpisMemo: Record<string, StorePinKpis> = {};

export async function fetchStorePinKpis(params: {
  tenantId: string;
  storeKey: string;
  isClient: boolean;
}): Promise<StorePinKpis | null> {
  const cacheKey = `${params.tenantId}|${params.storeKey}|${params.isClient ? "1" : "0"}`;
  if (storePinKpisMemo[cacheKey]) {
    return storePinKpisMemo[cacheKey];
  }
  try {
    const res = await fetchQuery<StoreProfileQueryType>(
      environment,
      StoreProfileQuery,
      {
        tenantId: params.tenantId,
        storeKey: params.storeKey,
        isClient: params.isClient,
      },
      { fetchPolicy: "store-or-network" },
    ).toPromise();
    const t = res?.storeProfile?.totals;
    if (!t) return null;
    const out: StorePinKpis = {
      visits: t.visits,
      upcoming: t.upcoming,
      approvedRecaps: t.approvedRecaps,
      consumers: t.consumers,
      unitsSold: t.unitsSold,
      conversion: t.conversion ?? null,
    };
    storePinKpisMemo[cacheKey] = out;
    return out;
  } catch {
    return null;
  }
}

export async function fetchPlaceIntel(params: {
  tenantId: string | null;
  storeKey: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}): Promise<PlaceIntel | null> {
  const cacheKey = `${params.tenantId ?? ""}|${params.storeKey}|${params.lat.toFixed(4)}|${params.lng.toFixed(4)}`;
  if (placeIntelMemo[cacheKey]) {
    return placeIntelMemo[cacheKey];
  }
  try {
    const res = await fetchQuery<AccountMapPlaceIntelQueryType>(
      environment,
      AccountMapPlaceIntelQuery,
      params,
      { fetchPolicy: "store-or-network" },
    ).toPromise();
    const intel = res?.accountMapPlaceIntel ?? null;
    if (intel) placeIntelMemo[cacheKey] = intel;
    return intel;
  } catch {
    return null;
  }
}

export async function fetchNearbyProspects(params: {
  tenantId: string | null;
  lat: number;
  lng: number;
  radiusMiles?: number;
  category?: string;
}): Promise<ReadonlyArray<ProspectPin>> {
  try {
    const res = await fetchQuery<AccountMapNearbyProspectsQueryType>(
      environment,
      AccountMapNearbyProspectsQuery,
      {
        tenantId: params.tenantId,
        lat: params.lat,
        lng: params.lng,
        radiusMiles: params.radiusMiles ?? 8,
        category: params.category ?? "all",
      },
      { fetchPolicy: "store-or-network" },
    ).toPromise();
    return res?.accountMapNearbyProspects ?? [];
  } catch {
    return [];
  }
}

export type AccountMapPinRepairResult = {
  repaired: number;
  remaining: number;
  lookupAvailable: boolean;
};

export async function repairAccountMapPins(
  tenantId: string | null,
  limit = 25,
): Promise<AccountMapPinRepairResult> {
  try {
    const res = await mutate<RepairAccountMapPinsMutationType>(
      RepairAccountMapPinsMutation,
      { tenantId, limit },
    );
    return res.repairAccountMapPins;
  } catch {
    return { repaired: 0, remaining: 0, lookupAvailable: false };
  }
}

export async function runAccountMapPinRepair(options: {
  tenantId: string | null;
  limit?: number;
  maxPasses?: number;
  isActive?: () => boolean;
  repairFn?: (
    tenantId: string | null,
    limit: number,
  ) => Promise<AccountMapPinRepairResult>;
  onRepaired: () => void;
}): Promise<boolean> {
  const {
    tenantId,
    limit = 25,
    maxPasses = 3,
    isActive = () => true,
    repairFn = repairAccountMapPins,
    onRepaired,
  } = options;
  let anyRepaired = false;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    const res = await repairFn(tenantId, limit);
    if (!isActive()) return false;
    if (res.repaired > 0) anyRepaired = true;
    if (!res.lookupAvailable || res.remaining === 0 || res.repaired === 0) {
      break;
    }
  }
  if (isActive() && anyRepaired) {
    onRepaired();
    return true;
  }
  return false;
}

export async function optimizeAccountMapRoute(
  stops: ReadonlyArray<{ key: string; name: string; lat: number; lng: number }>,
  optimizeOrder = true,
): Promise<OptimizedRoute> {
  const res = await mutate<AccountMapOptimizeRouteMutationType>(
    AccountMapOptimizeRouteMutation,
    {
      stops: stops.map((s) => ({
        key: s.key,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
      })),
      optimizeOrder,
    },
  );
  return res.accountMapOptimizeRoute;
}

export async function parseAccountMapNaturalQuery(
  query: string,
  tenantId: string | null,
): Promise<ParsedAiQuery> {
  const res = await mutate<AccountMapParseQueryMutationType>(
    AccountMapParseQueryMutation,
    { query, tenantId },
  );
  return res.accountMapParseQuery;
}

export async function cleanAccountListBeforeUpload(
  tenantId: string,
  rows: ReadonlyArray<ListInput>,
): Promise<CleanedUploadResult> {
  const res = await mutate<CleanAccountListUploadMutationType>(
    CleanAccountListUploadMutation,
    {
      tenantId,
      accounts: rows.map((r) => ({
        name: r.name,
        address: r.address,
        city: r.city,
        state: r.state,
        zip: r.zip,
        chain: r.chain,
        notes: r.notes,
        lat: r.lat,
        lng: r.lng,
      })),
    },
  );
  return res.cleanAccountListUpload;
}

export function buildStreetViewStaticUrl(params: {
  apiKey: string | undefined;
  lat: number;
  lng: number;
  panoId?: string | null;
  heading?: number | null;
  width?: number;
  height?: number;
}): string | null {
  if (!params.apiKey) return null;
  const w = params.width ?? 520;
  const h = params.height ?? 200;
  const qs = new URLSearchParams({
    size: `${w}x${h}`,
    fov: "80",
    pitch: "4",
    source: "outdoor",
    return_error_code: "true",
    key: params.apiKey,
  });
  if (params.panoId) {
    qs.set("pano", params.panoId);
  } else {
    qs.set("location", `${params.lat},${params.lng}`);
  }
  if (typeof params.heading === "number" && Number.isFinite(params.heading)) {
    qs.set("heading", String(Math.round(params.heading)));
  }
  return `https://maps.googleapis.com/maps/api/streetview?${qs.toString()}`;
}

export function multiStopDirectionsUrl(
  stops: ReadonlyArray<{ lat: number; lng: number }>,
): string | null {
  if (stops.length < 2) return null;
  const origin = `${stops[0].lat},${stops[0].lng}`;
  const destination = `${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}`;
  const qs = new URLSearchParams({
    api: "1",
    origin,
    destination,
    travelmode: "driving",
  });
  if (stops.length > 2) {
    qs.set(
      "waypoints",
      stops
        .slice(1, -1)
        .map((s) => `${s.lat},${s.lng}`)
        .join("|"),
    );
  }
  return `https://www.google.com/maps/dir/?${qs.toString()}`;
}
