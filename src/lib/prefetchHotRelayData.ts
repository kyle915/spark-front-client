/**
 * Idle & pointer-intent Relay data warmup after auth + tenant are known.
 * Loaded dynamically via `import("@/lib/prefetchHotRelayData")` so none of
 * these Relay query ASTs sit in the cold-boot entry chunk.
 */
import { fetchQuery } from "relay-runtime";
import type { Environment } from "relay-runtime";
import { TrackerListQuery } from "@/api/queries/TrackerListQuery";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { ApprovalsListQuery } from "@/api/queries/ApprovalsListQuery";
import { AccountMapQuery } from "@/api/queries/AccountMapQuery";
import { TenantRequestsRollupQuery } from "@/api/queries/TenantRequestsRollupQuery";
import { TenantConversionKpisQuery } from "@/api/queries/TenantConversionKpisQuery";
import { ProgramPerformanceStageQuery } from "@/api/queries/ProgramPerformanceStageQuery";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import { ShelfVoiceHubQuery } from "@/api/queries/ShelfVoiceHubQuery";
import { TenantCompetitorMentionsQuery } from "@/api/queries/TenantCompetitorMentionsQuery";
import { EventsQuery } from "@/api/queries/EventsQuery";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import { MissingRecapEventsQuery } from "@/api/queries/MissingRecapEventsQuery";
import { CustomRecapTemplateBuilderQuery } from "@/api/queries/CustomRecapTemplateBuilderQuery";
import { RoiPacingPageQuery } from "@/api/queries/RoiPacingQueries";
import { addDaysIso, opsTodayIso } from "@/utils/venueDay";
import { INBOX_PAGE_SIZE } from "@/components/pages/inbox/inboxListFilters";
import { accountMapPageSize } from "@/components/pages/map/accountMapPages";
import { readCurrentTerritoryFilterArgs } from "@/store/territoryStore";
import {
  fetchUnifiedRecapsPage,
  unifiedRecapsPageVariables,
} from "@/recap/unifiedRecapsFetch";
import {
  readCachedRecapListKinds,
  writeCachedRecapListKinds,
} from "@/recap/recapListKindsCache";
import {
  approvalsDecidedPrefetchVariables,
  approvalsQueuePrefetchVariables,
  clientDashboardRollupVariables,
  programPerformanceStageVariables,
  programReportsConversionVariables,
  programReportsRollupVariables,
  recapsListDefaultServerFilters,
  shelfVoiceCompetitorVariables,
  shelfVoiceDefaultVariables,
  skuScorecardDefaultVariables,
  trackerDefaultPrefetchVariables,
} from "./hotPrefetchVariables";
import {
  getWarmedHotRelayKey,
  hasWarmedIntentKey,
  markWarmedIntentKey,
  resetHotRelayDataPrefetch,
  setWarmedHotRelayKey,
} from "./hotRelayPrefetchState";

export { resetHotRelayDataPrefetch };

function warmRecapsListForTenant(
  environment: Environment,
  tenantId: string,
  isClient = true,
): void {
  const filters = recapsListDefaultServerFilters(tenantId, isClient);
  const page = unifiedRecapsPageVariables(null);
  const cached = readCachedRecapListKinds(tenantId);

  const triggerPageFetch = (hasLegacy: boolean, hasCustom: boolean) => {
    const fetchLegacy = hasLegacy || (!hasLegacy && !hasCustom);
    const fetchCustom = hasCustom || (!hasLegacy && !hasCustom);
    void fetchUnifiedRecapsPage(environment, {
      fetchLegacy,
      fetchCustom,
      legacyVariables: {
        ...page.legacy,
        q: null,
        filters,
      },
      customVariables: {
        ...page.custom,
        q: null,
        filters: { ...filters, needsStoreMap: null },
      },
    }).catch(() => {});
  };

  if (cached) {
    // Zero-waterfall T=0ms warmup from cached tenant kinds, plus background revalidate.
    triggerPageFetch(cached.hasLegacy, cached.hasCustom);
  }

  void fetchQuery<RecapListKindsQueryType>(
    environment,
    RecapListKindsQuery,
    { tenantId },
  )
    .toPromise()
    .then((data) => {
      const kinds = data?.recapListKinds;
      if (kinds) {
        writeCachedRecapListKinds(tenantId, kinds);
      }
      const hasLegacy = Boolean(kinds?.hasLegacy);
      const hasCustom = Boolean(kinds?.hasCustom);
      if (
        !cached ||
        (hasLegacy && !cached.hasLegacy) ||
        (hasCustom && !cached.hasCustom)
      ) {
        triggerPageFetch(hasLegacy, hasCustom);
      }
    })
    .catch(() => {});
}

