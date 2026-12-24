/**
 * Exact variable builders for idle Relay data prefetching.
 *
 * Relay's normalized store caches queries by exact variable equality — even a
 * small mismatch (`first: 100` vs `first: 300`, or `statusSlug` vs
 * `statusSlugs`) causes a 100% cache miss and a wasted backend round-trip.
 *
 * Kept Relay-free so unit tests verify exact alignment before Relay codegen.
 */

import { ACTIVE_STATUS_SLUGS } from "@/requests/masterTrackerFilters";
import { buildScorecardRange } from "@/components/pages/reports/skuScorecardHelpers";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import {
  resolvePilotPeriod,
  type PilotRangeKey,
} from "@/pilot/pilotPeriodFilter";
import {
  defaultRecapStatus,
  recapListServerFilters,
} from "@/recap/recapListFilters";

/** Must match `AWAITING_SLUGS` in SparkApprovals.tsx. */
export const APPROVALS_AWAITING_SLUGS = ["pending", "queue"] as const;

/** Must match `decidedVariables` in SparkApprovals.tsx. */
export const APPROVALS_DECIDED_SLUGS = ["approved", "declined"] as const;

/** Must match `TRACKER_PAGE_SIZE` in MasterTracker.tsx. */
export const TRACKER_DEFAULT_PAGE_SIZE = 50;

/** Local YYYY-MM-DD formatter matching SparkClientDashboard & SparkReports. */
export function localYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Exact initial queue variables for SparkApprovals (`ApprovalsInner`). */
export function approvalsQueuePrefetchVariables(tenantId: string) {
  return {
    first: 300,
    filters: { tenantId, statusSlugs: [...APPROVALS_AWAITING_SLUGS] },
  };
}

/** Exact initial recently-decided variables for SparkApprovals (`ApprovalsInner`). */
export function approvalsDecidedPrefetchVariables(tenantId: string) {
  return {
    first: 300,
    filters: { tenantId, statusSlugs: [...APPROVALS_DECIDED_SLUGS] },
  };
}

/** Exact initial variables for SparkClientApprovals (`ClientRequestApprovalsInner`). */
export function clientApprovalsQueueVariables(
  tenantId: string,
  territoryArgs?: { states?: string[]; chains?: string[] },
) {
  return {
    first: 300,
    filters: { tenantId, statusSlug: "pending", ...(territoryArgs ?? {}) },
  };
}

/** Exact initial variables for MasterTracker (`MasterTrackerInner`). */
export function trackerDefaultPrefetchVariables(tenantId: string) {
  return {
    first: TRACKER_DEFAULT_PAGE_SIZE,
    after: null as string | null,
    q: null as string | null,
    filters: {
      tenantId,
      rmmAsigned: null as string | null,
      statusSlugs: [...ACTIVE_STATUS_SLUGS],
      dateSort: "desc",
      schedulingStatus: null as string | null,
      unstaffed: null as boolean | null,
      stateCode: null as string | null,
      activationPlanId: null as string | null,
    },
  };
}

/** Exact default 30-day lookahead rollup variables for SparkClientDashboard. */
export function clientDashboardRollupVariables(
  tenantId: string,
  now: Date = new Date(),
) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const end = new Date(today);
  end.setDate(today.getDate() + 30);
  return {
    tenantId,
    startDate: localYmd(today),
    endDate: localYmd(end),
    dateField: "date",
  };
}

/** Exact default 90-day rollup variables for SparkReports (`useReportsRequestsRollup`). */
export function programReportsRollupVariables(
  tenantId: string,
  now: Date = new Date(),
) {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 89);
  return {
    tenantId,
    startDate: localYmd(start),
    endDate: localYmd(end),
    dateField: "created_at",
  };
}

/** Exact default 90-day KPI variables for SparkReports (`TenantConversionKpisQuery`). */
export function programReportsConversionVariables(
  tenantId: string,
  now: Date = new Date(),
) {
  const rollup = programReportsRollupVariables(tenantId, now);
  return {
    tenantId: rollup.tenantId,
    startDate: rollup.startDate,
    endDate: rollup.endDate,
  };
}

