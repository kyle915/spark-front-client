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
import { PilotQueriesBuyerReportPageQuery } from "@/api/queries/PilotQueriesBuyerReportPageQuery";
import { PilotQueriesRetailerPosPageQuery } from "@/api/queries/PilotQueriesRetailerPosPageQuery";
import { PilotQueriesDemoCostsPageQuery } from "@/api/queries/PilotQueriesDemoCostsPageQuery";
import { PitchDeckQueriesPhotoWallQuery } from "@/api/queries/PitchDeckQueries";
import { EventPnlQuery } from "@/api/queries/EventPnlQuery";
import { ReceiptCampaignAnalyticsQuery } from "@/api/queries/ClientRebatesQueries";
import { EventTypeQuery } from "@/api/queries/EventTypeQuery";
import { TenantCheckinCodeQuery } from "@/api/queries/TenantCheckinCodeQuery";
import { WalkupShiftsQuery } from "@/api/queries/WalkupShiftsQuery";
import { ReceiptCampaignsQuery } from "@/api/queries/ReceiptCampaignsQuery";
import { UsersQuery } from "@/api/queries/UsersQuery";
import { ComplianceDocumentsQueueQuery } from "@/api/queries/ComplianceDocumentsQueries";
import { ClientsQuery } from "@/api/queries/ClientsQuery";
import { AdminClientDirectoryQuery } from "@/api/queries/AdminClientDirectoryQuery";
import {
  resolveBuyerReportPeriod,
  resolvePilotPeriod,
  type PilotRangeKey,
} from "@/pilot/pilotPeriodFilter";
import {
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import { useAuthStore } from "@/store/authStore";
import { addDaysIso, opsTodayIso } from "@/utils/venueDay";
import { INBOX_PAGE_SIZE } from "@/components/pages/inbox/inboxListFilters";
import { PEOPLE_PAGE_SIZE } from "@/components/pages/people/peopleListFilters";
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
  clientApprovalsQueueVariables,
  clientDashboardRollupVariables,
  complianceQueueDefaultVariables,
  fieldSamplingEventTypesVariables,
  localYmd,
  programPerformanceStageVariables,
  programReportsConversionVariables,
  programReportsRollupVariables,
  rebatesAnalyticsDefaultVariables,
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

const VALID_PILOT_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);
const VALID_DEMO_COST_GROUPS = new Set([
  "store",
  "program",
  "provider",
  "month",
]);