export function prefetchHotRelayData(
  environment: Environment,
  tenantId: string | null | undefined,
  opts?: { isClient?: boolean },
): void {
  if (!tenantId) return;
  const isClient = Boolean(opts?.isClient);
  const key = `${tenantId}:${isClient ? "client" : "admin"}`;
  if (getWarmedHotRelayKey() === key) return;
  setWarmedHotRelayKey(key);

  const warm = () => {
    warmRecapsListForTenant(environment, tenantId, isClient);

    // Exact default Master Tracker / My Requests variables (guaranteed cache hit).
    void fetchQuery(
      environment,
      TrackerListQuery,
      trackerDefaultPrefetchVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});

    if (isClient) {
      // Client Home 30-day schedule rollup + Program Reports 90-day rollups.
      void fetchQuery(
        environment,
        TenantRequestsRollupQuery,
        clientDashboardRollupVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});

      void fetchQuery(
        environment,
        TenantRequestsRollupQuery,
        programReportsRollupVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});

      void fetchQuery(
        environment,
        TenantConversionKpisQuery,
        programReportsConversionVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});

      void fetchQuery(
        environment,
        ProgramPerformanceStageQuery,
        programPerformanceStageVariables(
          String(tenantId),
          30,
          readCurrentTerritoryFilterArgs(true),
        ),
      )
        .toPromise()
        .catch(() => {});

      void fetchQuery(
        environment,
        TenantSkuScorecardQuery,
        skuScorecardDefaultVariables(
          String(tenantId),
          readCurrentTerritoryFilterArgs(true),
        ),
      )
        .toPromise()
        .catch(() => {});
    } else {
      // Admin Approvals queue + recently decided (exact variable match).
      void fetchQuery(
        environment,
        ApprovalsListQuery,
        approvalsQueuePrefetchVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});

      void fetchQuery(
        environment,
        ApprovalsListQuery,
        approvalsDecidedPrefetchVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});
    }
  };

  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    window.requestIdleCallback(warm, { timeout: 5000 });
  } else {
    setTimeout(warm, 2000);
  }
}

/**
 * Immediate Relay data warmup triggered on sidebar pointer-enter / focus,
 * before the 2–5s idle timer has fired (or right after a workspace switch).
 */