/** Exact default 90-day variables for SkuScorecardPage (`TenantSkuScorecardQuery`). */
export function skuScorecardDefaultVariables(
  tenantId: string,
  territoryArgs?: { states?: string[]; chains?: string[] },
  now: Date = new Date(),
) {
  const range = buildScorecardRange("90", "", "", now);
  return {
    tenantId: String(tenantId),
    startDate: range.startDate,
    endDate: range.endDate,
    ...(territoryArgs ?? {}),
    limit: 200,
  };
}

/** Exact default 90-day variables for ShelfVoicePage (`ShelfVoiceHubQuery`). */
export function shelfVoiceDefaultVariables(
  tenantId: string,
  now: Date = new Date(),
) {
  const { periodStart, periodEnd } = resolvePilotPeriod("90d", "", "", now);
  return {
    tenantId: String(tenantId),
    startDate: periodStart,
    endDate: periodEnd,
  };
}

/** Exact default 90-day variables for ShelfVoicePage's `TenantCompetitorMentionsQuery`. */
export function shelfVoiceCompetitorVariables(
  tenantId: string,
  now: Date = new Date(),
) {
  const { periodStart, periodEnd } = resolvePilotPeriod("90d", "", "", now);
  return {
    tenantId: String(tenantId),
    startDate: periodStart ?? "",
    endDate: periodEnd ?? "",
  };
}

/**
 * Exact default 30-day filter variables for SparkRecapsList so idle & hover
 * warmup hit the Relay store cache identically for both Client & Admin views.
 */
export function recapsListDefaultServerFilters(
  tenantId: string,
  isClient: boolean,
  now: Date = new Date(),
) {
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - 30);
  return recapListServerFilters({
    tenantId,
    isClient,
    statusFilter: defaultRecapStatus(isClient, null),
    rmmFilter: "all",
    baName: "",
    retailerFilter: "all",
    stateFilter: "all",
    dateFrom: localYmd(start),
    dateTo: localYmd(end),
    activationFilter: "all",
  });
}

/**
 * Exact default variables for ProgramPerformanceStageQuery on Client Home
 * (30d) or Program Reports (90d).
 */
export function programPerformanceStageVariables(
  tenantId: string,
  days: 30 | 90 = 30,
  territoryArgs?: { states?: string[]; chains?: string[] },
  now: Date = new Date(),
) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - (days - 1));
  const startDate = localYmd(start);
  const endDate = localYmd(end);
  const prior = computePriorDateWindow(startDate, endDate);
  return {
    tenantId: String(tenantId),
    startDate,
    endDate,
    priorStartDate: prior?.startDate ?? startDate,
    priorEndDate: prior?.endDate ?? endDate,
    hasPrior: Boolean(prior),
    ...(territoryArgs ?? {}),
  };
}

const VALID_REBATE_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);

/**
 * Exact variables for ClientRebatesPage (`ReceiptCampaignAnalyticsQuery`),
 * matching its range resolution (`30` -> `30d`, `90`/`180d` -> `90d`,
 * defaulting to `90d` when no valid override is supplied).
 */
export function rebatesAnalyticsDefaultVariables(
  tenantId: string,
  rangeOverride?: string | null,
  from = "",
  to = "",
  campaignId?: string | null,
  now: Date = new Date(),
) {
  const raw = (rangeOverride ?? "").trim().toLowerCase();
  let range: PilotRangeKey = "90d";
  if (VALID_REBATE_RANGES.has(raw as PilotRangeKey)) {
    range = raw as PilotRangeKey;
  } else if (raw === "30") {
    range = "30d";
  } else if (raw === "90" || raw === "180d") {
    range = "90d";
  }
  const { periodStart, periodEnd } = resolvePilotPeriod(range, from, to, now);
  return {
    tenantId: String(tenantId),
    campaignId: campaignId || null,
    startDate: periodStart,
    endDate: periodEnd,
  };
}

/** Exact initial EventTypeQuery variables for SparkFieldSamplingReport. */
export function fieldSamplingEventTypesVariables(tenantId: string) {
  return {
    filters: { tenantId: String(tenantId) },
    first: 50,
  };
}

/** Exact initial ComplianceDocumentsQueueQuery variables for SparkComplianceQueue. */
export function complianceQueueDefaultVariables() {
  return {
    verificationStatus: "pending",
    docType: null as string | null,
    expiringWithinDays: null as number | null,
    limit: 120,
  };
}
