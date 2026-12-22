import { SOLID_STICKY_BAR } from "@/components/dashboard/solidStickyBar";
import { workspaceBrandName } from "@/utils/tenantDisplayName";
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Link, useSearchParams } from "react-router";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import environment from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import { providerSubmitUrl } from "@/utils/publicHosts";
import {
  computeCostPerUnit,
  computeMedian,
  computeUnitsPerVisit,
  computeVsMedianPct,
  formatHonestMoney,
  storeActionLabel,
  triggerExportDownload,
  type StoreActionTypeKind,
} from "./pilotHelpers";
import { PlanGateCallout } from "./PlanGateCallout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { PilotQueriesBuyerReportPageQuery } from "@/api/queries/PilotQueriesBuyerReportPageQuery";
import { PilotQueriesExportBuyerReportQuery } from "@/api/queries/PilotQueriesExportBuyerReportQuery";
import {
  PilotMutationsCompleteRebookMutation,
  PilotMutationsReassignStoreActionMutation,
  PilotMutationsRespondStoreActionMutation,
  PilotMutationsSetBuyerDigestMutation,
  PilotMutationsVerifyRestockMutation,
} from "@/api/mutations/PilotBuyerReportMutations";
import { PilotMutationsCreateStoreActionMutation } from "@/api/mutations/PilotMutationsCreateStoreActionMutation";
import type { PilotMutationsCreateStoreActionMutation as CreateStoreActionType } from "@/api/mutations/__generated__/PilotMutationsCreateStoreActionMutation.graphql";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import type { PilotQueriesBuyerReportPageQuery as BuyerQueryType } from "@/api/queries/__generated__/PilotQueriesBuyerReportPageQuery.graphql";
import type { PilotQueriesExportBuyerReportQuery as ExportQueryType } from "@/api/queries/__generated__/PilotQueriesExportBuyerReportQuery.graphql";
import type { PilotMutationsRespondStoreActionMutation as RespondActionType } from "@/api/mutations/__generated__/PilotMutationsRespondStoreActionMutation.graphql";
import type { PilotMutationsReassignStoreActionMutation as ReassignActionType } from "@/api/mutations/__generated__/PilotMutationsReassignStoreActionMutation.graphql";
import type { PilotMutationsVerifyRestockMutation as VerifyRestockType } from "@/api/mutations/__generated__/PilotMutationsVerifyRestockMutation.graphql";
import type { PilotMutationsCompleteRebookMutation as CompleteRebookType } from "@/api/mutations/__generated__/PilotMutationsCompleteRebookMutation.graphql";
import type { PilotMutationsSetBuyerDigestMutation as SetBuyerDigestType } from "@/api/mutations/__generated__/PilotMutationsSetBuyerDigestMutation.graphql";
import {
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Bookmark,
  CalendarClock,
  Check,
  Copy,
  Download,
  Presentation,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { LeafTabs } from "@/motion/LeafTabs";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { TableHairlineMeter } from "@/components/pages/reports/TableHairlineMeter";
import { TenantCohortMatrixQuery } from "@/api/queries/CohortAnalyticsQueries";
import type { CohortAnalyticsQueriesCohortMatrixQuery as CohortMatrixQueryType } from "@api/queries/__generated__/CohortAnalyticsQueriesCohortMatrixQuery.graphql";
import {
  computeCohortBenchmarkSummary,
  sortAndFilterCohortRows,
  type CohortSortDir,
  type CohortSortKey,
} from "@/components/pages/reports/cohortAndRepeatHelpers";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { BuyerPitchDeckShareCard } from "./BuyerPitchDeckShareCard";
import { SavedViewsDigestBar } from "./SavedViewsDigestBar";
import ShelfOosRadarCard from "@/components/reports/ShelfOosRadarCard";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import PresentModeControl from "@/shared/PresentModeControl";

const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
import {
  REPORTS_HUB_TABS,
  type HubTabItem,
} from "@/shared/sparkHubNav";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { useAlertStore } from "@/store/alertStore";
import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  filterBuyerReportRows,
  formatBuyerReportActionBrief,
  type BuyerReportQuickFilter,
} from "./buyerReportBriefHelpers";
import {
  matchesTerritoryScope,
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import PilotPeriodBar from "./PilotPeriodBar";
import {
  buyerDeckPeriod,
  buyerReportPeriodLabel,
  resolveBuyerReportPeriod,
  type PilotRangeKey,
} from "./pilotPeriodFilter";
import { formatCalendarDate } from "@/utils/calendarDate";
import { isUnknownGroup } from "@/utils/unknownGroup";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

export interface BuyerReportTakeawayRowLike {
  readonly storeLabel: string;
  readonly retailerBanner?: string | null;
  readonly market?: string | null;
  readonly visitCount: number;
  readonly repObservedUnits: number;
  readonly adjustedRegisterUnits?: number | null;
  readonly recommendationSummary?: string | null;
  readonly recommendationId?: string | number | null;
  readonly currentActionType?: string | null;
}

/**
 * Deterministic zero-latency Key Takeaways strip summarizing top store/retailer
 * velocity, program average units/visit, and the clearest follow-up opportunity.
 */
export const BuyerReportKeyTakeaways: React.FC<{
  rows: readonly BuyerReportTakeawayRowLike[];
  avgUnitsPerVisit: number | null;
  medianUnitsPerVisit: number | null;
}> = ({ rows, avgUnitsPerVisit, medianUnitsPerVisit }) => {
  const summary = useMemo(() => {
    if (rows.length === 0) return null;

    let topStore: {
      row: BuyerReportTakeawayRowLike;
      upv: number;
    } | null = null;

    const bannerAgg = new Map<
      string,
      { label: string; units: number; visits: number; doors: number }
    >();

    for (const r of rows) {
      const upv = computeUnitsPerVisit(r.repObservedUnits, r.visitCount);
      if (
        upv != null &&
        upv > 0 &&
        !isUnknownGroup(r.storeLabel) &&
        (!topStore ||
          upv > topStore.upv ||
          (upv === topStore.upv &&
            r.repObservedUnits > topStore.row.repObservedUnits))
      ) {
        topStore = { row: r, upv };
      }

      const banner = (r.retailerBanner || "").trim();
      if (!isUnknownGroup(banner)) {
        const key = banner.toLowerCase();
        const prev = bannerAgg.get(key);
        if (prev) {
          prev.units += r.repObservedUnits;
          prev.visits += r.visitCount;
          prev.doors += 1;
        } else {
          bannerAgg.set(key, {
            label: banner,
            units: r.repObservedUnits,
            visits: r.visitCount,
            doors: 1,
          });
        }
      }
    }

    // Nothing sold, so nothing stands out.
    if (!topStore) return null;

    const topBanner = Array.from(bannerAgg.values())
      .filter((b) => b.visits > 0)
      .sort((a, b) => b.units / b.visits - a.units / a.visits || b.units - a.units)[0] ?? null;

    const pendingRecommendations = rows
      .filter(
        (r) =>
          Boolean(r.recommendationSummary || r.recommendationId) &&
          !r.currentActionType,
      )
      .sort((a, b) => b.repObservedUnits - a.repObservedUnits);

    const posMatchedRows = rows.filter((r) => r.adjustedRegisterUnits != null);

    let opportunityHeadline = "";
    let opportunityDetail = "";
    if (pendingRecommendations.length > 0 && pendingRecommendations[0].repObservedUnits > 0) {
      const lead = pendingRecommendations[0];
      opportunityHeadline = `${pendingRecommendations.length} ${
        pendingRecommendations.length === 1 ? "door" : "doors"
      } ready for action`;
      opportunityDetail = `Lead recommendation: ${lead.storeLabel} (${lead.repObservedUnits.toLocaleString("en-US")} units observed)`;
    } else if (
      medianUnitsPerVisit != null &&
      medianUnitsPerVisit > 0 &&
      topStore.upv >= medianUnitsPerVisit * 1.2
    ) {
      const pctAbove = Math.round(
        ((topStore.upv - medianUnitsPerVisit) / medianUnitsPerVisit) * 100,
      );
      opportunityHeadline = `Rebook standout: ${topStore.row.storeLabel}`;
      opportunityDetail = `+${pctAbove}% above median velocity (${topStore.upv.toFixed(1)} vs ${medianUnitsPerVisit.toFixed(1)} u/visit)`;
    } else if (posMatchedRows.length > 0) {
      const totalAdj = posMatchedRows.reduce(
        (s, r) => s + (r.adjustedRegisterUnits ?? 0),
        0,
      );
      opportunityHeadline = `${posMatchedRows.length} POS-verified ${
        posMatchedRows.length === 1 ? "door" : "doors"
      }`;
      opportunityDetail = `${totalAdj.toLocaleString("en-US")} adjusted register units matched in window`;
    } else {
      const highestVolume = rows
        .filter((r) => !isUnknownGroup(r.storeLabel))
        .sort((a, b) => b.repObservedUnits - a.repObservedUnits)[0];
      opportunityHeadline = `Top volume: ${highestVolume.storeLabel}`;
      opportunityDetail = `${highestVolume.repObservedUnits.toLocaleString("en-US")} observed units across ${highestVolume.visitCount} ${
        highestVolume.visitCount === 1 ? "visit" : "visits"
      }`;
    }

    return {
      topStore,
      topBanner: bannerAgg.size >= 2 ? topBanner : null,
      opportunityHeadline,
      opportunityDetail,
    };
  }, [rows, medianUnitsPerVisit]);

  if (!summary) return null;

  return (
    <div
      data-testid="buyer-report-key-takeaways"
      className="rounded-xl p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs tab-num"
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold m-0" style={META}>
          Top velocity door
        </p>
        <p
          className="text-xs font-bold m-0 mt-1 truncate"
          style={{ color: "var(--spark-text)" }}
          title={summary.topStore.row.storeLabel}
        >
          {`${summary.topStore.row.storeLabel} · ${summary.topStore.upv.toFixed(1)} u/visit`}
        </p>
        <p className="text-xs m-0 mt-0.5 truncate" style={META}>
          {summary.topBanner
            ? `Top banner: ${summary.topBanner.label} (${(
                summary.topBanner.units / summary.topBanner.visits
              ).toFixed(1)} u/visit)`
            : `${summary.topStore.row.retailerBanner || summary.topStore.row.market || "Retail"} · ${summary.topStore.row.repObservedUnits.toLocaleString("en-US")} observed`}
        </p>
      </div>

      <div className="min-w-0">
        <p className="text-xs font-semibold m-0" style={META}>
          Average units / visit
        </p>
        <p
          className="text-xs font-bold m-0 mt-1"
          style={{ color: "var(--spark-text)" }}
        >
          {avgUnitsPerVisit != null ? `${avgUnitsPerVisit.toFixed(1)} u/visit` : "—"}
        </p>
        <p className="text-xs m-0 mt-0.5" style={META}>
          Across {rows.length} {rows.length === 1 ? "door" : "doors"}
          {medianUnitsPerVisit != null
            ? ` · Median ${medianUnitsPerVisit.toFixed(1)} u/visit`
            : ""}
        </p>
      </div>

      <div className="min-w-0">
        <p className="text-xs font-semibold m-0" style={META}>
          Standout opportunity
        </p>
        <p
          className="text-xs font-bold m-0 mt-1 truncate"
          style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
          title={summary.opportunityHeadline}
        >
          {summary.opportunityHeadline}
        </p>
        <p
          className="text-xs m-0 mt-0.5 truncate"
          style={META}
          title={summary.opportunityDetail}
        >
          {summary.opportunityDetail}
        </p>
      </div>
    </div>
  );
};

const BuyerReportBody: React.FC<{
  scope: ActiveTerritoryScope;
  periodStart: string | null;
  periodEnd: string | null;
  retailerFilter: string;
  setRetailerFilter: (v: string) => void;
  marketFilter: string;
  setMarketFilter: (v: string) => void;
  providerUuid: string;
  setProviderUuid: (v: string) => void;
  minVisits?: number;
  posMatchOnly?: boolean;
  needsActionOnly?: boolean;
  onResetExtraFilters?: () => void;
  cacheBreaker: number;
  fetchKey: string | number;
  bump: () => void;
}> = ({
  scope,
  periodStart,
  periodEnd,
  retailerFilter,
  setRetailerFilter,
  marketFilter,
  setMarketFilter,
  providerUuid,
  setProviderUuid,
  minVisits = 0,
  posMatchOnly = false,
  needsActionOnly = false,
  onResetExtraFilters,
  cacheBreaker,
  fetchKey,
  bump,
}) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantId = useAuthStore((s) => s.tenantId);
  const requestUrlName = useAuthStore((s) => s.tenantMeta?.requestUrlName);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const [rowSearch, setRowSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<BuyerReportQuickFilter>("all");
  const [sortKey, setSortKey] = useState<
    "store" | "visits" | "unitsPerVisit" | "cost" | "costPerUnit" | "observed" | "pos"
  >("observed");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [briefCopied, setBriefCopied] = useState(false);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<BuyerQueryType>(
    PilotQueriesBuyerReportPageQuery,
    {
      periodStart,
      periodEnd,
      retailerFilter: retailerFilter || null,
      marketFilter: marketFilter || null,
      providerUuid: providerUuid || null,
      ...territoryArgs,
    },
    {
      fetchPolicy: cacheBreaker > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ws = data?.workspaceOverview;
  const report = data?.weeklyBuyerStoreReport;
  const brandLabel =
    workspaceBrandName(ws?.tenantName, requestUrlName, tenantSlug) || "Brand";
  const actions = data?.storeRecommendationActions ?? [];

  const [commitRespond] = useMutation<RespondActionType>(
    PilotMutationsRespondStoreActionMutation,
  );
  const [commitReassign] = useMutation<ReassignActionType>(
    PilotMutationsReassignStoreActionMutation,
  );
  const [commitVerify] = useMutation<VerifyRestockType>(
    PilotMutationsVerifyRestockMutation,
  );
  const [commitCompleteRebook, completingRebook] =
    useMutation<CompleteRebookType>(PilotMutationsCompleteRebookMutation);
  const [commitDigest, savingDigest] = useMutation<SetBuyerDigestType>(
    PilotMutationsSetBuyerDigestMutation,
  );
  const [commitCreateAction, creatingAction] = useMutation<CreateStoreActionType>(
    PilotMutationsCreateStoreActionMutation,
  );

  const [restockNoteByUuid, setRestockNoteByUuid] = useState<
    Record<string, string>
  >({});
  const [reassignProvByUuid, setReassignProvByUuid] = useState<
    Record<string, string>
  >({});
  const [completingRebookUuid, setCompletingRebookUuid] = useState<
    string | null
  >(null);
  const [rebookFormByUuid, setRebookFormByUuid] = useState<
    Record<
      string,
      {
        samplesDistributed: string;
        consumersSampled: string;
        repObservedUnits: string;
        notes: string;
      }
    >
  >({});
  const [banner, setBanner] = useState<string | null>(null);
  const [digestSheetOpen, setDigestSheetOpen] = useState(false);
  const wasDigestOpenRef = useRef(false);
  const [digestEnabled, setDigestEnabled] = useState(
    ws?.buyerWeeklyDigestEnabled ?? false,
  );
  const [digestEmails, setDigestEmails] = useState(
    ws?.buyerDigestRecipientEmails || "",
  );

  useEffect(() => {
    if (digestSheetOpen && !wasDigestOpenRef.current) {
      setDigestEnabled(ws?.buyerWeeklyDigestEnabled ?? false);
      setDigestEmails(ws?.buyerDigestRecipientEmails || "");
    }
    wasDigestOpenRef.current = digestSheetOpen;
  }, [digestSheetOpen, ws?.buyerWeeklyDigestEnabled, ws?.buyerDigestRecipientEmails]);

  const reportRows = useMemo(() => {
    const raw = report?.rows ?? [];
    if (!scope.active) return raw;
    return raw.filter((r) =>
      matchesTerritoryScope(scope, {
        market: r.market,
        retailer: r.retailerBanner,
        storeLabel: r.storeLabel,
      }),
    );
  }, [report?.rows, scope]);
  const retailerBanners = useMemo(() => {
    const seen = new Set<string>();
    for (const r of reportRows ?? []) {
      const b = (r.retailerBanner || "").trim();
      if (b) seen.add(b);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [reportRows]);

  const reportMarkets = useMemo(() => {
    const seen = new Set<string>();
    for (const r of reportRows ?? []) {
      const m = (r.market || "").trim();
      if (m) seen.add(m);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [reportRows]);

  const filteredReportRows = useMemo(() => {
    const base = filterBuyerReportRows(reportRows, rowSearch, quickFilter);
    if (minVisits <= 0 && !posMatchOnly && !needsActionOnly) return base;
    return base.filter((r) => {
      if (minVisits > 0 && (r.visitCount ?? 0) < minVisits) return false;
      if (posMatchOnly && r.adjustedRegisterUnits == null) return false;
      if (needsActionOnly) {
        const hasRec = Boolean(r.recommendationSummary || r.recommendationId);
        if (!hasRec || Boolean(r.currentActionType)) return false;
      }
      return true;
    });
  }, [reportRows, rowSearch, quickFilter, minVisits, posMatchOnly, needsActionOnly]);

  const {
    maxVisits,
    maxObservedUnits,
    maxUnitsPerVisit,
    maxRegisterUnits,
  } = useMemo(() => {
    let visitsMax = 0;
    let observedMax = 0;
    let upvMax = 0;
    let registerMax = 0;
    for (const r of filteredReportRows) {
      if ((r.visitCount ?? 0) > visitsMax) visitsMax = r.visitCount ?? 0;
      if ((r.repObservedUnits ?? 0) > observedMax) {
        observedMax = r.repObservedUnits ?? 0;
      }
      const upv = computeUnitsPerVisit(r.repObservedUnits, r.visitCount);
      if (upv != null && upv > upvMax) upvMax = upv;
      if (r.adjustedRegisterUnits != null && r.adjustedRegisterUnits > registerMax) {
        registerMax = r.adjustedRegisterUnits;
      }
    }
    return {
      maxVisits: visitsMax,
      maxObservedUnits: observedMax,
      maxUnitsPerVisit: upvMax,
      maxRegisterUnits: registerMax,
    };
  }, [filteredReportRows]);

  const medianUnitsPerVisit = useMemo(() => {
    const vals = filteredReportRows
      .map((r) => computeUnitsPerVisit(r.repObservedUnits, r.visitCount))
      .filter((v): v is number => v != null);
    return computeMedian(vals);
  }, [filteredReportRows]);

  const sortedReportRows = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const costNum = (c: string | null | undefined) => {
      const n = Number(c ?? "");
      return Number.isFinite(n) ? n : -1;
    };
    return [...filteredReportRows].sort((a, b) => {
      switch (sortKey) {
        case "store":
          return a.storeLabel.localeCompare(b.storeLabel) * dir;
        case "visits":
          return (a.visitCount - b.visitCount) * dir;
        case "unitsPerVisit": {
          const av = computeUnitsPerVisit(a.repObservedUnits, a.visitCount) ?? -1;
          const bv = computeUnitsPerVisit(b.repObservedUnits, b.visitCount) ?? -1;
          return (av - bv) * dir;
        }
        case "cost":
          return (costNum(a.supportedBrandCost) - costNum(b.supportedBrandCost)) * dir;
        case "costPerUnit": {
          const ac =
            !a.hasIncompleteCost && costNum(a.supportedBrandCost) > 0 && a.repObservedUnits > 0
              ? costNum(a.supportedBrandCost) / a.repObservedUnits
              : Number.POSITIVE_INFINITY;
          const bc =
            !b.hasIncompleteCost && costNum(b.supportedBrandCost) > 0 && b.repObservedUnits > 0
              ? costNum(b.supportedBrandCost) / b.repObservedUnits
              : Number.POSITIVE_INFINITY;
          return (ac - bc) * dir;
        }
        case "pos":
          return ((a.adjustedRegisterUnits ?? -1) - (b.adjustedRegisterUnits ?? -1)) * dir;
        case "observed":
        default:
          return (a.repObservedUnits - b.repObservedUnits) * dir;
      }
    });
  }, [filteredReportRows, sortKey, sortDir]);

  const tableTotals = useMemo(() => {
    let visits = 0;
    let observed = 0;
    let costSum = 0;
    let hasCost = false;
    let hasIncompleteCost = false;
    let adjPosSum = 0;
    let hasAdjPos = false;
    for (const r of filteredReportRows) {
      visits += r.visitCount ?? 0;
      observed += r.repObservedUnits ?? 0;
      const c = Number(r.supportedBrandCost ?? "");
      if (Number.isFinite(c) && c > 0) {
        costSum += c;
        hasCost = true;
      }
      if (r.hasIncompleteCost) hasIncompleteCost = true;
      if (r.adjustedRegisterUnits != null) {
        adjPosSum += r.adjustedRegisterUnits;
        hasAdjPos = true;
      }
    }
    return {
      visits,
      observed,
      unitsPerVisit: computeUnitsPerVisit(observed, visits),
      costStr: hasCost ? costSum.toFixed(2) : null,
      costPerUnit: computeCostPerUnit(hasCost ? costSum.toFixed(2) : null, observed, {
        incomplete: hasIncompleteCost,
      }),
      adjPosSum: hasAdjPos ? adjPosSum : null,
    };
  }, [filteredReportRows]);

  const toggleSort = (
    nextKey:
      | "store"
      | "visits"
      | "unitsPerVisit"
      | "cost"
      | "costPerUnit"
      | "observed"
      | "pos",
  ) => {
    if (sortKey === nextKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "store" ? "asc" : "desc");
    }
  };

  const filterCounts = useMemo(
    () => ({
      all: reportRows.length,
      recommended: reportRows.filter((r) =>
        Boolean(r.recommendationSummary || r.recommendationId),
      ).length,
      needs_decision: reportRows.filter(
        (r) =>
          Boolean(r.recommendationSummary || r.recommendationId) &&
          !r.currentActionType,
      ).length,
      pos_matched: reportRows.filter((r) => r.adjustedRegisterUnits != null)
        .length,
    }),
    [reportRows],
  );

  const topRebookStoreNames = useMemo(
    () =>
      reportRows
        .filter((r) => (r.repObservedUnits ?? 0) > 0 && !isUnknownGroup(r.storeLabel))
        .sort((a, b) => (b.repObservedUnits ?? 0) - (a.repObservedUnits ?? 0))
        .slice(0, 12)
        .map((r) => r.storeLabel)
        .filter(Boolean),
    [reportRows],
  );

  if (!ws || !report) {
    return <PanelSkeleton label="Loading buyer report" />;
  }

  const canManageDigest = Boolean(ws.canManagePos || ws.isBrandAdmin);
  const periodLabel = buyerReportPeriodLabel(report.periodStart, report.periodEnd);
  const deckPeriod = buyerDeckPeriod(report.periodStart, report.periodEnd);
  const liveDigestEnabled = ws.buyerWeeklyDigestEnabled ?? digestEnabled;

  const handleCreateRebook = (row: (typeof sortedReportRows)[number]) => {
    if (!row.recommendationId) return;
    commitCreateAction({
      variables: {
        findingId: String(row.recommendationId),
        actionType: "rebook",
        selectedStoreKey: row.storeKey,
        idempotencyKey: `buyer:${row.recommendationId}:${row.storeKey}:${Date.now()}`,
        providerUuid: null,
        ownerUserId: null,
        targetDate: null,
        dueDate: null,
        budgetAmount: null,
        holdReason: "",
        nextReviewDate: null,
        notes: "Created directly from Buyer Report",
      },
      onCompleted: (resp) => {
        if (resp.createStoreInsightAction?.ok) {
          setBanner(`Created Rebook decision for ${row.storeLabel}.`);
          bump();
        } else {
          setBanner(
            resp.createStoreInsightAction?.error ??
              "Could not create rebook decision.",
          );
        }
      },
    });
  };

  return (
    <div className="space-y-5 w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="tab-num" style={META}>
          {periodLabel} ·{" "}
          <strong style={{ color: "var(--spark-text)" }}>{report.totalVisits}</strong>{" "}
          {report.totalVisits === 1 ? "visit" : "visits"} · Supported spend{" "}
          <strong style={{ color: "var(--spark-text)" }}>${report.totalSupportedCost}</strong>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {ws.providers.length > 0 ? (
            <select
              value={providerUuid}
              onChange={(e) => setProviderUuid(e.target.value)}
              aria-label="Field provider filter"
              className="spark-input px-3 py-1.5 rounded-lg text-xs"
            >
              <option value="">All field providers</option>
              {ws.providers.map((p) => (
                <option key={p.uuid} value={p.uuid}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : null}
          {canManageDigest ? (
            <button
              type="button"
              onClick={() => setDigestSheetOpen(true)}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarClock size={13.5} strokeWidth={1.75} aria-hidden />
              <span>Schedule digest</span>
              {liveDigestEnabled ? (
                <span
                  className="px-1.5 py-0.5 rounded text-xs font-semibold"
                  style={OK_BANNER_STYLE}
                >
                  Mon
                </span>
              ) : null}
            </button>
          ) : null}
          {reportRows.length > 0 ? (
            <>
              <button
                type="button"
                data-testid="buyer-report-copy-brief-btn"
                onClick={async () => {
                  const brief = formatBuyerReportActionBrief(filteredReportRows, {
                    brandName: brandLabel,
                    periodLabel,
                    totalVisits: report.totalVisits,
                    totalSupportedCost: report.totalSupportedCost,
                    retailerFilter,
                    marketFilter,
                  });
                  try {
                    await navigator.clipboard.writeText(brief);
                    setBriefCopied(true);
                    window.setTimeout(() => setBriefCopied(false), 2000);
                    showAlert("Buyer action brief copied.", "success");
                  } catch {
                    showAlert("Could not copy brief to clipboard.", "warning");
                  }
                }}
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {briefCopied ? (
                  <>
                    <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copied brief</span>
                  </>
                ) : (
                  <>
                    <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copy Buyer Brief</span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="buyer-report-open-buyer-deck-btn"
                onClick={() => {
                  useBuyerPackStore.getState().openBuyerPack({
                    tenantId: tenantId ? String(tenantId) : null,
                    brandName: brandLabel,
                    retailer:
                      retailerFilter || (scope.active ? (scope.chains[0] ?? "") : ""),
                    market:
                      marketFilter ||
                      (scope.active && scope.states.length === 1
                        ? scope.states[0]
                        : ""),
                    startDate: deckPeriod.periodStart || undefined,
                    endDate: deckPeriod.periodEnd || undefined,
                  });
                }}
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Presentation size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Package into Buyer Deck</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {report.planGated ? (
        <PlanGateCallout
          title="Weekly Buyer Store Report & Recommendation Actions"
          message={report.planUpgradeMessage}
          requiredPlan={report.requiredPlan}
        />
      ) : null}

      {banner && (
        <div
          className="p-3 rounded-lg text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {banner}
        </div>
      )}

      {/* Store Table — sits immediately above the fold */}
      <section className="spark-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-lg font-bold tab-num">
            Store-by-Store Buyer Summary ({filteredReportRows.length}
            {filteredReportRows.length !== reportRows.length
              ? ` of ${reportRows.length}`
              : ""}
            )
          </h2>
          {topRebookStoreNames.length > 0 ? (
            <RebookTopStoresBar
              storeNames={topRebookStoreNames}
              noun="top stores"
            />
          ) : null}
        </div>
        {reportRows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="spark-input flex items-center gap-2 rounded-lg px-2.5 py-1.5 min-w-0 w-full sm:w-auto sm:min-w-[220px] flex-1 max-w-sm">
              <Search size={13} strokeWidth={1.75} style={META} aria-hidden="true" />
              <input
                type="search"
                data-testid="buyer-report-search-input"
                aria-label="Search buyer report stores"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Search store, banner, market, or recommendation…"
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: "var(--spark-text)" }}
              />
              {rowSearch ? (
                <button
                  type="button"
                  onClick={() => setRowSearch("")}
                  aria-label="Clear store search"
                  className="bg-transparent border-0 p-0 cursor-pointer"
                  style={META}
                >
                  <X size={12} strokeWidth={1.75} />
                </button>
              ) : null}
            </div>
            <div className="overflow-x-auto max-w-full min-w-0">
              <LeafTabs<BuyerReportQuickFilter>
                size="sm"
                ariaLabel="Filter buyer report doors"
                value={quickFilter}
                onChange={setQuickFilter}
                options={[
                  { key: "all", label: "All", count: filterCounts.all },
                  {
                    key: "recommended",
                    label: "Has recommendation",
                    count: filterCounts.recommended,
                  },
                  {
                    key: "needs_decision",
                    label: "Needs decision",
                    count: filterCounts.needs_decision,
                  },
                  {
                    key: "pos_matched",
                    label: "POS matched",
                    count: filterCounts.pos_matched,
                  },
                ]}
              />
            </div>
          </div>
        ) : null}
        {filteredReportRows.length > 0 ? (
          <BuyerReportKeyTakeaways
            rows={filteredReportRows}
            avgUnitsPerVisit={tableTotals.unitsPerVisit}
            medianUnitsPerVisit={medianUnitsPerVisit}
          />
        ) : null}
        {reportRows.length === 0 ? (
          <SparkEmptyState
            illustration="reports-pos"
            illustrationSize="sm"
            title="No store visits in this period yet"
            body="No store visits or published recommendations matched this date window."
          />
        ) : filteredReportRows.length === 0 ? (
          <div className="py-8 text-center text-xs space-y-2" style={META}>
            <p className="m-0">No doors match your current search or status filter.</p>
            <button
              type="button"
              onClick={() => {
                setRowSearch("");
                setQuickFilter("all");
                onResetExtraFilters?.();
              }}
              className="spark-btn-ghost !py-1 !px-3 !text-xs cursor-pointer"
            >
              Reset table filter
            </button>
          </div>
        ) : (
          <>
          {/* Mobile stacked store performance ranking cards */}
          <div
            data-testid="buyer-report-mobile-cards"
            className="md:hidden space-y-3"
          >
            {sortedReportRows.map((r) => {
              const upv = computeUnitsPerVisit(r.repObservedUnits, r.visitCount);
              const vsMed = computeVsMedianPct(upv, medianUnitsPerVisit);
              const cpu = computeCostPerUnit(
                r.supportedBrandCost,
                r.repObservedUnits,
                { incomplete: r.hasIncompleteCost },
              );
              const upvBarPct = computeMicroBarPct(upv, maxUnitsPerVisit);
              return (
                <article
                  key={r.storeKey}
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          openStoreSheet({
                            storeKey: r.storeKey,
                            storeName: r.storeLabel,
                            fallbackTitle: r.storeLabel,
                          })
                        }
                        className="inline-flex items-center gap-1 text-sm font-semibold text-left hover:underline cursor-pointer bg-transparent border-0 p-0 max-w-full"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <span className="truncate">{r.storeLabel}</span>
                        <ArrowUpRight
                          size={13}
                          strokeWidth={1.75}
                          className="shrink-0"
                          style={META}
                          aria-hidden="true"
                        />
                      </button>
                      <p className="text-xs m-0 mt-0.5 truncate" style={META}>
                        {r.retailerBanner} · {r.market || "—"}
                        {r.providers.length > 0
                          ? ` · ${r.providers.join(", ")}`
                          : ""}
                      </p>
                    </div>
                    {vsMed != null && filteredReportRows.length >= 2 ? (
                      <span
                        className="shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap tab-num"
                        style={
                          vsMed > 0
                            ? OK_BANNER_STYLE
                            : vsMed < 0
                              ? {
                                  background: "var(--spark-warn-badge-bg)",
                                  color: "var(--spark-warn-badge-ink)",
                                  border: "1px solid var(--spark-border)",
                                }
                              : {
                                  background: "var(--spark-surface)",
                                  color: "var(--spark-text-secondary)",
                                  border: "1px solid var(--spark-border)",
                                }
                        }
                      >
                        {vsMed > 0 ? `+${vsMed}%` : `${vsMed}%`} vs med
                      </span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs tab-num">
                    <div className="min-w-0">
                      <p className="m-0 font-medium" style={META}>
                        Visits
                      </p>
                      <p
                        className="m-0 mt-0.5 font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {r.visitCount} · {r.repObservedUnits} observed
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="m-0 font-medium" style={META}>
                        Units / visit
                      </p>
                      <p
                        className="m-0 mt-0.5 font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {upv != null ? upv.toFixed(1) : "—"}
                      </p>
                      <TableHairlineMeter
                        pct={upvBarPct}
                        name="mobile-units-per-visit"
                        align="left"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="m-0 font-medium" style={META}>
                        Cost / unit
                      </p>
                      <p
                        className="m-0 mt-0.5 font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {cpu ?? "—"}
                      </p>
                      <p className="m-0 text-xs" style={META}>
                        {formatHonestMoney(r.supportedBrandCost, {
                          isConfirmedZero: true,
                          incomplete: r.hasIncompleteCost,
                        })}{" "}
                        supported
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="m-0 font-medium" style={META}>
                        Adjusted POS
                      </p>
                      <p
                        className="m-0 mt-0.5 font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {r.adjustedRegisterUnits != null
                          ? `${r.adjustedRegisterUnits} units`
                          : "—"}
                      </p>
                      <p className="m-0 text-xs truncate" style={META}>
                        {r.posCoverageLabel}
                      </p>
                    </div>
                  </div>

                  {r.recommendationSummary ? (
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {r.recommendationSummary}
                    </p>
                  ) : null}

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {r.currentActionType ? (
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-semibold"
                          style={OK_BANNER_STYLE}
                        >
                          {storeActionLabel(
                            r.currentActionType as StoreActionTypeKind,
                          )}{" "}
                          · {r.currentActionStatus}
                        </span>
                        {r.currentActionProvider ?? r.currentActionOwner ? (
                          <span className="text-xs truncate" style={META}>
                            {r.currentActionProvider ?? r.currentActionOwner}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {r.recommendationId && ws.canEditBrandOps ? (
                          <button
                            type="button"
                            disabled={creatingAction}
                            onClick={() => handleCreateRebook(r)}
                            className="spark-btn-primary !px-2.5 !py-1 !text-xs cursor-pointer disabled:opacity-50"
                          >
                            Rebook
                          </button>
                        ) : null}
                        <Link
                          to={`/requests/create?venue=${encodeURIComponent(r.storeLabel)}`}
                          className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold no-underline"
                        >
                          Schedule demo
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65vh] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead
                className="sticky top-0 z-[2]"
                style={{
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <tr style={META}>
                  {(
                    [
                      ["store", "Store / Market", "text-left"],
                      [null, "Providers", "text-left"],
                      ["visits", "Visits", "text-right"],
                      ["observed", "Observed Units", "text-right"],
                      ["unitsPerVisit", "Units / Visit", "text-right"],
                      ["cost", "Supported Cost", "text-right"],
                      ["costPerUnit", "Cost / Unit", "text-right"],
                      ["pos", "Adjusted POS & Coverage", "text-right"],
                      [null, "Published Recommendation", "text-left"],
                      [null, "Current Action", "text-right"],
                    ] as const
                  ).map(([key, label, align]) => (
                    <th
                      key={label}
                      className={`py-2 pr-3 ${align} ${
                        key === "store" ? "pl-2 sticky left-0 z-[3]" : ""
                      }`.trim()}
                      style={
                        key === "store"
                          ? { background: "var(--spark-surface-2)" }
                          : undefined
                      }
                      aria-sort={
                        key && sortKey === key
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : key
                            ? "none"
                            : undefined
                      }
                    >
                      {key ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer ${
                            align === "text-right" ? "justify-end ml-auto" : ""
                          }`}
                          style={{
                            color:
                              sortKey === key ? "var(--spark-text)" : "var(--spark-text-meta)",
                          }}
                        >
                          <span>{label}</span>
                          <ArrowUpDown size={11} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedReportRows.map((r) => {
                  const upv = computeUnitsPerVisit(r.repObservedUnits, r.visitCount);
                  const vsMed = computeVsMedianPct(upv, medianUnitsPerVisit);
                  const cpu = computeCostPerUnit(r.supportedBrandCost, r.repObservedUnits, {
                    incomplete: r.hasIncompleteCost,
                  });
                  const visitsBarPct = computeMicroBarPct(r.visitCount, maxVisits);
                  const observedBarPct = computeMicroBarPct(
                    r.repObservedUnits,
                    maxObservedUnits,
                  );
                  const upvBarPct = computeMicroBarPct(upv, maxUnitsPerVisit);
                  const registerBarPct = computeMicroBarPct(
                    r.adjustedRegisterUnits,
                    maxRegisterUnits,
                  );
                  return (
                  <tr
                    key={r.storeKey}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td
                      className="py-2.5 pr-3 pl-2 sticky left-0 z-[1]"
                      style={{ background: "var(--spark-surface)" }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          openStoreSheet({
                            storeKey: r.storeKey,
                            storeName: r.storeLabel,
                            fallbackTitle: r.storeLabel,
                          })
                        }
                        className="font-semibold text-left hover:underline cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {r.storeLabel}
                      </button>
                      <div style={META}>
                        {r.retailerBanner} · {r.market || "—"}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      {r.providers.length > 0 ? r.providers.join(", ") : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>{r.visitCount}</div>
                      <TableHairlineMeter
                        pct={visitsBarPct}
                        name="visits"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>{r.repObservedUnits}</div>
                      <TableHairlineMeter
                        pct={observedBarPct}
                        name="observed"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num">
                      <div className="font-semibold">
                        {upv != null ? upv.toFixed(1) : "—"}
                      </div>
                      {vsMed != null && filteredReportRows.length >= 2 ? (
                        <div
                          className="text-xs font-medium"
                          style={{
                            color:
                              vsMed > 0
                                ? "var(--spark-ok-ink)"
                                : vsMed < 0
                                  ? "var(--spark-warn-ink, var(--spark-text-meta))"
                                  : "var(--spark-text-meta)",
                          }}
                        >
                          {vsMed > 0 ? `+${vsMed}%` : `${vsMed}%`} vs med
                        </div>
                      ) : null}
                      <TableHairlineMeter
                        pct={upvBarPct}
                        name="units-per-visit"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right tab-num">
                      {formatHonestMoney(r.supportedBrandCost, {
                        isConfirmedZero: true,
                        incomplete: r.hasIncompleteCost,
                      })}
                    </td>
                    <td
                      className="py-2.5 pr-3 text-right tab-num"
                      title={cpu ? undefined : "Log shift costs to unlock Cost / Unit"}
                    >
                      {cpu ?? <span style={META}>—</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>
                        {r.adjustedRegisterUnits != null
                          ? `${r.adjustedRegisterUnits} units`
                          : "—"}
                      </div>
                      <div className="text-xs" style={META}>
                        {r.posCoverageLabel}
                      </div>
                      <TableHairlineMeter
                        pct={registerBarPct}
                        name="adjusted-pos"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 max-w-xs">
                      {r.recommendationSummary ?? (
                        <span style={META}>None published</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {r.currentActionType ? (
                        <div>
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={OK_BANNER_STYLE}
                          >
                            {storeActionLabel(
                              r.currentActionType as StoreActionTypeKind,
                            )}{" "}
                            · {r.currentActionStatus}
                          </span>
                          <div className="text-xs mt-0.5" style={META}>
                            {r.currentActionProvider ??
                              r.currentActionOwner ??
                              ""}
                          </div>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          {r.recommendationId && ws.canEditBrandOps ? (
                            <button
                              type="button"
                              disabled={creatingAction}
                              onClick={() => handleCreateRebook(r)}
                              className="spark-btn-primary !px-2.5 !py-1 !text-xs cursor-pointer disabled:opacity-50"
                            >
                              Rebook
                            </button>
                          ) : null}
                          <Link
                            to={`/requests/create?venue=${encodeURIComponent(r.storeLabel)}`}
                            className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold no-underline"
                          >
                            Schedule demo
                          </Link>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
              <tfoot
                className="sticky bottom-0 z-[2]"
                style={{
                  background: "var(--spark-surface)",
                  borderTop: "1px solid var(--spark-border-strong, var(--spark-border))",
                }}
              >
                <tr className="font-semibold">
                  <td
                    className="py-2.5 pr-3 pl-2 sticky left-0 z-[3]"
                    style={{ background: "var(--spark-surface)" }}
                  >
                    Total ({filteredReportRows.length}{" "}
                    {filteredReportRows.length === 1 ? "door" : "doors"})
                  </td>
                  <td className="py-2.5 pr-3" style={META}>—</td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {tableTotals.visits.toLocaleString("en-US")}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {tableTotals.observed.toLocaleString("en-US")}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {tableTotals.unitsPerVisit != null
                      ? tableTotals.unitsPerVisit.toFixed(1)
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {tableTotals.costStr
                      ? formatHonestMoney(tableTotals.costStr, { isConfirmedZero: true })
                      : "—"}
                  </td>
                  <td
                    className="py-2.5 pr-3 text-right tab-num"
                    title={
                      tableTotals.costPerUnit
                        ? undefined
                        : "Log shift costs to unlock Cost / Unit"
                    }
                  >
                    {tableTotals.costPerUnit ?? <span style={META}>—</span>}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {tableTotals.adjPosSum != null
                      ? `${tableTotals.adjPosSum.toLocaleString("en-US")} units`
                      : "—"}
                  </td>
                  <td colSpan={2} className="py-2.5 text-right text-xs" style={META}>
                    {medianUnitsPerVisit != null
                      ? `Median: ${medianUnitsPerVisit.toFixed(1)} u/visit`
                      : ""}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </section>

      {/* Active Recommendation Actions Lifecycle */}
      <section className="spark-card p-5 space-y-3">
        <h2 className="display text-lg font-bold tab-num">
          Recommendation Action Decisions & Closed-Loop Verification ({actions.length})
        </h2>
        {actions.length === 0 ? (
          <p className="text-xs" style={META}>
            Act on a published store recommendation from Dashboard ("Where to go next") to create a tracked Rebook, Hold, or Restock decision.
          </p>
        ) : (
          <div className="space-y-3">
            {actions.map((act) => (
              <div
                key={act.uuid}
                className="p-4 rounded-xl space-y-2 text-xs"
                style={BORDER}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span
                      className="px-2.5 py-0.5 rounded-md font-bold mr-2"
                      style={OK_BANNER_STYLE}
                    >
                      {storeActionLabel(act.actionType as StoreActionTypeKind)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: act.storeKey,
                          storeName: act.storeLabel,
                          fallbackTitle: act.storeLabel,
                        })
                      }
                      className="font-bold text-sm hover:underline cursor-pointer"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {act.storeLabel}
                    </button>
                    <span className="ml-2 mono" style={META}>
                      {act.status} · {act.findingId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {act.linkedRequestUuid ? (
                      <Link
                        to={`/request/view/${act.linkedRequestUuid}`}
                        className="px-2 py-0.5 rounded-md text-xs font-semibold no-underline"
                        style={OK_BANNER_STYLE}
                      >
                        Linked request ↗
                      </Link>
                    ) : act.actionType === "rebook" ? (
                      <Link
                        to={`/requests/create?venue=${encodeURIComponent(act.storeLabel)}`}
                        className="spark-btn-ghost !px-2 !py-0.5 !text-xs font-semibold no-underline"
                      >
                        Schedule demo →
                      </Link>
                    ) : null}
                    {act.submissionCode && (
                      <a
                        href={providerSubmitUrl(act.submissionCode)}
                        target="_blank"
                        rel="noreferrer"
                        className="mono underline font-semibold"
                        style={{ color: "var(--spark-ok-ink)" }}
                      >
                        Field link {act.submissionCode}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4" style={META}>
                  {act.providerName && (
                    <span>
                      Provider: <strong>{act.providerName}</strong> (
                      {act.providerResponseStatus || "pending"})
                      {act.previousProviderName
                        ? ` · previously ${act.previousProviderName}`
                        : ""}
                    </span>
                  )}
                  {act.ownerEmail && (
                    <span>
                      Owner: <strong className="mono">{act.ownerEmail}</strong>
                    </span>
                  )}
                  {act.targetDate && <span className="tab-num">Target: {formatCalendarDate(act.targetDate)}</span>}
                  {act.holdReason && <span>Hold reason: {act.holdReason}</span>}
                  {act.nextReviewDate && (
                    <span className="tab-num">
                      Next review: {formatCalendarDate(act.nextReviewDate)}
                    </span>
                  )}
                </div>

                {/* Provider Accept/Decline */}
                {ws.viewerProviderUuid &&
                  ws.viewerProviderUuid === act.providerUuid &&
                  act.providerResponseStatus === "pending" && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          commitRespond({
                            variables: {
                              actionUuid: act.uuid,
                              decision: "accept",
                              note: "Confirmed crew availability",
                            },
                            onCompleted: () => bump(),
                          })
                        }
                        className="spark-btn-primary !px-3 !py-1 !text-xs"
                      >
                        Accept Rebook
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitRespond({
                            variables: {
                              actionUuid: act.uuid,
                              decision: "decline",
                              note: "No rep available in market",
                            },
                            onCompleted: () => bump(),
                          })
                        }
                        className="spark-btn-ghost !px-3 !py-1 !text-xs font-semibold"
                        style={{
                          color: "var(--spark-flag-ink)",
                          borderColor: "var(--spark-danger-border)",
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  )}

                {/* Brand Reassign Provider */}
                {ws.canApproveSpend &&
                  act.actionType === "rebook" &&
                  act.status !== "completed" &&
                  ws.providers.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        value={reassignProvByUuid[act.uuid] ?? ""}
                        onChange={(e) =>
                          setReassignProvByUuid((p) => ({
                            ...p,
                            [act.uuid]: e.target.value,
                          }))
                        }
                        className="spark-input px-2.5 py-1 rounded-lg text-xs"
                      >
                        <option value="">Reassign agency…</option>
                        {ws.providers.map((p) => (
                          <option key={p.uuid} value={p.uuid}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const nextP = reassignProvByUuid[act.uuid];
                          if (!nextP) return;
                          commitReassign({
                            variables: {
                              actionUuid: act.uuid,
                              newProviderUuid: nextP,
                              note: "Reassigned from Buyer Report",
                            },
                            onCompleted: () => {
                              setBanner(
                                "Reassigned provider while preserving full decision history.",
                              );
                              bump();
                            },
                          });
                        }}
                        className="spark-btn-ghost !px-3 !py-1 !text-xs font-semibold"
                      >
                        Reassign
                      </button>
                    </div>
                  )}

                {/* Complete Rebook Return Visit (close ROI loop) */}
                {act.actionType === "rebook" &&
                  act.status !== "completed" &&
                  (ws.canEditBrandOps ||
                    (ws.viewerProviderUuid &&
                      ws.viewerProviderUuid === act.providerUuid)) && (() => {
                    const isOpen = completingRebookUuid === act.uuid;
                    const form = rebookFormByUuid[act.uuid] ?? {
                      samplesDistributed: "",
                      consumersSampled: "",
                      repObservedUnits: "",
                      notes: "",
                    };
                    const updateField = (
                      field: keyof typeof form,
                      val: string,
                    ) => {
                      setRebookFormByUuid((prev) => ({
                        ...prev,
                        [act.uuid]: {
                          ...(prev[act.uuid] ?? {
                            samplesDistributed: "",
                            consumersSampled: "",
                            repObservedUnits: "",
                            notes: "",
                          }),
                          [field]: val,
                        },
                      }));
                    };
                    const parseOptInt = (raw: string): number | null => {
                      const trimmed = raw.trim();
                      if (!trimmed) return null;
                      const n = Number.parseInt(trimmed, 10);
                      return Number.isFinite(n) && n >= 0 ? n : null;
                    };
                    return (
                      <div className="pt-1 space-y-2">
                        {!isOpen ? (
                          <button
                            type="button"
                            onClick={() => setCompletingRebookUuid(act.uuid)}
                            className="spark-btn-primary !px-3 !py-1 !text-xs cursor-pointer"
                          >
                            Complete Rebook Outcome
                          </button>
                        ) : (
                          <form
                            className="rounded-lg p-3 space-y-2.5"
                            style={{
                              background: "var(--spark-surface-2)",
                              ...BORDER,
                            }}
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitCompleteRebook({
                                variables: {
                                  actionUuid: act.uuid,
                                  samplesDistributed: parseOptInt(
                                    form.samplesDistributed,
                                  ),
                                  consumersSampled: parseOptInt(
                                    form.consumersSampled,
                                  ),
                                  repObservedUnits: parseOptInt(
                                    form.repObservedUnits,
                                  ),
                                  customRecapId: null,
                                  notes: form.notes.trim(),
                                },
                                onCompleted: (resp, errors) => {
                                  const out = resp?.completeRebookStoreAction;
                                  if (errors?.length || !out?.ok) {
                                    setBanner(
                                      out?.error ||
                                        errors?.[0]?.message ||
                                        "Could not complete rebook outcome.",
                                    );
                                    return;
                                  }
                                  setCompletingRebookUuid(null);
                                  setBanner(
                                    `Completed rebook return visit for ${act.storeLabel} and closed ROI loop.`,
                                  );
                                  bump();
                                },
                                onError: (err) => {
                                  setBanner(
                                    err.message ||
                                      "Could not complete rebook outcome.",
                                  );
                                },
                              });
                            }}
                          >
                            <p className="font-semibold m-0">
                              Record return visit outcome ({act.storeLabel})
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="number"
                                min={0}
                                value={form.consumersSampled}
                                onChange={(e) =>
                                  updateField("consumersSampled", e.target.value)
                                }
                                placeholder="Consumers sampled"
                                className="spark-input px-2.5 py-1.5 rounded-lg text-xs tab-num"
                              />
                              <input
                                type="number"
                                min={0}
                                value={form.samplesDistributed}
                                onChange={(e) =>
                                  updateField(
                                    "samplesDistributed",
                                    e.target.value,
                                  )
                                }
                                placeholder="Samples handed out"
                                className="spark-input px-2.5 py-1.5 rounded-lg text-xs tab-num"
                              />
                              <input
                                type="number"
                                min={0}
                                value={form.repObservedUnits}
                                onChange={(e) =>
                                  updateField("repObservedUnits", e.target.value)
                                }
                                placeholder="Units sold"
                                className="spark-input px-2.5 py-1.5 rounded-lg text-xs tab-num"
                              />
                            </div>
                            <input
                              type="text"
                              value={form.notes}
                              onChange={(e) =>
                                updateField("notes", e.target.value)
                              }
                              placeholder="Return visit outcome notes (e.g. endcap secured, strong reorder pull-through)…"
                              className="spark-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                disabled={completingRebook}
                                className="spark-btn-primary !px-3 !py-1.5 !text-xs cursor-pointer disabled:opacity-50"
                              >
                                {completingRebook
                                  ? "Completing…"
                                  : "Mark Rebook Completed"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCompletingRebookUuid(null)}
                                className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })()}

                {/* Restock Verification */}
                {act.actionType === "restock" &&
                  act.status !== "completed" &&
                  ws.canEditBrandOps && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        value={restockNoteByUuid[act.uuid] ?? ""}
                        onChange={(e) =>
                          setRestockNoteByUuid((p) => ({
                            ...p,
                            [act.uuid]: e.target.value,
                          }))
                        }
                        placeholder="Verify restock note (e.g. grocery manager confirmed 6 cases stocked)…"
                        className="spark-input flex-1 min-w-0 w-full sm:w-auto sm:min-w-[240px] px-3 py-1.5 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const note = (
                            restockNoteByUuid[act.uuid] ?? ""
                          ).trim();
                          if (!note) return;
                          commitVerify({
                            variables: {
                              actionUuid: act.uuid,
                              verificationMethod: "note",
                              verificationNote: note,
                              followupVisitUuid: null,
                            },
                            onCompleted: () => {
                              setBanner("Verified store restock.");
                              bump();
                            },
                          });
                        }}
                        className="spark-btn-primary !px-3 !py-1.5 !text-xs"
                      >
                        Verify Restock
                      </button>
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
      </section>

      {tenantId ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <ShelfOosRadarCard
              tenantId={String(tenantId)}
              brandName={brandLabel}
              startDate={periodStart ?? report.periodStart}
              endDate={periodEnd ?? report.periodEnd}
              retailerFilter={retailerFilter}
              marketFilter={marketFilter}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}

      <BuyerPitchDeckShareCard
        brandName={brandLabel}
        periodStart={deckPeriod.periodStart}
        periodEnd={deckPeriod.periodEnd}
        retailerFilter={retailerFilter}
        onRetailerFilterChange={setRetailerFilter}
        marketFilter={marketFilter}
        onMarketFilterChange={setMarketFilter}
        providerUuid={providerUuid}
        retailerBanners={retailerBanners}
        markets={reportMarkets}
      />

      {canManageDigest && digestSheetOpen ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={digestSheetOpen}
            onOpenChange={setDigestSheetOpen}
            side="right"
            eyebrow={`Buyer report · ${brandLabel}`}
            title="Monday weekly buyer digest"
          >
            <div className="space-y-5">
              <div
                className="rounded-xl p-4 flex items-start justify-between gap-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="space-y-1">
                  <p
                    className="text-sm font-semibold m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Weekly Monday email with CSV
                  </p>
                  <p className="text-xs m-0" style={META}>
                    Opt-in email with this store-by-store buyer table attached as
                    CSV every Monday morning. Separate from the field-marketing
                    client weekly digest.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={digestEnabled}
                  aria-label="Enable Monday weekly buyer digest"
                  disabled={savingDigest}
                  onClick={() => {
                    const next = !digestEnabled;
                    commitDigest({
                      variables: {
                        enabled: next,
                        recipientEmails: digestEmails.trim() || null,
                      },
                      onCompleted: (r) => {
                        if (r.setBuyerWeeklyDigest.ok) {
                          setDigestEnabled(next);
                          setBanner(
                            next
                              ? "Weekly buyer digest enabled for Monday mornings."
                              : "Weekly buyer digest turned off.",
                          );
                          bump();
                        } else {
                          setBanner(
                            r.setBuyerWeeklyDigest.error ??
                              "Could not update buyer digest.",
                          );
                        }
                      },
                    });
                  }}
                  className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                  style={{
                    background: digestEnabled
                      ? "var(--spark-ok-ink)"
                      : "var(--spark-border)",
                  }}
                >
                  <span
                    className="inline-block h-5 w-5 rounded-full bg-white transition-transform"
                    style={{
                      transform: digestEnabled
                        ? "translateX(1.4rem)"
                        : "translateX(0.2rem)",
                    }}
                  />
                </button>
              </div>

              <label className="block text-xs space-y-1.5">
                <span className="font-medium" style={{ color: "var(--spark-text)" }}>
                  Recipients
                </span>
                <p className="text-xs m-0" style={META}>
                  Optional override. Leave blank to send to brand admins and
                  finance reviewers.
                </p>
                <input
                  value={digestEmails}
                  onChange={(e) => setDigestEmails(e.target.value)}
                  placeholder="buyer@brand.com, finance@brand.com"
                  className="spark-input w-full px-3 py-2 rounded-lg text-xs"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDigestSheetOpen(false)}
                  className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={savingDigest}
                  onClick={() => {
                    commitDigest({
                      variables: {
                        enabled: digestEnabled,
                        recipientEmails: digestEmails.trim(),
                      },
                      onCompleted: (r) => {
                        if (r.setBuyerWeeklyDigest.ok) {
                          setBanner("Saved buyer digest recipients.");
                          bump();
                          setDigestSheetOpen(false);
                        } else {
                          setBanner(
                            r.setBuyerWeeklyDigest.error ??
                              "Could not save recipients.",
                          );
                        }
                      },
                    });
                  }}
                  className="spark-btn-primary !px-4 !py-2 !text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingDigest ? "Saving…" : "Save recipients"}
                </button>
              </div>
            </div>
          </SparkSheet>
        </Suspense>
      ) : null}
    </div>
  );
};

const BuyerBannerMatrixBody: React.FC<{
  tenantId: string;
  scope: ActiveTerritoryScope;
  periodStart: string | null;
  periodEnd: string | null;
  activeRetailerFilter: string;
  onSelectBanner: (bannerLabel: string) => void;
  cacheBreaker: number;
  fetchKey: string | number;
}> = ({
  tenantId,
  scope,
  periodStart,
  periodEnd,
  activeRetailerFilter,
  onSelectBanner,
  cacheBreaker,
  fetchKey,
}) => {
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<CohortSortKey>("unitsSold");
  const [sortDir, setSortDir] = useState<CohortSortDir>("desc");

  const data = useLazyLoadQuery<CohortMatrixQueryType>(
    TenantCohortMatrixQuery,
    {
      tenantId,
      startDate: periodStart,
      endDate: periodEnd,
      groupBy: "retailer",
      ...territoryArgs,
    },
    {
      fetchPolicy: cacheBreaker > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );

  const matrix = data.tenantCohortMatrix;
  const allRows = useMemo(() => matrix?.rows ?? [], [matrix?.rows]);
  const rows = useMemo(
    () => sortAndFilterCohortRows(allRows, search, sortKey, sortDir),
    [allRows, search, sortKey, sortDir],
  );
  const benchmark = useMemo(
    () =>
      matrix
        ? computeCohortBenchmarkSummary({
            rows: allRows,
            totalVisits: matrix.totalVisits,
            totalConsumers: matrix.totalConsumers,
            totalUnitsSold: matrix.totalUnitsSold,
            overallConversionPct: matrix.overallConversionPct,
            targetMsrp: matrix.targetMsrp,
          })
        : null,
    [matrix, allRows],
  );

  const { maxVisits, maxConsumers, maxUnitsSold } = useMemo(() => {
    let visitsMax = 0;
    let consumersMax = 0;
    let unitsMax = 0;
    for (const r of rows) {
      if (r.visits > visitsMax) visitsMax = r.visits;
      if (r.consumers > consumersMax) consumersMax = r.consumers;
      if (r.unitsSold > unitsMax) unitsMax = r.unitsSold;
    }
    return {
      maxVisits: visitsMax,
      maxConsumers: consumersMax,
      maxUnitsSold: unitsMax,
    };
  }, [rows]);

  const handleSort = useCallback(
    (nextKey: CohortSortKey) => {
      if (sortKey === nextKey) {
        setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
      } else {
        setSortKey(nextKey);
        setSortDir(
          nextKey === "label" || nextKey === "costPerUnit" ? "asc" : "desc",
        );
      }
    },
    [sortKey],
  );

  if (!matrix || allRows.length === 0) {
    return (
      <section className="spark-card p-5">
        <SparkEmptyState
          illustration="reports-pos"
          illustrationSize="sm"
          title="No banner scorecard data in this window yet"
          body="Approved demo recaps across retailer banners will populate this side-by-side scorecard matrix automatically."
        />
      </section>
    );
  }

  const columns: ReadonlyArray<{
    key: CohortSortKey;
    label: string;
    align: "left" | "right";
  }> = [
    { key: "label", label: "Retailer banner", align: "left" },
    { key: "visits", label: "Visits", align: "right" },
    { key: "uniqueStores", label: "Stores", align: "right" },
    { key: "consumers", label: "Consumers", align: "right" },
    { key: "unitsSold", label: "Units Sold", align: "right" },
    { key: "conversionPct", label: "Conv %", align: "right" },
    { key: "avgUnitsPerDemo", label: "Avg u/demo", align: "right" },
    { key: "osaRatePct", label: "OSA %", align: "right" },
    { key: "avgShelfPrice", label: "Shelf Price", align: "right" },
    { key: "posLiftPct", label: "POS Lift %", align: "right" },
    { key: "costPerUnit", label: "Cost/Unit", align: "right" },
  ];

  const activeBannerLower = activeRetailerFilter.trim().toLowerCase();

  return (
    <section
      data-testid="buyer-banner-matrix-section"
      className="spark-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="display text-lg font-bold m-0 tab-num">
            Banner-vs-Banner Scorecard Matrix ({rows.length}
            {rows.length !== allRows.length ? ` of ${allRows.length}` : ""})
          </h2>
          <p className="text-xs m-0 mt-0.5 tab-num" style={META}>
            {matrix.totalVisits.toLocaleString("en-US")} visits ·{" "}
            {matrix.totalConsumers.toLocaleString("en-US")} consumers ·{" "}
            {matrix.totalUnitsSold.toLocaleString("en-US")} units sold
            {matrix.overallConversionPct != null
              ? ` · ${matrix.overallConversionPct}% overall conversion`
              : ""}
            {matrix.targetMsrp != null
              ? ` · Target MSRP $${matrix.targetMsrp.toFixed(2)}`
              : ""}
          </p>
        </div>

        <div className="spark-input flex items-center gap-2 rounded-lg px-2.5 py-1.5 min-w-0 w-full sm:w-auto sm:min-w-[200px] max-w-xs">
          <Search size={13} strokeWidth={1.75} style={META} aria-hidden="true" />
          <input
            type="search"
            data-testid="buyer-banner-matrix-search"
            aria-label="Filter retailer banners"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter banners…"
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: "var(--spark-text)" }}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear banner filter"
              className="bg-transparent border-0 p-0 cursor-pointer"
              style={META}
            >
              <X size={12} strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile stacked banner cards */}
      <div className="md:hidden space-y-3">
        {rows.length === 0 ? (
          <div className="py-6 text-center text-xs" style={META}>
            No retailer banners match “{search.trim()}”.{" "}
            <button
              type="button"
              onClick={() => setSearch("")}
              className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
              style={{ color: "var(--spark-text)" }}
            >
              Clear filter
            </button>
          </div>
        ) : (
          rows.map((r) => {
            const isLowSample = r.visits > 0 && r.visits < 3;
            const isCurrentlyFiltered =
              activeBannerLower.length > 0 &&
              r.label.toLowerCase() === activeBannerLower;
            return (
              <article
                key={r.cohortKey}
                className="rounded-xl p-3.5 space-y-2.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border:
                    "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className="text-sm font-semibold truncate m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {r.label}
                    </p>
                    <p className="text-xs tab-num m-0 mt-0.5" style={META}>
                      {r.visits} visit{r.visits === 1 ? "" : "s"} ·{" "}
                      {r.uniqueStores} store{r.uniqueStores === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isLowSample ? (
                      <span
                        className="px-1.5 py-0.5 rounded text-xs font-medium tab-num"
                        style={{
                          background: "var(--spark-surface)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        n={r.visits}
                      </span>
                    ) : null}
                    {isCurrentlyFiltered ? (
                      <span
                        className="px-1.5 py-0.5 rounded text-xs font-semibold"
                        style={OK_BANNER_STYLE}
                      >
                        Active
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs tab-num">
                  <div>
                    <p className="m-0" style={META}>
                      Units sold
                    </p>
                    <p className="m-0 font-semibold">
                      {r.unitsSold.toLocaleString("en-US")}
                    </p>
                  </div>
                  <div>
                    <p className="m-0" style={META}>
                      Conv % · Avg u/demo
                    </p>
                    <p className="m-0 font-semibold">
                      {r.conversionPct != null ? `${r.conversionPct}%` : "—"} ·{" "}
                      {r.avgUnitsPerDemo != null
                        ? r.avgUnitsPerDemo.toFixed(1)
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="m-0" style={META}>
                      OSA % · POS lift
                    </p>
                    <p className="m-0 font-semibold">
                      {r.osaRatePct != null ? `${r.osaRatePct}%` : "—"} ·{" "}
                      {r.posLiftPct != null
                        ? `${r.posLiftPct > 0 ? "+" : ""}${r.posLiftPct}%`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="m-0" style={META}>
                      Cost / unit
                    </p>
                    <p className="m-0 font-semibold">
                      {r.costPerUnit != null
                        ? `$${r.costPerUnit.toFixed(2)}`
                        : "—"}
                    </p>
                  </div>
                </div>
                <div
                  className="pt-2 flex justify-end"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectBanner(r.label)}
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Filter stores</span>
                    <ArrowRight size={11} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      <div className="hidden md:block max-h-[65vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
        <table className="w-full text-left text-xs">
          <thead
            className="sticky top-0 z-[2]"
            style={{
              background: "var(--spark-surface-2)",
              borderBottom: "1px solid var(--spark-border)",
            }}
          >
            <tr style={META}>
              {columns.map((col, idx) => {
                const active = sortKey === col.key;
                const isFirst = idx === 0;
                return (
                  <th
                    key={col.key}
                    aria-sort={
                      active
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                    className={`py-2 whitespace-nowrap ${
                      col.align === "right" ? "text-right px-2" : "text-left pl-3 pr-3"
                    } ${isFirst ? "sticky left-0 z-[3]" : ""}`.trim()}
                    style={
                      isFirst
                        ? { background: "var(--spark-surface-2)" }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline ${
                        col.align === "right" ? "justify-end ml-auto" : ""
                      }`}
                      style={{
                        color: active
                          ? "var(--spark-text)"
                          : "var(--spark-text-meta)",
                      }}
                    >
                      <span>{col.label}</span>
                      <ArrowUpDown size={11} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
              <th className="py-2 pl-2 pr-3 text-right whitespace-nowrap font-semibold">
                Drill-down
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-6 text-center text-xs" style={META}>
                  No retailer banners match “{search.trim()}”.{" "}
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isLowSample = r.visits > 0 && r.visits < 3;
                const visitsBarPct = computeMicroBarPct(r.visits, maxVisits);
                const consumersBarPct = computeMicroBarPct(
                  r.consumers,
                  maxConsumers,
                );
                const unitsBarPct = computeMicroBarPct(
                  r.unitsSold,
                  maxUnitsSold,
                );
                const isCurrentlyFiltered =
                  activeBannerLower.length > 0 &&
                  r.label.toLowerCase() === activeBannerLower;
                return (
                  <tr
                    key={r.cohortKey}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td
                      className="py-2.5 pl-3 pr-3 font-semibold sticky left-0 z-[1] max-w-[220px]"
                      style={{
                        background: "var(--spark-surface)",
                        color: "var(--spark-text)",
                      }}
                      title={r.label}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{r.label}</span>
                        {isLowSample ? (
                          <span
                            data-testid="banner-matrix-low-sample-badge"
                            className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium tab-num"
                            style={{
                              background: "var(--spark-surface-2)",
                              color: "var(--spark-text-meta)",
                              border: "1px solid var(--spark-border)",
                            }}
                            title="Low sample size (fewer than 3 visits)"
                          >
                            n={r.visits}
                          </span>
                        ) : null}
                        {isCurrentlyFiltered ? (
                          <span
                            className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold"
                            style={OK_BANNER_STYLE}
                          >
                            Active
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>{r.visits}</div>
                      <TableHairlineMeter
                        pct={visitsBarPct}
                        name="banner-visits"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right tab-num" style={META}>
                      {r.uniqueStores}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>{r.consumers.toLocaleString("en-US")}</div>
                      <TableHairlineMeter
                        pct={consumersBarPct}
                        name="banner-consumers"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums tab-num font-semibold">
                      <div>{r.unitsSold.toLocaleString("en-US")}</div>
                      <TableHairlineMeter
                        pct={unitsBarPct}
                        name="banner-units"
                        align="right"
                      />
                    </td>
                    <td
                      className="py-2.5 px-2 text-right tab-num font-semibold"
                      style={{
                        color: isLowSample
                          ? "var(--spark-text-meta)"
                          : r.conversionPct != null &&
                              (benchmark?.conversionPct == null ||
                                r.conversionPct >= benchmark.conversionPct)
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {r.conversionPct != null ? `${r.conversionPct}%` : "—"}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right tab-num"
                      style={isLowSample ? META : undefined}
                    >
                      {r.avgUnitsPerDemo != null
                        ? r.avgUnitsPerDemo.toFixed(1)
                        : "—"}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right tab-num"
                      style={{
                        color: isLowSample
                          ? "var(--spark-text-meta)"
                          : r.osaRatePct != null &&
                              benchmark?.osaRatePct != null &&
                              r.osaRatePct >= benchmark.osaRatePct
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {r.osaRatePct != null ? `${r.osaRatePct}%` : "—"}
                    </td>
                    <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                      {r.avgShelfPrice != null ? (
                        <>
                          <span>${r.avgShelfPrice.toFixed(2)}</span>
                          {r.priceVariancePct != null &&
                          Math.abs(r.priceVariancePct) >= 1 ? (
                            <span className="ml-1 text-xs" style={META}>
                              ({r.priceVariancePct > 0 ? "+" : ""}
                              {r.priceVariancePct}%)
                            </span>
                          ) : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right tab-num"
                      style={{
                        color:
                          !isLowSample &&
                          r.posLiftPct != null &&
                          r.posLiftPct > 0
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text-meta)",
                      }}
                    >
                      {r.posLiftPct != null
                        ? `${r.posLiftPct > 0 ? "+" : ""}${r.posLiftPct}%`
                        : "—"}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right tab-num"
                      style={{
                        color: isLowSample
                          ? "var(--spark-text-meta)"
                          : r.costPerUnit != null &&
                              benchmark?.costPerUnit != null &&
                              r.costPerUnit <= benchmark.costPerUnit
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {r.costPerUnit != null
                        ? `$${r.costPerUnit.toFixed(2)}`
                        : "—"}
                    </td>
                    <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        data-testid="banner-matrix-filter-stores-btn"
                        onClick={() => onSelectBanner(r.label)}
                        className="spark-btn-ghost !py-1 !px-2 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Filter stores</span>
                        <ArrowRight size={11} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {benchmark ? (
            <tfoot
              className="sticky bottom-0 z-[2]"
              style={{
                background: "var(--spark-surface-2)",
                borderTop: "2px solid var(--spark-border)",
              }}
            >
              <tr className="font-semibold">
                <td
                  className="py-2.5 pl-3 pr-3 sticky left-0 z-[3] whitespace-nowrap"
                  style={{ background: "var(--spark-surface-2)" }}
                >
                  Program Benchmark ({benchmark.cohortCount})
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.visits.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2 text-right tab-num" style={META}>
                  {benchmark.uniqueStores.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.consumers.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.unitsSold.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.conversionPct != null
                    ? `${benchmark.conversionPct}%`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.avgUnitsPerDemo != null
                    ? benchmark.avgUnitsPerDemo.toFixed(1)
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.osaRatePct != null
                    ? `${benchmark.osaRatePct}%`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                  {benchmark.avgShelfPrice != null
                    ? `$${benchmark.avgShelfPrice.toFixed(2)}`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.posLiftPct != null
                    ? `${benchmark.posLiftPct > 0 ? "+" : ""}${benchmark.posLiftPct}%`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num">
                  {benchmark.costPerUnit != null
                    ? `$${benchmark.costPerUnit.toFixed(2)}`
                    : "—"}
                </td>
                <td className="py-2.5 pl-2 pr-3 text-right" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
};

const VALID_BUYER_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);

function parseExplicitBuyerRangeParam(
  raw: string | null,
): PilotRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (VALID_BUYER_RANGES.has(clean as PilotRangeKey)) {
    return clean as PilotRangeKey;
  }
  if (clean === "30") return "30d";
  if (clean === "90") return "90d";
  return null;
}

function withBuyerPeriodQuery(
  tabs: readonly HubTabItem[],
  currentPath: string,
  range: PilotRangeKey,
  from: string,
  to: string,
): HubTabItem[] {
  const qs = new URLSearchParams();
  if (range !== "all") qs.set("range", range);
  if (range === "custom") {
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
  }
  const suffix = qs.toString();
  if (!suffix) return [...tabs];
  return tabs.map((tab) => {
    const paths = tab.matchPaths ?? [tab.to];
    if (paths.includes(currentPath)) return tab;
    const sep = tab.to.includes("?") ? "&" : "?";
    return { ...tab, to: `${tab.to}${sep}${suffix}` };
  });
}

export const BuyerReportPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [viewLens, setViewLens] = useState<"store" | "banner">(() =>
    searchParams.get("view") === "banner" ? "banner" : "store",
  );
  const [range, setRange] = useState<PilotRangeKey>(() => {
    const explicitUrl =
      parseExplicitBuyerRangeParam(searchParams.get("range")) ??
      parseExplicitBuyerRangeParam(searchParams.get("period"));
    if (explicitUrl) return explicitUrl;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      const mapped = periodToPilotPeriodKey(storedPeriod, "90d");
      return mapped === "180d" ? "90d" : mapped;
    }
    return "all";
  });
  const [customStart, setCustomStart] = useState(
    () => searchParams.get("from") ?? "",
  );
  const [customEnd, setCustomEnd] = useState(
    () => searchParams.get("to") ?? "",
  );
  const [retailerFilter, setRetailerFilter] = useState(
    () => searchParams.get("retailer") ?? "",
  );
  const [marketFilter, setMarketFilter] = useState(
    () => searchParams.get("market") ?? "",
  );
  const [debouncedRetailerFilter, setDebouncedRetailerFilter] = useState(
    () => searchParams.get("retailer") ?? "",
  );
  const [debouncedMarketFilter, setDebouncedMarketFilter] = useState(
    () => searchParams.get("market") ?? "",
  );
  const [providerUuid, setProviderUuid] = useState("");
  const [minVisits, setMinVisits] = useState(0);
  const [posMatchOnly, setPosMatchOnly] = useState(false);
  const [needsActionOnly, setNeedsActionOnly] = useState(false);
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const moreFiltersWrapRef = useRef<HTMLDivElement | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const prevSharedPeriodRef = useRef(sharedPeriod);

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod) return;
    const explicitUrl =
      parseExplicitBuyerRangeParam(searchParams.get("range")) ??
      parseExplicitBuyerRangeParam(searchParams.get("period"));
    if (explicitUrl === "custom" || range === "custom") return;
    const mapped = periodToPilotPeriodKey(sharedPeriod, "90d");
    const nextRange: PilotRangeKey = mapped === "180d" ? "90d" : mapped;
    if (nextRange !== range) {
      startTransition(() => setRange(nextRange));
    }
  }, [sharedPeriod, range, searchParams]);

  useDismissableLayer(
    moreFiltersOpen,
    () => setMoreFiltersOpen(false),
    moreFiltersWrapRef,
    { priority: LAYER_PRIORITY.POPOVER },
  );

  const activeMoreFiltersCount =
    (marketFilter.trim() ? 1 : 0) +
    (minVisits > 0 ? 1 : 0) +
    (posMatchOnly ? 1 : 0) +
    (needsActionOnly ? 1 : 0);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (k: string, v: string) => {
      if (v) next.set(k, v);
      else next.delete(k);
    };
    setOrDelete("range", range === "all" ? "" : range);
    setOrDelete("from", range === "custom" ? customStart.trim() : "");
    setOrDelete("to", range === "custom" ? customEnd.trim() : "");
    setOrDelete("retailer", debouncedRetailerFilter.trim());
    setOrDelete("market", debouncedMarketFilter.trim());
    setOrDelete("view", viewLens === "banner" ? "banner" : "");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    range,
    customStart,
    customEnd,
    debouncedRetailerFilter,
    debouncedMarketFilter,
    viewLens,
    searchParams,
    setSearchParams,
  ]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedRetailerFilter(retailerFilter);
        setDebouncedMarketFilter(marketFilter);
      });
    }, 300);
    return () => window.clearTimeout(t);
  }, [retailerFilter, marketFilter]);

  useEffect(() => {
    if (searchParams.get("deck") === "1") {
      const el = document.getElementById("buyer-deck-builder");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [searchParams]);

  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);

  const { periodStart, periodEnd } = useMemo(
    () => resolveBuyerReportPeriod(range, customStart, customEnd),
    [range, customStart, customEnd],
  );

  const handleExport = async (format: "csv" | "xlsx") => {
    setExportingFormat(format);
    try {
      const territoryArgs = territoryFilterArgs(scope);
      const res = await fetchQuery<ExportQueryType>(
        environment,
        PilotQueriesExportBuyerReportQuery,
        {
          format,
          periodStart,
          periodEnd,
          retailerFilter: retailerFilter || null,
          marketFilter: marketFilter || null,
          providerUuid: providerUuid || null,
          ...territoryArgs,
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      if (res?.exportWeeklyBuyerReport) {
        triggerExportDownload(
          range === "all"
            ? {
                ...res.exportWeeklyBuyerReport,
                filename: `buyer-store-report-all-time.${format}`,
              }
            : res.exportWeeklyBuyerReport,
        );
      }
    } finally {
      setExportingFormat(null);
    }
  };

  const hubTabs = useMemo(
    () =>
      withBuyerPeriodQuery(
        REPORTS_HUB_TABS,
        "/buyer-report",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );

  return (
    <div className="space-y-5 w-full spark-scale">
      <div data-present-hide="true" className="flex flex-wrap items-center gap-2">
        <SparkHubTabs tabs={hubTabs} ariaLabel="Analytics views" />
      </div>

      <SparkPageHeader
        title="Store performance, recommendations & actions"
        support="Store velocity, POS lift, and next-step notes."
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <PresentModeControl />
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport("csv")}
              className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download size={14} strokeWidth={1.75} />
              {exportingFormat === "csv" ? "Exporting…" : "Export CSV"}
            </button>
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport("xlsx")}
              className="spark-btn-primary !px-4 !py-2 !text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download size={14} strokeWidth={1.75} />
              {exportingFormat === "xlsx" ? "Building XLSX…" : "Export Buyer XLSX"}
            </button>
            <Link
              to="/setup-guide#saved-views"
              className="spark-btn-ghost !px-3 !py-2 !text-xs font-semibold no-underline"
            >
              Setup guide
            </Link>
          </div>
        }
      />

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => startTransition(() => setMode("national"))}
      />

      <div
        className="sticky top-0 z-20 spark-sticky-horizon py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
        style={SOLID_STICKY_BAR}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          <div
            data-testid="buyer-report-view-lens"
            className="overflow-x-auto max-w-full min-w-0"
          >
            <LeafTabs<"store" | "banner">
              size="sm"
              ariaLabel="Buyer report view"
              value={viewLens}
              onChange={(next) => startTransition(() => setViewLens(next))}
              options={[
                { key: "store", label: "By store" },
                { key: "banner", label: "By banner matrix" },
              ]}
            />
          </div>

          <div className="overflow-x-auto max-w-full min-w-0">
            <PilotPeriodBar
              range={range}
              onRangeChange={(next) => {
                const norm = normalizeSharedPeriod(next);
                if (norm) {
                  prevSharedPeriodRef.current = norm;
                  setSharedPeriod(norm);
                }
                startTransition(() => setRange(next));
              }}
              customStart={customStart}
              onCustomStartChange={(v) => startTransition(() => setCustomStart(v))}
              customEnd={customEnd}
              onCustomEndChange={(v) => startTransition(() => setCustomEnd(v))}
              ariaLabel="Buyer report date window"
            />
          </div>

          <span
            data-testid="buyer-report-channel-scope"
            title="Field events & festivals are excluded so per-door retail velocity stays accurate"
            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            In-Store &amp; On-Premise doors
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="relative flex items-center min-w-0 w-full sm:w-52">
            <Search
              size={12.5}
              strokeWidth={1.75}
              style={META}
              className="pointer-events-none absolute left-2.5"
              aria-hidden="true"
            />
            <input
              value={retailerFilter}
              onChange={(e) => {
                const v = e.target.value;
                startTransition(() => setRetailerFilter(v));
              }}
              placeholder="Retailer banner…"
              aria-label="Filter by retailer banner"
              className="spark-input w-full pl-7 pr-6 py-1.5 rounded-lg text-xs"
            />
            {retailerFilter ? (
              <button
                type="button"
                aria-label="Clear retailer banner filter"
                onClick={() => startTransition(() => setRetailerFilter(""))}
                className="absolute right-2 bg-transparent border-0 p-0 cursor-pointer inline-flex items-center"
                style={META}
              >
                <X size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            data-testid="toggle-saved-views-btn"
            aria-expanded={savedViewsOpen}
            onClick={() => setSavedViewsOpen((prev) => !prev)}
            className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            style={
              savedViewsOpen
                ? {
                    background: "var(--spark-selected-bg)",
                    color: "var(--spark-selected-ink)",
                    borderColor: "transparent",
                  }
                : undefined
            }
          >
            <Bookmark size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Saved views</span>
          </button>

          <div ref={moreFiltersWrapRef} className="relative">
            <button
              type="button"
              data-testid="buyer-more-filters-btn"
              aria-expanded={moreFiltersOpen}
              onClick={() => setMoreFiltersOpen((prev) => !prev)}
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={
                moreFiltersOpen || activeMoreFiltersCount > 0
                  ? {
                      background: "var(--spark-selected-bg)",
                      color: "var(--spark-selected-ink)",
                      borderColor: "transparent",
                    }
                  : undefined
              }
            >
              <SlidersHorizontal size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>More filters</span>
              {activeMoreFiltersCount > 0 ? (
                <span
                  data-testid="buyer-more-filters-badge"
                  className="px-1.5 py-0.5 rounded-full text-xs font-bold leading-none tab-num"
                  style={{
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }}
                >
                  {activeMoreFiltersCount}
                </span>
              ) : null}
            </button>

            {moreFiltersOpen ? (
              <div
                data-testid="buyer-more-filters-popover"
                role="dialog"
                aria-label="More buyer report filters"
                className="absolute right-0 top-full mt-2 z-40 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl p-3.5 space-y-3 text-xs"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0, 0, 0, 0.22))",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    More filters
                  </span>
                  {activeMoreFiltersCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        startTransition(() => {
                          setMarketFilter("");
                          setMinVisits(0);
                          setPosMatchOnly(false);
                          setNeedsActionOnly(false);
                        });
                      }}
                      className="text-xs font-semibold underline bg-transparent border-0 p-0 cursor-pointer"
                      style={META}
                    >
                      Clear all
                    </button>
                  ) : null}
                </div>

                <label className="block space-y-1">
                  <span className="font-medium" style={META}>
                    Market / city / state
                  </span>
                  <input
                    value={marketFilter}
                    onChange={(e) => {
                      const v = e.target.value;
                      startTransition(() => setMarketFilter(v));
                    }}
                    placeholder="Filter by market / city / state…"
                    className="spark-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium" style={META}>
                    Min visits
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    aria-label="Min visits"
                    value={minVisits > 0 ? String(minVisits) : ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw ? Number.parseInt(raw, 10) : 0;
                      setMinVisits(
                        Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
                      );
                    }}
                    placeholder="Any (0)"
                    className="spark-input w-full px-2.5 py-1.5 rounded-lg text-xs tab-num"
                  />
                </label>

                <div
                  className="space-y-2 pt-2"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                    <span style={{ color: "var(--spark-text)" }}>
                      POS match only
                    </span>
                    <input
                      type="checkbox"
                      checked={posMatchOnly}
                      onChange={(e) => setPosMatchOnly(e.target.checked)}
                      className="cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                    <span style={{ color: "var(--spark-text)" }}>
                      Needs action
                    </span>
                    <input
                      type="checkbox"
                      checked={needsActionOnly}
                      onChange={(e) => setNeedsActionOnly(e.target.checked)}
                      className="cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {savedViewsOpen && (
        <div className="mb-4">
          <SavedViewsDigestBar
            surface="buyer_report"
            defaultPlaceholder="Texas Whole Foods · Last 90d"
            currentFilters={{
              range,
              ...(customStart ? { customStart } : {}),
              ...(customEnd ? { customEnd } : {}),
              ...(retailerFilter ? { retailerFilter } : {}),
              ...(marketFilter ? { marketFilter } : {}),
              ...(providerUuid ? { providerUuid } : {}),
              ...(minVisits > 0 ? { minVisits: String(minVisits) } : {}),
              ...(posMatchOnly ? { posMatchOnly: "1" } : {}),
              ...(needsActionOnly ? { needsActionOnly: "1" } : {}),
              ...(scope.active && scope.states.length > 0
                ? { states: scope.states.join(",") }
                : {}),
              ...(scope.active && scope.chains.length > 0
                ? { chains: scope.chains.join(",") }
                : {}),
            }}
            onApply={(f) => {
              startTransition(() => {
                if (f.range) {
                  const nextRange = f.range as PilotRangeKey;
                  const norm = normalizeSharedPeriod(nextRange);
                  if (norm) {
                    prevSharedPeriodRef.current = norm;
                    setSharedPeriod(norm);
                  }
                  setRange(nextRange);
                }
                setCustomStart(f.customStart ?? "");
                setCustomEnd(f.customEnd ?? "");
                setRetailerFilter(f.retailerFilter ?? "");
                setMarketFilter(f.marketFilter ?? "");
                setProviderUuid(f.providerUuid ?? "");
                const parsedMin = f.minVisits
                  ? Number.parseInt(f.minVisits, 10)
                  : 0;
                setMinVisits(
                  Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 0,
                );
                setPosMatchOnly(f.posMatchOnly === "1");
                setNeedsActionOnly(f.needsActionOnly === "1");
                if (f.states !== undefined || f.chains !== undefined) {
                  const nextStates = (f.states ?? "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const nextChains = (f.chains ?? "")
                    .split(",")
                    .map((c) => c.trim())
                    .filter(Boolean);
                  useTerritoryStore.getState().setTerritory({
                    states: nextStates,
                    chains: nextChains,
                    mode:
                      nextStates.length > 0 || nextChains.length > 0
                        ? "territory"
                        : "national",
                  });
                }
              });
            }}
          />
        </div>
      )}

      {isPending ? <div className="spark-transition-hairline" aria-hidden="true" /> : null}

      <div className={isPending ? "spark-pending-dim" : undefined}>
        {viewLens === "banner" ? (
          tenantId ? (
            <ErrorBoundary key={tenantId ?? "none"}>
              <Suspense fallback={<PanelSkeleton label="Loading banner matrix" />}>
                <BuyerBannerMatrixBody
                  key={tenantId ?? "none"}
                  tenantId={String(tenantId)}
                  scope={scope}
                  periodStart={periodStart}
                  periodEnd={periodEnd}
                  activeRetailerFilter={retailerFilter}
                  onSelectBanner={(bannerLabel) => {
                    startTransition(() => {
                      setRetailerFilter(bannerLabel);
                      setDebouncedRetailerFilter(bannerLabel);
                      setViewLens("store");
                    });
                  }}
                  cacheBreaker={fetchKey}
                  fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <SparkEmptyState
              illustration="reports-pos"
              illustrationSize="sm"
              title="Select a workspace"
              body="Choose a brand workspace to compare banner-by-banner scorecard metrics."
            />
          )
        ) : (
          <Suspense fallback={<PanelSkeleton label="Loading buyer report" />}>
            <BuyerReportBody
              key={tenantId ?? "none"}
              scope={scope}
              periodStart={periodStart}
              periodEnd={periodEnd}
              retailerFilter={debouncedRetailerFilter}
              setRetailerFilter={(v) => setRetailerFilter(v)}
              marketFilter={debouncedMarketFilter}
              setMarketFilter={(v) => setMarketFilter(v)}
              providerUuid={providerUuid}
              setProviderUuid={(v) => startTransition(() => setProviderUuid(v))}
              minVisits={minVisits}
              posMatchOnly={posMatchOnly}
              needsActionOnly={needsActionOnly}
              onResetExtraFilters={() => {
                setMinVisits(0);
                setPosMatchOnly(false);
                setNeedsActionOnly(false);
              }}
              cacheBreaker={fetchKey}
              fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
              bump={() => startTransition(() => setFetchKey((k) => k + 1))}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
};

export default BuyerReportPage;