export function prefetchRouteDataOnIntent(
  environment: Environment,
  tenantId: string | null | undefined,
  rawPath: string | null | undefined,
  opts?: { isClient?: boolean },
): void {
  if (!tenantId || !rawPath) return;
  if (typeof navigator !== "undefined") {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (conn?.saveData) return;
  }
  const path = rawPath.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  const isClient = Boolean(opts?.isClient);
  const intentKey = `${tenantId}:${isClient ? "client" : "admin"}:${path}`;
  if (hasWarmedIntentKey(intentKey)) return;
  markWarmedIntentKey(intentKey);

  if (path === "/requests/list") {
    void fetchQuery(
      environment,
      TrackerListQuery,
      trackerDefaultPrefetchVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/approvals") {
    void fetchQuery(
      environment,
      ApprovalsListQuery,
      approvalsQueuePrefetchVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    void fetchQuery(
      environment,
      ApprovalsListQuery,
      approvalsDecidedPrefetchVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/recaps/list" || path === "/my-approvals") {
    warmRecapsListForTenant(environment, tenantId, isClient);
    return;
  }

  if (path === "/client-dashboard") {
    void fetchQuery(
      environment,
      TenantRequestsRollupQuery,
      clientDashboardRollupVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    void fetchQuery(
      environment,
      ProgramPerformanceStageQuery,
      programPerformanceStageVariables(
        String(tenantId),
        30,
        readCurrentTerritoryFilterArgs(isClient),
      ),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/reports") {
    void fetchQuery(
      environment,
      TenantRequestsRollupQuery,
      programReportsRollupVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    void fetchQuery(
      environment,
      TenantConversionKpisQuery,
      programReportsConversionVariables(tenantId),
    )
      .toPromise()
      .catch(() => {});
    // Also warm adjacent SKU Scorecard & Shelf & Voice tabs slightly after Program
    // rollups start so clicking either tab inside Analytics resolves immediately.
    globalThis.setTimeout(() => {
      void fetchQuery(
        environment,
        TenantSkuScorecardQuery,
        skuScorecardDefaultVariables(
          String(tenantId),
          readCurrentTerritoryFilterArgs(isClient),
        ),
      )
        .toPromise()
        .catch(() => {});
      void fetchQuery(
        environment,
        ShelfVoiceHubQuery,
        {
          ...shelfVoiceDefaultVariables(String(tenantId)),
          ...readCurrentTerritoryFilterArgs(isClient),
        },
      )
        .toPromise()
        .catch(() => {});
    }, 350);
    return;
  }

  if (path === "/reports/sku-scorecard") {
    void fetchQuery(
      environment,
      TenantSkuScorecardQuery,
      skuScorecardDefaultVariables(
        String(tenantId),
        readCurrentTerritoryFilterArgs(isClient),
      ),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/shelf-voice") {
    void fetchQuery(
      environment,
      ShelfVoiceHubQuery,
      {
        ...shelfVoiceDefaultVariables(String(tenantId)),
        ...readCurrentTerritoryFilterArgs(isClient),
      },
    )
      .toPromise()
      .catch(() => {});
    void fetchQuery(
      environment,
      TenantCompetitorMentionsQuery,
      {
        ...shelfVoiceCompetitorVariables(String(tenantId)),
        ...readCurrentTerritoryFilterArgs(isClient),
      },
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/account-map" || path === "/map") {
    void fetchQuery(
      environment,
      AccountMapQuery,
      { first: accountMapPageSize(isClient), offset: 0, tenantId },
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/inbox") {
    const tArgs = readCurrentTerritoryFilterArgs(isClient);
    void fetchQuery(environment, RequestsQuery, {
      first: INBOX_PAGE_SIZE,
      filters: { tenantId, statusSlugs: ["pending", "queue"], ...tArgs },
    })
      .toPromise()
      .catch(() => {});
    void fetchQuery(environment, RequestsQuery, {
      first: INBOX_PAGE_SIZE,
      filters: { tenantId, statusSlug: "declined", dateSort: "desc", ...tArgs },
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/upcoming") {
    const today = opsTodayIso();
    const end = addDaysIso(today, 7);
    const tArgs = readCurrentTerritoryFilterArgs(isClient);
    void fetchQuery(environment, EventsQuery, {
      first: 500,
      filters: {
        tenantId,
        startDate: addDaysIso(today, -1),
        endDate: addDaysIso(end, 1),
      },
    })
      .toPromise()
      .catch(() => {});
    void fetchQuery(environment, RequestsQuery, {
      first: 500,
      filters: {
        tenantId,
        startDate: addDaysIso(today, -1),
        endDate: addDaysIso(end, 1),
        ...tArgs,
      },
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/plans") {
    void fetchQuery(environment, ActivationPlansQuery, {
      tenantId,
      first: 200,
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/recaps/missing" && !isClient) {
    void fetchQuery(environment, MissingRecapEventsQuery, {
      tenantId,
      lookbackDays: 30,
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/recaps/templates" && !isClient) {
    void fetchQuery(environment, CustomRecapTemplateBuilderQuery, {
      tenantId: String(tenantId),
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/roi-pacing") {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    void fetchQuery(environment, RoiPacingPageQuery, {
      month,
      groupBy: "retailer",
      sortBy: "units_per_dollar",
      ...readCurrentTerritoryFilterArgs(isClient),
    })
      .toPromise()
      .catch(() => {});
  }
}