function resolvePilotPrefetchPeriod(
  urlParams: URLSearchParams,
  resolve = resolvePilotPeriod,
): {
  periodStart: string | null;
  periodEnd: string | null;
} {
  const raw = (urlParams.get("range") || urlParams.get("period") || "")
    .trim()
    .toLowerCase();
  let range: PilotRangeKey | null = null;
  if (VALID_PILOT_RANGES.has(raw as PilotRangeKey)) {
    range = raw as PilotRangeKey;
  } else if (raw === "30") {
    range = "30d";
  } else if (raw === "90") {
    range = "90d";
  }
  if (!range) {
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      const mapped = periodToPilotPeriodKey(storedPeriod, "90d");
      range = mapped === "180d" ? "90d" : mapped;
    } else {
      range = "all";
    }
  }
  return resolve(
    range,
    urlParams.get("from") ?? "",
    urlParams.get("to") ?? "",
  );
}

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
    const pathname =
      typeof window !== "undefined" ? window.location.pathname : "";
    const onClientHome = pathname.startsWith("/client-dashboard");
    const onRequests = pathname.startsWith("/requests");
    const onRecaps = pathname.startsWith("/recaps");
    const onApprovals = pathname.startsWith("/approvals") || pathname.startsWith("/my-approvals");

    if (!onRecaps) {
      warmRecapsListForTenant(environment, tenantId, isClient);
    }

    // Exact default Master Tracker / My Requests variables (guaranteed cache hit).
    if (!onRequests) {
      void fetchQuery(
        environment,
        TrackerListQuery,
        trackerDefaultPrefetchVariables(tenantId),
      )
        .toPromise()
        .catch(() => {});
    }

    if (isClient) {
      // Skip prefetching queries already owned by Client Home so we never race
      // duplicate `currentBreakdown` (30d vs YTD/90d) or `tenantRequestsRollup`.
      if (!onClientHome) {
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
            readCurrentTerritoryFilterArgs(true),
          ),
        )
          .toPromise()
          .catch(() => {});
      }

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
    } else if (!onApprovals) {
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
  const queryIndex = rawPath.indexOf("?");
  const queryStr =
    queryIndex >= 0 ? rawPath.slice(queryIndex + 1).split("#", 1)[0] : "";
  const urlParams = new URLSearchParams(queryStr);
  const path = rawPath.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  const isClient = Boolean(opts?.isClient);
  const intentKey = `${tenantId}:${isClient ? "client" : "admin"}:${path}${queryStr ? `?${queryStr}` : ""}`;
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

  if (path === "/my-approvals") {
    void fetchQuery(
      environment,
      RequestsQuery,
      clientApprovalsQueueVariables(
        tenantId,
        readCurrentTerritoryFilterArgs(isClient),
      ),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/recaps/list") {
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
    return;
  }

  if (path === "/buyer-report") {
    const { periodStart, periodEnd } = resolvePilotPrefetchPeriod(
      urlParams,
      resolveBuyerReportPeriod,
    );
    void fetchQuery(environment, PilotQueriesBuyerReportPageQuery, {
      periodStart,
      periodEnd,
      retailerFilter: urlParams.get("retailer") || null,
      marketFilter: urlParams.get("market") || null,
      providerUuid: null,
      ...readCurrentTerritoryFilterArgs(isClient),
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/retailer-pos") {
    const { periodStart, periodEnd } = resolvePilotPrefetchPeriod(urlParams);
    void fetchQuery(environment, PilotQueriesRetailerPosPageQuery, {
      periodStart,
      periodEnd,
      contributionPerUnit: null,
      ...readCurrentTerritoryFilterArgs(isClient),
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/demo-costs") {
    const { periodStart, periodEnd } = resolvePilotPrefetchPeriod(urlParams);
    const rawGroupBy = urlParams.get("groupBy") ?? "";
    const groupBy = VALID_DEMO_COST_GROUPS.has(rawGroupBy) ? rawGroupBy : "store";
    void fetchQuery(environment, PilotQueriesDemoCostsPageQuery, {
      groupBy,
      periodStart,
      periodEnd,
      providerUuid: null,
      ...readCurrentTerritoryFilterArgs(isClient),
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/photo-wall") {
    void fetchQuery(environment, PitchDeckQueriesPhotoWallQuery, {
      startDate: null,
      endDate: null,
      retailer: urlParams.get("retailer") || null,
      market: urlParams.get("market") || null,
      sku: null,
      category: null,
      search: null,
      pinnedOnly: urlParams.get("pinned") === "1",
      first: 60,
      offset: 0,
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/pnl" && !isClient) {
    const now = new Date();
    const storedPeriod = useReportingPeriodStore.getState().period;
    const endDate = localYmd(now);
    let startDate: string;
    if (storedPeriod === "ytd") {
      startDate = `${now.getFullYear()}-01-01`;
    } else {
      const days = storedPeriod === "90d" || storedPeriod === "180d" ? 89 : 29;
      const start = new Date(now);
      start.setDate(start.getDate() - days);
      startDate = localYmd(start);
    }
    void fetchQuery(environment, EventPnlQuery, {
      tenantId,
      startDate,
      endDate,
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/reports/rebates") {
    const rawRange = (urlParams.get("range") || "").trim().toLowerCase();
    const rawPeriod = (urlParams.get("period") || "").trim().toLowerCase();
    const isExplicitRebateRange = (v: string) =>
      VALID_PILOT_RANGES.has(v as PilotRangeKey) || v === "30" || v === "90";
    const explicitRange = isExplicitRebateRange(rawRange)
      ? rawRange
      : isExplicitRebateRange(rawPeriod)
        ? rawPeriod
        : null;
    const effectiveRange =
      explicitRange ?? useReportingPeriodStore.getState().period ?? "90d";
    void fetchQuery(
      environment,
      ReceiptCampaignAnalyticsQuery,
      rebatesAnalyticsDefaultVariables(
        String(tenantId),
        effectiveRange,
        urlParams.get("from") ?? "",
        urlParams.get("to") ?? "",
        urlParams.get("campaign") || null,
      ),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/field-sampling-report") {
    void fetchQuery(
      environment,
      EventTypeQuery,
      fieldSamplingEventTypesVariables(String(tenantId)),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/walkups" && !isClient) {
    void fetchQuery(environment, TenantCheckinCodeQuery, {
      userUuid: useAuthStore.getState().user?.uuid ?? null,
    })
      .toPromise()
      .catch(() => {});
    void fetchQuery(environment, WalkupShiftsQuery, { status: null })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/receipts" && !isClient) {
    void fetchQuery(environment, ReceiptCampaignsQuery, {
      filters: { tenantId },
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/people") {
    void fetchQuery(environment, UsersQuery, {
      filters: { tenantId },
      first: PEOPLE_PAGE_SIZE,
    })
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/people/compliance" && !isClient) {
    void fetchQuery(
      environment,
      ComplianceDocumentsQueueQuery,
      complianceQueueDefaultVariables(),
    )
      .toPromise()
      .catch(() => {});
    return;
  }

  if (path === "/clients" && !isClient) {
    void fetchQuery(environment, ClientsQuery, { filters: {}, first: 500 })
      .toPromise()
      .catch(() => {});
    void fetchQuery(environment, AdminClientDirectoryQuery, {})
      .toPromise()
      .catch(() => {});
  }
}
