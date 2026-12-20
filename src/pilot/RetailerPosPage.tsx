import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { parseLocaleNumber } from "@/utils";
import {
  ArrowUpDown,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Download,
  Presentation,
  Search,
  X,
} from "lucide-react";
import { LeafTabs } from "@/motion/LeafTabs";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { TableHairlineMeter } from "@/components/pages/reports/TableHairlineMeter";
import {
  computePosHaloMultiple,
  computePosLiftPct,
  formatCoveragePercent,
  formatHonestMoney,
} from "./pilotHelpers";
import {
  derivePrimaryPosRetailer,
  formatPosVelocityBrief,
} from "./retailerPosBriefHelpers";
import { PlanGateCallout } from "./PlanGateCallout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { SparkInfoTip } from "@/shared/SparkInfoTip";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import ChartBlock from "@/components/charts/ChartBlock";
import {
  barSeries,
  chartOptions,
  horizontalReferenceLinePlugin,
  peakIndex,
  valueLabels,
} from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import {
  REPORTS_HUB_TABS,
  STORE_BUYER_SUBTABS,
  type HubTabItem,
} from "@/shared/sparkHubNav";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import PilotPeriodBar from "./PilotPeriodBar";
import { SavedViewsDigestBar } from "./SavedViewsDigestBar";
import { resolvePilotPeriod, type PilotRangeKey } from "./pilotPeriodFilter";
import { PilotQueriesRetailerPosPageQuery } from "@/api/queries/PilotQueriesRetailerPosPageQuery";
import {
  PilotMutationsImportPosMutation,
  PilotMutationsLinkCrewPurchaseMutation,
  PilotMutationsResolvePosRowMutation,
  PilotMutationsSetContributionMutation,
  PilotMutationsUpsertPosFeedMutation,
} from "@/api/mutations/PilotRetailerPosMutations";
import type { PilotQueriesRetailerPosPageQuery as PosQueryType } from "@/api/queries/__generated__/PilotQueriesRetailerPosPageQuery.graphql";
import type { PilotMutationsImportPosMutation as ImportPosType } from "@/api/mutations/__generated__/PilotMutationsImportPosMutation.graphql";
import type { PilotMutationsResolvePosRowMutation as ResolvePosType } from "@/api/mutations/__generated__/PilotMutationsResolvePosRowMutation.graphql";
import type { PilotMutationsLinkCrewPurchaseMutation as CrewPurchaseType } from "@/api/mutations/__generated__/PilotMutationsLinkCrewPurchaseMutation.graphql";
import type { PilotMutationsSetContributionMutation as SetContribType } from "@/api/mutations/__generated__/PilotMutationsSetContributionMutation.graphql";
import type { PilotMutationsUpsertPosFeedMutation as UpsertFeedType } from "@/api/mutations/__generated__/PilotMutationsUpsertPosFeedMutation.graphql";
import {
  BulkResolvePosAliasesMutation,
  DeletePosFeedConfigMutation,
  SuggestPosAliasesWithAiMutation,
} from "@/api/mutations/PosAutomationMutations";
import type { PosAutomationMutationsDeletePosFeedConfigMutation } from "@/api/mutations/__generated__/PosAutomationMutationsDeletePosFeedConfigMutation.graphql";
import type { PosAutomationMutationsSuggestPosAliasesWithAiMutation } from "@/api/mutations/__generated__/PosAutomationMutationsSuggestPosAliasesWithAiMutation.graphql";
import type { PosAutomationMutationsBulkResolvePosAliasesMutation } from "@/api/mutations/__generated__/PosAutomationMutationsBulkResolvePosAliasesMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

type PosWeekFilterMode = "all" | "lifted" | "shared" | "missing_pos";

const haloValueLabels = valueLabels("all");
const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));

export const RetailerPosSkeleton: React.FC = () => (
  <div
    data-testid="retailer-pos-skeleton"
    aria-busy="true"
    aria-label="Loading POS analytics"
    className="space-y-6 w-full"
  >
    {/* 4-up KPI shimmer strip */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="spark-card p-4 space-y-2.5">
          <div className="skeleton-block h-3 w-24 rounded" />
          <div className="skeleton-block h-7 w-28 rounded-md" />
          <div className="skeleton-block h-3 w-32 rounded" />
        </div>
      ))}
    </div>

    {/* Chart card skeleton */}
    <div className="spark-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1.5">
          <div className="skeleton-block h-4 w-56 rounded" />
          <div className="skeleton-block h-3 w-40 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-7 w-28 rounded-lg" />
          <div className="skeleton-block h-7 w-24 rounded-lg" />
        </div>
      </div>
      <div className="skeleton-block h-[220px] w-full rounded-xl" />
    </div>

    {/* 6-row table skeleton */}
    <div className="spark-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="skeleton-block h-5 w-64 rounded" />
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-8 w-44 rounded-lg" />
          <div className="skeleton-block h-8 w-24 rounded-lg" />
        </div>
      </div>
      <div
        className="rounded-lg overflow-hidden"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-3 py-3"
            style={{
              borderTop: row > 0 ? "1px solid var(--spark-border)" : undefined,
            }}
          >
            <div className="skeleton-block h-4 w-44 rounded" />
            <div className="skeleton-block h-4 w-20 rounded hidden sm:block" />
            <div className="skeleton-block h-4 w-16 rounded" />
            <div className="skeleton-block h-4 w-16 rounded" />
            <div className="skeleton-block h-4 w-16 rounded hidden md:block" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const PosMetricExplainer: React.FC<{
  id: string;
  term: string;
  summary: string;
  formula?: string;
}> = ({ id, term, summary, formula }) => (
  <span data-testid={`pos-explainer-${id}`} className="inline-flex items-center">
    <SparkInfoTip
      label={`Explain ${term}`}
      note={formula ? `${term}: ${summary} (${formula})` : `${term}: ${summary}`}
    />
  </span>
);

function downloadPosCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const PosBody: React.FC<{
  tenantId: string | null;
  brandName: string;
  scope: ActiveTerritoryScope;
  periodStart: string | null;
  periodEnd: string | null;
  cacheBreaker: number;
  fetchKey: string | number;
  bump: () => void;
}> = ({
  tenantId,
  brandName,
  scope,
  periodStart,
  periodEnd,
  cacheBreaker,
  fetchKey,
  bump,
}) => {
  const appearance = useAppearance();
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const showAlert = useAlertStore((s) => s.showAlert);
  const [briefCopied, setBriefCopied] = useState(false);
  const [weekSearch, setWeekSearch] = useState("");
  const [weekFilterMode, setWeekFilterMode] =
    useState<PosWeekFilterMode>("all");
  const [weekSortKey, setWeekSortKey] = useState<
    "store" | "week" | "demos" | "rep" | "rawPos" | "adjPos" | "halo" | "lift" | "roi"
  >("adjPos");
  const [weekSortDir, setWeekSortDir] = useState<"asc" | "desc">("desc");
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<PosQueryType>(
    PilotQueriesRetailerPosPageQuery,
    {
      periodStart,
      periodEnd,
      contributionPerUnit: null,
      ...territoryArgs,
    },
    {
      fetchPolicy: cacheBreaker > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ws = data?.workspaceOverview;
  const pos = data?.retailerPosDashboard;
  const automation = data?.posAutomationWorkspace ?? {
    presets: [],
    feeds: [],
    recentDrops: [],
  };
  const visits = data?.canonicalVisits ?? [];

  const [commitImport, importing] = useMutation<ImportPosType>(
    PilotMutationsImportPosMutation,
  );
  const [commitResolve] = useMutation<ResolvePosType>(
    PilotMutationsResolvePosRowMutation,
  );
  const [commitCrew, linkingCrew] = useMutation<CrewPurchaseType>(
    PilotMutationsLinkCrewPurchaseMutation,
  );
  const [commitContrib] = useMutation<SetContribType>(
    PilotMutationsSetContributionMutation,
  );
  const [commitFeed, savingFeed] = useMutation<UpsertFeedType>(
    PilotMutationsUpsertPosFeedMutation,
  );
  const [commitDeleteFeed] =
    useMutation<PosAutomationMutationsDeletePosFeedConfigMutation>(
      DeletePosFeedConfigMutation,
    );
  const [commitSuggestAliases, suggestingAliases] =
    useMutation<PosAutomationMutationsSuggestPosAliasesWithAiMutation>(
      SuggestPosAliasesWithAiMutation,
    );
  const [commitBulkAliases, applyingAliases] =
    useMutation<PosAutomationMutationsBulkResolvePosAliasesMutation>(
      BulkResolvePosAliasesMutation,
    );

  const [bannerName, setBannerName] = useState("");
  const [presetKey, setPresetKey] = useState("");
  const [feedSourceKind, setFeedSourceKind] = useState("email_drop");
  const [feedCompleteness, setFeedCompleteness] = useState("complete");
  const [filename, setFilename] = useState("pos_weekly.csv");
  const [csvText, setCsvText] = useState("");
  const [feedNotes, setFeedNotes] = useState("");
  const [aiSuggestions, setAiSuggestions] = useState<
    Array<{
      kind: string;
      rawKey: string;
      rowCount: number;
      suggestedId: number;
      suggestedLabel: string;
      confidence: number;
      reason: string;
    }>
  >([]);
  const [aiSource, setAiSource] = useState<string | null>(null);
  const [contribInput, setContribInput] = useState(
    ws?.defaultContributionPerUnit ?? "",
  );

  const [crewVisitUuid, setCrewVisitUuid] = useState(visits[0]?.uuid ?? "");
  const [crewProductId, setCrewProductId] = useState(
    ws?.products[0]?.id ? String(ws.products[0].id) : "",
  );
  const [crewUnits, setCrewUnits] = useState("");
  const [crewRef, setCrewRef] = useState("");

  const [rowStoreMap, setRowStoreMap] = useState<Record<string, string>>({});
  const [rowProdMap, setRowProdMap] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const weekFilterCounts = useMemo(() => {
    const raw = pos?.storeWeeks ?? [];
    let lifted = 0;
    let shared = 0;
    let missingPos = 0;
    for (const sw of raw) {
      if (
        sw.incrementalLiftUnits != null &&
        sw.incrementalLiftUnits !== "" &&
        Number(sw.incrementalLiftUnits) > 0
      ) {
        lifted += 1;
      }
      if (sw.sharedStoreWeek) shared += 1;
      if (sw.adjustedRegisterUnits == null) missingPos += 1;
    }
    return {
      all: raw.length,
      lifted,
      shared,
      missing_pos: missingPos,
    };
  }, [pos?.storeWeeks]);

  const filteredSortedStoreWeeks = useMemo(() => {
    const raw = pos?.storeWeeks ?? [];
    const byMode = raw.filter((sw) => {
      if (weekFilterMode === "lifted") {
        return (
          sw.incrementalLiftUnits != null &&
          sw.incrementalLiftUnits !== "" &&
          Number(sw.incrementalLiftUnits) > 0
        );
      }
      if (weekFilterMode === "shared") return Boolean(sw.sharedStoreWeek);
      if (weekFilterMode === "missing_pos") {
        return sw.adjustedRegisterUnits == null;
      }
      return true;
    });
    const q = weekSearch.trim().toLowerCase();
    const filtered = q
      ? byMode.filter(
          (sw) =>
            sw.storeLabel.toLowerCase().includes(q) ||
            sw.weekStart.toLowerCase().includes(q),
        )
      : byMode;
    const dir = weekSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (weekSortKey) {
        case "store":
          return a.storeLabel.localeCompare(b.storeLabel) * dir;
        case "week":
          return a.weekStart.localeCompare(b.weekStart) * dir;
        case "demos":
          return (a.demoCount - b.demoCount) * dir;
        case "rep":
          return (a.repObservedUnits - b.repObservedUnits) * dir;
        case "rawPos":
          return ((a.registerUnits ?? -1) - (b.registerUnits ?? -1)) * dir;
        case "halo": {
          const ah = computePosHaloMultiple(a.adjustedRegisterUnits, a.repObservedUnits) ?? -1;
          const bh = computePosHaloMultiple(b.adjustedRegisterUnits, b.repObservedUnits) ?? -1;
          return (ah - bh) * dir;
        }
        case "lift": {
          const al =
            a.incrementalLiftUnits != null && a.incrementalLiftUnits !== ""
              ? Number(a.incrementalLiftUnits)
              : Number.NEGATIVE_INFINITY;
          const bl =
            b.incrementalLiftUnits != null && b.incrementalLiftUnits !== ""
              ? Number(b.incrementalLiftUnits)
              : Number.NEGATIVE_INFINITY;
          return (al - bl) * dir;
        }
        case "roi": {
          const ar =
            a.roi != null && a.roi !== ""
              ? Number(a.roi)
              : Number.NEGATIVE_INFINITY;
          const br =
            b.roi != null && b.roi !== ""
              ? Number(b.roi)
              : Number.NEGATIVE_INFINITY;
          return (ar - br) * dir;
        }
        case "adjPos":
        default:
          return ((a.adjustedRegisterUnits ?? -1) - (b.adjustedRegisterUnits ?? -1)) * dir;
      }
    });
  }, [pos?.storeWeeks, weekFilterMode, weekSearch, weekSortKey, weekSortDir]);

  const storeWeekTotals = useMemo(() => {
    let demos = 0;
    let rep = 0;
    let rawPos = 0;
    let hasRaw = false;
    let adjPos = 0;
    let hasAdj = false;
    let lift = 0;
    let hasLift = false;
    for (const sw of filteredSortedStoreWeeks) {
      demos += sw.demoCount;
      rep += sw.repObservedUnits;
      if (sw.registerUnits != null) {
        rawPos += sw.registerUnits;
        hasRaw = true;
      }
      if (sw.adjustedRegisterUnits != null) {
        adjPos += sw.adjustedRegisterUnits;
        hasAdj = true;
      }
      if (sw.incrementalLiftUnits != null && sw.incrementalLiftUnits !== "") {
        const liftNum = Number(sw.incrementalLiftUnits);
        if (Number.isFinite(liftNum)) {
          lift += liftNum;
          hasLift = true;
        }
      }
    }
    return {
      demos,
      rep,
      rawPos: hasRaw ? rawPos : null,
      adjPos: hasAdj ? adjPos : null,
      halo: computePosHaloMultiple(hasAdj ? adjPos : null, rep),
      lift: hasLift ? lift : null,
    };
  }, [filteredSortedStoreWeeks]);

  const { maxRegisterUnits, maxAdjustedUnits } = useMemo(() => {
    let maxRaw = 0;
    let maxAdj = 0;
    for (const sw of filteredSortedStoreWeeks) {
      if (sw.registerUnits != null && sw.registerUnits > maxRaw) {
        maxRaw = sw.registerUnits;
      }
      if (sw.adjustedRegisterUnits != null && sw.adjustedRegisterUnits > maxAdj) {
        maxAdj = sw.adjustedRegisterUnits;
      }
    }
    return { maxRegisterUnits: maxRaw, maxAdjustedUnits: maxAdj };
  }, [filteredSortedStoreWeeks]);

  const toggleWeekSort = (
    nextKey:
      | "store"
      | "week"
      | "demos"
      | "rep"
      | "rawPos"
      | "adjPos"
      | "halo"
      | "lift"
      | "roi",
  ) => {
    if (weekSortKey === nextKey) {
      setWeekSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setWeekSortKey(nextKey);
      setWeekSortDir(nextKey === "store" || nextKey === "week" ? "asc" : "desc");
    }
  };

  const haloBaseline = pos?.halo?.baselineAvgUnits ?? null;
  const haloBaselinePlugin = useMemo(() => {
    void appearance;
    if (
      typeof haloBaseline !== "number" ||
      !Number.isFinite(haloBaseline) ||
      haloBaseline <= 0
    ) {
      return null;
    }
    return horizontalReferenceLinePlugin({
      value: haloBaseline,
      label: `Baseline ${haloBaseline} u/wk`,
      axis: "y",
    });
  }, [haloBaseline, appearance]);

  if (!ws || !pos) {
    return <RetailerPosSkeleton />;
  }

  const handleFile = async (f: File | null) => {
    if (!f) return;
    setFilename(f.name);
    setCsvText(await f.text());
  };

  const handleCopyVelocityBrief = async () => {
    const brief = formatPosVelocityBrief(pos, {
      brandName,
      periodStart,
      periodEnd,
      territoryLabel: scope.active ? scope.summaryLabel : undefined,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("POS velocity & halo brief copied.", "success");
    } catch {
      showAlert("Could not copy POS brief to clipboard.", "warning");
    }
  };

  const handleOpenBuyerDeck = () => {
    const retailer = derivePrimaryPosRetailer(pos, scope.chains);
    const market =
      scope.active && scope.states.length === 1 ? scope.states[0] : "";
    useBuyerPackStore.getState().openBuyerPack({
      tenantId,
      brandName,
      retailer,
      market,
      startDate: periodStart ?? undefined,
      endDate: periodEnd ?? undefined,
    });
  };

  return (
    <div className="space-y-6 w-full">
      {pos.planGated ? (
        <PlanGateCallout
          title="Retailer POS Sales Lift & ROI Measurement"
          message={pos.planUpgradeMessage}
          requiredPlan={pos.requiredPlan}
        />
      ) : null}

      {feedback && (
        <div
          className="p-3 rounded-lg text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {feedback}
        </div>
      )}

      {/* Honest Empty State when no POS feed exists */}
      {!pos.available ? (
        <section
          className="spark-card p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          <SparkIllustration kind="reports-pos" size="sm" className="shrink-0" />
          <div className="space-y-2 min-w-0">
            <p
              className="text-xs font-semibold m-0"
              style={{ color: "var(--spark-warn-badge-ink)" }}
            >
              Retailer sales unavailable
            </p>
            <h2 className="display text-lg font-bold m-0">
              {pos.unavailableMessage ?? "Retailer sales unavailable"}
            </h2>
            <p className="text-xs m-0" style={META}>
              Upload a permissioned retailer POS CSV below (Store × SKU × Week) to unlock register sales coverage, crew-purchase adjusted velocity, and baseline-gated ROI.
            </p>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs m-0" style={META}>
              Share verified register velocity &amp; halo lift directly with retail buyers.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="pos-copy-velocity-brief-btn"
                onClick={() => void handleCopyVelocityBrief()}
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
                    <span>Copy POS Velocity Brief</span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="pos-open-buyer-deck-btn"
                onClick={handleOpenBuyerDeck}
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Presentation size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Package into Buyer Deck</span>
              </button>
            </div>
          </div>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="spark-card p-4 min-w-0">
            <p className="text-xs font-medium" style={META}>
              Feed Coverage
            </p>
            <p
              className="display text-lg sm:text-xl font-bold tab-num mt-1"
              style={{ color: "var(--spark-ok-ink)", letterSpacing: "-0.025em" }}
            >
              {pos.matchedStoreSkuWeeks}/{pos.eligibleStoreSkuWeeks} (
              {formatCoveragePercent(pos.coverageRatio)})
            </p>
            <p className="text-xs mt-1" style={META}>
              Store × SKU × week cells
            </p>
          </div>

          <div className="spark-card p-4 min-w-0">
            <p className="text-xs font-medium" style={META}>
              Rep-Observed vs Raw POS
            </p>
            <p
              className="display text-lg sm:text-xl font-bold tab-num mt-1"
              style={{ letterSpacing: "-0.025em" }}
            >
              {pos.repObservedUnits} vs {pos.registerUnits ?? "—"}
            </p>
            <p className="text-xs mt-1 tab-num inline-flex items-center gap-1" style={META}>
              <span>Crew bought: -{pos.crewPurchasedUnits} units</span>
              <PosMetricExplainer
                id="crew-bought"
                term="Crew bought"
                summary="Units bought at the register by the demo crew to stock the sampling table. Subtracted from Adjusted POS so sample-stock purchases never inflate consumer sales."
              />
            </p>
          </div>

          <div className="spark-card p-4 min-w-0">
            <p className="text-xs font-medium inline-flex items-center gap-1" style={META}>
              <span>Adjusted POS Units</span>
              <PosMetricExplainer
                id="adjusted-pos"
                term="Adjusted POS"
                summary="Total retailer register units minus any linked crew-bought sampling units, keeping raw POS totals intact for audit."
                formula="Adjusted POS = Raw register POS − Crew bought"
              />
            </p>
            <p
              className="display text-lg sm:text-xl font-bold tab-num mt-1"
              style={{ letterSpacing: "-0.025em" }}
            >
              {pos.adjustedRegisterUnits ?? "—"}
            </p>
            <p className="text-xs mt-1" style={META}>
              Raw register preserved intact
            </p>
          </div>

          <div className="spark-card p-4 min-w-0">
            <p className="text-xs font-medium inline-flex items-center gap-1" style={META}>
              <span>Incremental Lift</span>
              <PosMetricExplainer
                id="withheld"
                term="Withheld lift & ROI"
                summary="Incremental lift and ROI stay Withheld until pre-demo baseline weeks and complete shift cost coverage exist—Spark never invents estimates."
              />
            </p>
            <p
              className="display text-lg sm:text-xl font-bold tab-num mt-1"
              style={{ letterSpacing: "-0.025em" }}
            >
              {pos.incrementalLiftUnits
                ? `${pos.incrementalLiftUnits} units`
                : "Withheld"}
            </p>
            <p className="text-xs mt-1 tab-num" style={META}>
              {pos.liftWithheldReason ??
                `Observed diff: ${pos.observedVsBaselineDiff ?? "—"}`}
            </p>
          </div>

          <div className="spark-card p-4 min-w-0">
            <p className="text-xs font-medium inline-flex items-center gap-1" style={META}>
              <span>Contribution & ROI</span>
              <PosMetricExplainer
                id="roi-withheld"
                term="Why ROI may show Withheld"
                summary="ROI requires both verified incremental lift over a clean pre-demo baseline and a configured contribution margin per unit."
              />
            </p>
            <p
              className="display text-lg sm:text-xl font-bold tab-num mt-1"
              style={{ color: "var(--spark-ok-ink)", letterSpacing: "-0.025em" }}
            >
              {pos.roi != null ? `${pos.roi}x` : "Withheld"}
            </p>
            <p className="text-xs mt-1 tab-num" style={META}>
              {pos.roiWithheldReason ??
                `Contribution: ${formatHonestMoney(pos.incrementalContribution)}`}
            </p>
          </div>
        </section>
        </div>
      )}

      {/* Live 2–4 Week POS Halo & Lift Trajectory */}
      {pos.halo?.available && pos.halo.weeks.length > 0 ? (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="display text-base font-bold inline-flex items-center gap-1.5">
                <span>2–4 Week POS Halo &amp; Lift Trajectory</span>
                <PosMetricExplainer
                  id="halo-multiple"
                  term="Halo Multiple (POS ÷ Rep)"
                  summary="Measures store-wide lift beyond shoppers sampled directly at the demo table—comparing total weekly Adjusted POS units against rep-observed units sold during the shift."
                  formula="Halo Multiple = Adjusted POS ÷ Rep-observed units"
                />
              </h2>
              <p className="text-xs mt-0.5 tab-num" style={META}>
                {pos.halo.note || `Averaged across ${pos.halo.matchedStores} matched demo stores`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs tab-num">
              {pos.halo.baselineAvgUnits != null ? (
                <span
                  className="px-2.5 py-1 rounded-lg font-medium"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  Pre-demo baseline: {pos.halo.baselineAvgUnits} u/wk
                </span>
              ) : null}
              {pos.halo.demoWeekLiftPct != null ? (
                <span className="px-2.5 py-1 rounded-lg font-semibold" style={OK_BANNER_STYLE}>
                  Demo week: {pos.halo.demoWeekLiftPct > 0 ? "+" : ""}
                  {pos.halo.demoWeekLiftPct}%
                </span>
              ) : null}
              {pos.halo.postDemoHaloPct != null ? (
                <span className="px-2.5 py-1 rounded-lg font-semibold" style={OK_BANNER_STYLE}>
                  Weeks +1–+4 halo: {pos.halo.postDemoHaloPct > 0 ? "+" : ""}
                  {pos.halo.postDemoHaloPct}%
                </span>
              ) : null}
            </div>
          </div>
          <ChartBlock
            title="Avg weekly register units around demo week"
            height={220}
            categoryHeader="Period"
            valueHeader="Avg register units"
            secondaryHeader="Lift vs baseline"
            tableRows={pos.halo.weeks.map((w) => ({
              label: w.label,
              value: w.avgUnits,
              secondary:
                w.liftPct != null
                  ? `${w.liftPct > 0 ? "+" : ""}${w.liftPct}% (${w.storeWeeks} store-wks)`
                  : `${w.storeWeeks} store-wks`,
            }))}
          >
            <Suspense fallback={null}>
              <LazyBarCanvas
                data={{
                  labels: pos.halo.weeks.map((w) => w.label),
                  datasets: [
                    barSeries({
                      label: "Avg register units",
                      data: pos.halo.weeks.map((w) => w.avgUnits),
                      emphasis: peakIndex(pos.halo.weeks.map((w) => w.avgUnits)),
                    }),
                  ],
                }}
                options={chartOptions<"bar">()}
                plugins={[
                  haloValueLabels,
                  ...(haloBaselinePlugin ? [haloBaselinePlugin] : []),
                ]}
              />
            </Suspense>
          </ChartBlock>
        </section>
      ) : null}

      {/* Upload POS CSV + Crew Purchase Adjustment + Contribution Margin */}
      {ws.canManagePos && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            className="spark-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!csvText.trim()) return;
              commitImport({
                variables: {
                  retailerBanner: bannerName.trim(),
                  csvText,
                  filename,
                  feedCompleteness,
                  columnMapJson: null,
                  presetKey: presetKey || null,
                },
                onCompleted: (r) => {
                  if (r.importRetailerPosSales.ok) {
                    setFeedback(
                      "Imported permissioned POS feed (prior overlapping feed superseded cleanly).",
                    );
                    setCsvText("");
                    bump();
                  } else {
                    setFeedback(
                      r.importRetailerPosSales.error ?? "POS import failed.",
                    );
                  }
                },
              });
            }}
          >
            <h2 className="display text-base font-bold">
              Upload Permissioned Retailer POS CSV
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                required
                value={bannerName}
                onChange={(e) => setBannerName(e.target.value)}
                placeholder="Retailer banner (e.g. FreshMart)"
                className="spark-input px-3 py-2 rounded-lg text-xs"
              />
              <select
                value={feedCompleteness}
                onChange={(e) => setFeedCompleteness(e.target.value)}
                className="spark-input px-3 py-2 rounded-lg text-xs"
              >
                <option value="complete">Complete weekly feed</option>
                <option value="partial">Partial feed</option>
                <option value="delayed">Delayed feed</option>
              </select>
              <label className="sm:col-span-2 text-xs space-y-1">
                <span style={META}>Portal preset (optional)</span>
                <select
                  value={presetKey}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPresetKey(next);
                    const preset = automation.presets.find((p) => p.key === next);
                    if (preset?.defaultBanner && !bannerName.trim()) {
                      setBannerName(preset.defaultBanner);
                    }
                  }}
                  className="spark-input w-full px-3 py-2 rounded-lg text-xs"
                >
                  <option value="">Auto-detect headers</option>
                  {automation.presets.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[var(--spark-border)] file:text-xs file:font-semibold file:bg-[var(--spark-surface-2)] file:text-[var(--spark-text)]"
              style={{ color: "var(--spark-text)" }}
            />
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="retailer,store_id,store_name,city,state,sku,week_start,units_sold,baseline_units"
              className="spark-input w-full p-2.5 rounded-lg text-xs mono"
            />
            <button
              type="submit"
              disabled={importing || !csvText.trim()}
              className="spark-btn-primary !px-4 !py-2 !text-xs"
            >
              {importing ? "Importing POS…" : "Import Retailer POS"}
            </button>
          </form>

          <div className="space-y-4">
            <form
              className="spark-card p-5 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!crewVisitUuid || !crewProductId || !crewUnits) return;
                commitCrew({
                  variables: {
                    visitUuid: crewVisitUuid,
                    productId: Number(crewProductId),
                    unitsPurchased: Number(crewUnits),
                    purchaseDate: null,
                    retailerBanner: bannerName,
                    transactionRef: crewRef.trim(),
                  },
                  onCompleted: (r) => {
                    if (r.linkCrewPurchaseAdjustment.ok) {
                      setCrewUnits("");
                      setCrewRef("");
                      setFeedback(
                        "Linked crew purchase adjustment (subtracted from adjusted POS without mutating raw register units).",
                      );
                      bump();
                    } else {
                      setFeedback(
                        r.linkCrewPurchaseAdjustment.error ?? "Failed to link crew purchase.",
                      );
                    }
                  },
                });
              }}
            >
              <h2 className="display text-base font-bold">
                Link Demo Crew Product Purchase Adjustment
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <select
                  value={crewVisitUuid}
                  onChange={(e) => setCrewVisitUuid(e.target.value)}
                  className="spark-input sm:col-span-2 px-3 py-2 rounded-lg text-xs"
                >
                  <option value="">Select visit…</option>
                  {visits.map((v) => (
                    <option key={v.uuid} value={v.uuid}>
                      {v.storeLabel} · {v.visitDate}
                    </option>
                  ))}
                </select>
                <select
                  value={crewProductId}
                  onChange={(e) => setCrewProductId(e.target.value)}
                  className="spark-input px-3 py-2 rounded-lg text-xs"
                >
                  <option value="">Select SKU…</option>
                  {ws.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={crewUnits}
                  onChange={(e) => setCrewUnits(e.target.value)}
                  placeholder="Units bought at register"
                  className="spark-input px-3 py-2 rounded-lg text-xs tab-num"
                />
              </div>
              <button
                type="submit"
                disabled={linkingCrew}
                className="spark-btn-primary !px-3 !py-1.5 !text-xs"
              >
                Link Crew Purchase
              </button>
            </form>

            <form
              className="spark-card p-4 flex flex-wrap items-center gap-2 text-xs"
              onSubmit={(e) => {
                e.preventDefault();
                if (!contribInput.trim()) return;
                const parsedContrib = parseLocaleNumber(contribInput);
                if (parsedContrib === null || parsedContrib < 0) {
                  setFeedback("Enter a valid contribution margin per unit.");
                  return;
                }
                commitContrib({
                  variables: { contributionPerUnit: parsedContrib.toFixed(2) },
                  onCompleted: (r) => {
                    if (r.setWorkspaceDefaultContribution.ok) {
                      setFeedback("Updated contribution margin per unit.");
                      bump();
                    }
                  },
                });
              }}
            >
              <span style={META}>Contribution Margin / Unit ($):</span>
              <input
                type="text"
                inputMode="decimal"
                value={contribInput}
                onChange={(e) => setContribInput(e.target.value)}
                placeholder="2.40"
                className="spark-input w-28 px-3 py-1.5 rounded-lg text-xs tab-num"
              />
              <button
                type="submit"
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
              >
                Save Margin
              </button>
            </form>
          </div>
        </div>
      )}

      {ws.canManagePos && (
        <section className="spark-card p-5 space-y-4">
          <div>
            <h2 className="display text-base font-bold">
              Automated POS feed (email / webhook drop)
            </h2>
            <p className="text-xs mt-1" style={META}>
              Forward weekly SPINS, UNFI, KeHE, or Whole Foods CSV emails directly
              to your feed&apos;s forwarding address (or POST to the drop URL) and
              Spark imports through the same versioned matcher automatically.
            </p>
          </div>
          <form
            className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bannerName.trim()) return;
              commitFeed({
                variables: {
                  retailerBanner: bannerName.trim(),
                  presetKey: presetKey || "",
                  sourceKind: feedSourceKind,
                  enabled: true,
                  defaultFeedCompleteness: feedCompleteness,
                  notes: feedNotes.trim(),
                  remintToken: false,
                  feedUuid: null,
                },
                onCompleted: (r) => {
                  if (r.upsertPosFeedConfig.ok) {
                    setFeedback(
                      "Saved automated POS feed. Copy the forwarding email or drop URL below.",
                    );
                    bump();
                  } else {
                    setFeedback(
                      r.upsertPosFeedConfig.error ?? "Could not save feed.",
                    );
                  }
                },
              });
            }}
          >
            <label className="space-y-1">
              <span style={META}>Delivery source</span>
              <select
                value={feedSourceKind}
                onChange={(e) => setFeedSourceKind(e.target.value)}
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="email_drop">Email forward / webhook</option>
                <option value="sftp">SFTP / scheduled sync</option>
                <option value="manual_upload">Manual portal drop</option>
              </select>
            </label>
            <label className="md:col-span-2 space-y-1">
              <span style={META}>Notes (optional)</span>
              <input
                value={feedNotes}
                onChange={(e) => setFeedNotes(e.target.value)}
                placeholder="e.g. UNFI Clearview Monday export"
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={savingFeed || !bannerName.trim()}
              className="spark-btn-primary !px-4 !py-2 !text-xs cursor-pointer"
            >
              {savingFeed ? "Saving…" : "Enable automated feed"}
            </button>
          </form>

          {automation.feeds.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={META}>
                    <th className="text-left py-2 pr-3 font-semibold">Banner</th>
                    <th className="text-left py-2 pr-3 font-semibold">Preset</th>
                    <th className="text-left py-2 pr-3 font-semibold">Forwarding Email & Drop URL</th>
                    <th className="text-left py-2 pr-3 font-semibold">Last ingest</th>
                    <th className="text-left py-2 pr-3 font-semibold">Status</th>
                    <th className="text-right py-2 font-semibold">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {automation.feeds.map((f) => (
                    <tr key={f.uuid} style={BORDER}>
                      <td className="py-2 pr-3 font-medium">{f.retailerBanner}</td>
                      <td className="py-2 pr-3 mono">{f.presetKey || "auto"}</td>
                      <td className="py-2 pr-3 space-y-1">
                        {f.emailDropAddress ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mono break-all font-semibold">
                              {f.emailDropAddress}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    f.emailDropAddress,
                                  );
                                  setFeedback("Copied POS forwarding email.");
                                } catch {
                                  setFeedback("Could not copy email.");
                                }
                              }}
                              className="spark-btn-ghost !px-2 !py-0.5 !text-xs font-semibold cursor-pointer"
                            >
                              Copy email
                            </button>
                          </div>
                        ) : null}
                        {f.dropUrlPath ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mono text-xs break-all" style={META}>
                              {f.dropUrlPath}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const full = `https://api.igniteproductions.co${f.dropUrlPath}`;
                                  await navigator.clipboard.writeText(full);
                                  setFeedback("Copied full POS webhook URL.");
                                } catch {
                                  setFeedback("Could not copy URL.");
                                }
                              }}
                              className="spark-btn-ghost !px-2 !py-0.5 !text-xs font-semibold cursor-pointer"
                            >
                              Copy URL
                            </button>
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 tab-num">
                        {f.lastIngestedAt?.slice(0, 16) ?? "—"}
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-semibold"
                          style={
                            f.enabled
                              ? OK_BANNER_STYLE
                              : {
                                  background: "var(--spark-surface-2)",
                                  color: "var(--spark-text-secondary)",
                                  border: "1px solid var(--spark-border)",
                                }
                          }
                        >
                          {f.enabled ? "Enabled" : "Paused"}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={savingFeed}
                            onClick={() => {
                              commitFeed({
                                variables: {
                                  retailerBanner: f.retailerBanner,
                                  presetKey: f.presetKey,
                                  sourceKind: f.sourceKind,
                                  enabled: !f.enabled,
                                  defaultFeedCompleteness: f.defaultFeedCompleteness,
                                  notes: f.notes,
                                  remintToken: false,
                                  feedUuid: f.uuid,
                                },
                                onCompleted: () => {
                                  setFeedback(
                                    f.enabled ? "Paused POS feed." : "Resumed POS feed.",
                                  );
                                  bump();
                                },
                              });
                            }}
                            className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold cursor-pointer"
                          >
                            {f.enabled ? "Pause" : "Resume"}
                          </button>
                          <button
                            type="button"
                            disabled={savingFeed}
                            onClick={() => {
                              commitFeed({
                                variables: {
                                  retailerBanner: f.retailerBanner,
                                  presetKey: f.presetKey,
                                  sourceKind: f.sourceKind,
                                  enabled: f.enabled,
                                  defaultFeedCompleteness: f.defaultFeedCompleteness,
                                  notes: f.notes,
                                  remintToken: true,
                                  feedUuid: f.uuid,
                                },
                                onCompleted: () => {
                                  setFeedback("Rotated POS feed token.");
                                  bump();
                                },
                              });
                            }}
                            className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold cursor-pointer"
                          >
                            Rotate token
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              commitDeleteFeed({
                                variables: { feedUuid: f.uuid },
                                onCompleted: () => {
                                  setFeedback("Deleted POS feed.");
                                  bump();
                                },
                              });
                            }}
                            className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold cursor-pointer"
                            style={{
                              color: "var(--spark-flag-ink)",
                              borderColor: "var(--spark-danger-border)",
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {automation.recentDrops.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold" style={META}>
                Recent automated drops
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs">
                {automation.recentDrops.slice(0, 8).map((d) => (
                  <li key={d.uuid} className="flex flex-wrap gap-x-3 gap-y-1">
                    <span className="tab-num">{d.receivedAt.slice(0, 16)}</span>
                    <span className="font-medium">{d.retailerBanner}</span>
                    <span>{d.filename}</span>
                    <span
                      className="tab-num"
                      style={{
                        color:
                          d.status === "processed"
                            ? "var(--spark-ok-ink)"
                            : d.status === "failed"
                              ? "var(--spark-warn-badge-ink)"
                              : "var(--spark-text-meta)",
                      }}
                    >
                      {d.status}
                      {d.matchedRows != null
                        ? ` · ${d.matchedRows} matched / ${d.unmatchedRows ?? 0} unmatched`
                        : ""}
                    </span>
                    {d.errorMessage ? (
                      <span style={META}>{d.errorMessage}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {pos.imports.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-base font-bold">Import history</h2>
          <div className="md:hidden space-y-2.5">
            {pos.imports.map((imp) => (
              <article
                key={imp.uuid}
                className="rounded-xl p-3 space-y-1.5 text-xs"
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
                      {imp.retailerBanner}
                      {imp.isActiveVersion ? "" : " (superseded)"}
                    </p>
                    <p className="tab-num m-0 mt-0.5 truncate" style={META}>
                      {imp.filename} · v{imp.version} · {imp.feedCompleteness}
                    </p>
                  </div>
                  <span className="tab-num shrink-0 font-semibold" style={META}>
                    {imp.matchedRows}/{imp.totalRows} matched
                  </span>
                </div>
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-1.5 tab-num"
                  style={{ borderTop: "1px solid var(--spark-border)", ...META }}
                >
                  <span>
                    {imp.periodStart} → {imp.periodEnd}
                  </span>
                  <span>
                    {imp.unmatchedRows > 0
                      ? `${imp.unmatchedRows} unmatched`
                      : imp.createdAt.slice(0, 16)}
                  </span>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={META}>
                  <th className="text-left py-2 pr-3 font-semibold">When</th>
                  <th className="text-left py-2 pr-3 font-semibold">Banner</th>
                  <th className="text-left py-2 pr-3 font-semibold">Period</th>
                  <th className="text-left py-2 pr-3 font-semibold">File</th>
                  <th className="text-right py-2 pr-3 font-semibold">Matched</th>
                  <th className="text-right py-2 font-semibold">Unmatched</th>
                </tr>
              </thead>
              <tbody>
                {pos.imports.map((imp) => (
                  <tr key={imp.uuid} style={BORDER}>
                    <td className="py-2 pr-3 tab-num">
                      {imp.createdAt.slice(0, 16)}
                    </td>
                    <td className="py-2 pr-3">
                      {imp.retailerBanner}
                      {imp.isActiveVersion ? "" : " (superseded)"}
                    </td>
                    <td className="py-2 pr-3 tab-num">
                      {imp.periodStart} → {imp.periodEnd}
                    </td>
                    <td className="py-2 pr-3">
                      {imp.filename} · v{imp.version} · {imp.feedCompleteness}
                    </td>
                    <td className="py-2 pr-3 text-right tab-num">
                      {imp.matchedRows}/{imp.totalRows}
                    </td>
                    <td className="py-2 text-right tab-num">{imp.unmatchedRows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Unmatched POS Rows */}
      {pos.unmatchedRows.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              className="display text-base font-bold tab-num"
              style={{ color: "var(--spark-warn-badge-ink)" }}
            >
              Unmatched POS Store / SKU Rows ({pos.unmatchedRows.length})
            </h2>
            {ws.canManagePos ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={suggestingAliases}
                  onClick={() => {
                    setFeedback(null);
                    commitSuggestAliases({
                      variables: { limit: 30 },
                      onCompleted: (res) => {
                        const list = res.suggestPosAliasesWithAi?.suggestions ?? [];
                        setAiSource(res.suggestPosAliasesWithAi?.source ?? null);
                        setAiSuggestions([...list]);
                        if (list.length === 0) {
                          setFeedback("No high-confidence alias matches found.");
                        }
                      },
                      onError: () =>
                        setFeedback("Could not run AI alias matcher right now."),
                    });
                  }}
                  className="spark-btn-primary !px-3 !py-1.5 !text-xs cursor-pointer"
                >
                  {suggestingAliases
                    ? "Matching with AI…"
                    : "AI Batch Alias Match"}
                </button>
                {aiSuggestions.filter((s) => s.confidence >= 0.8).length > 0 ? (
                  <button
                    type="button"
                    disabled={applyingAliases}
                    onClick={() => {
                      const high = aiSuggestions.filter((s) => s.confidence >= 0.8);
                      commitBulkAliases({
                        variables: {
                          mappings: high.map((s) => ({
                            kind: s.kind,
                            rawKey: s.rawKey,
                            targetId: s.suggestedId,
                            saveAlias: true,
                          })),
                        },
                        onCompleted: (res) => {
                          const out = res.bulkResolvePosAliases;
                          if (out.ok) {
                            setFeedback(
                              `Batch-resolved ${out.resolvedRows} rows and saved ${out.aliasesSaved} reusable aliases.`,
                            );
                            setAiSuggestions([]);
                            bump();
                          } else {
                            setFeedback(out.error ?? "Bulk resolve failed.");
                          }
                        },
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                    style={OK_BANNER_STYLE}
                  >
                    {applyingAliases
                      ? "Applying…"
                      : `Accept all ≥80% (${aiSuggestions.filter((s) => s.confidence >= 0.8).length})`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {aiSuggestions.length > 0 ? (
            <div
              className="rounded-xl p-3.5 space-y-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p className="font-semibold">
                Suggested reusable aliases ({aiSource === "ai" ? "AI" : "Fuzzy"})
              </p>
              {aiSuggestions.map((s) => (
                <div
                  key={`${s.kind}:${s.rawKey}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <div>
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium mr-1.5"
                      style={{
                        background: "var(--spark-surface)",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {s.kind}
                    </span>
                    <strong>{s.rawKey}</strong> →{" "}
                    <strong style={{ color: "var(--spark-ok-ink)" }}>
                      {s.suggestedLabel}
                    </strong>{" "}
                    <span className="mono" style={META}>
                      ({Math.round(s.confidence * 100)}% · {s.rowCount} row
                      {s.rowCount === 1 ? "" : "s"})
                    </span>
                    <div style={META}>{s.reason}</div>
                  </div>
                  <button
                    type="button"
                    disabled={applyingAliases}
                    onClick={() => {
                      commitBulkAliases({
                        variables: {
                          mappings: [
                            {
                              kind: s.kind,
                              rawKey: s.rawKey,
                              targetId: s.suggestedId,
                              saveAlias: true,
                            },
                          ],
                        },
                        onCompleted: (res) => {
                          if (res.bulkResolvePosAliases.ok) {
                            setAiSuggestions((prev) =>
                              prev.filter(
                                (p) =>
                                  !(p.kind === s.kind && p.rawKey === s.rawKey),
                              ),
                            );
                            setFeedback(
                              `Saved alias for "${s.rawKey}" and resolved ${res.bulkResolvePosAliases.resolvedRows} row(s).`,
                            );
                            bump();
                          }
                        },
                      });
                    }}
                    className="spark-btn-primary !px-2.5 !py-1 !text-xs cursor-pointer"
                  >
                    Accept & save alias
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="space-y-2 text-xs">
            {pos.unmatchedRows.map((ur) => (
              <div
                key={ur.uuid}
                className="p-3 rounded-xl flex flex-wrap items-center justify-between gap-2"
                style={BORDER}
              >
                <div>
                  <span className="font-semibold">
                    Row #{ur.rowNumber}: {ur.rawStoreName || ur.rawStoreId} ·{" "}
                    {ur.rawSku} ({ur.rawWeekStart})
                  </span>
                  <div style={META}>{ur.matchNote}</div>
                </div>
                {ws.canManagePos && (
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={rowStoreMap[ur.uuid] ?? ""}
                      onChange={(e) =>
                        setRowStoreMap((p) => ({
                          ...p,
                          [ur.uuid]: e.target.value,
                        }))
                      }
                      className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                    >
                      <option value="">Store…</option>
                      {ws.stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={rowProdMap[ur.uuid] ?? ""}
                      onChange={(e) =>
                        setRowProdMap((p) => ({
                          ...p,
                          [ur.uuid]: e.target.value,
                        }))
                      }
                      className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                    >
                      <option value="">Product…</option>
                      {ws.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const sId = rowStoreMap[ur.uuid];
                        const pId = rowProdMap[ur.uuid];
                        commitResolve({
                          variables: {
                            rowUuid: ur.uuid,
                            retailerId: sId ? Number(sId) : null,
                            storeKey: null,
                            storeLabel: null,
                            productId: pId ? Number(pId) : null,
                            saveProductAlias: Boolean(pId),
                          },
                          onCompleted: () => bump(),
                        });
                      }}
                      className="spark-btn-primary !px-3 !py-1.5 !text-xs"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Store-Week Comparison Table */}
      {pos.storeWeeks.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="display text-lg font-bold tab-num inline-flex items-center gap-1.5">
              <span>
                Store-Week POS vs Rep-Observed Velocity ({filteredSortedStoreWeeks.length}
                {filteredSortedStoreWeeks.length !== pos.storeWeeks.length
                  ? ` of ${pos.storeWeeks.length}`
                  : ""}
                )
              </span>
              <PosMetricExplainer
                id="store-week-halo"
                term="POS ÷ Rep (Halo Multiple)"
                summary="Shows how many total adjusted register units sold across the week for every 1 unit observed at the demo table (e.g. 2.5× indicates strong aisle carry-through)."
                formula="POS ÷ Rep = Adjusted POS ÷ Rep Observed"
              />
            </h2>
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <div className="spark-input flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 min-w-0 w-full sm:w-auto sm:min-w-[200px]">
                <Search size={12.5} strokeWidth={1.75} style={META} aria-hidden="true" />
                <input
                  type="search"
                  data-testid="pos-store-week-search"
                  aria-label="Filter store-week rows"
                  value={weekSearch}
                  onChange={(e) => setWeekSearch(e.target.value)}
                  placeholder="Filter store or week…"
                  className="w-full bg-transparent text-xs outline-none"
                  style={{ color: "var(--spark-text)" }}
                />
                {weekSearch ? (
                  <button
                    type="button"
                    aria-label="Clear store-week filter"
                    onClick={() => setWeekSearch("")}
                    className="bg-transparent border-0 p-0 cursor-pointer"
                    style={META}
                  >
                    <X size={12} strokeWidth={1.75} />
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadPosCsv(
                    `retailer-pos-store-weeks-${periodStart || "all"}-to-${periodEnd || "now"}.csv`,
                    [
                      "Store",
                      "Week Start",
                      "Demos",
                      "Shared Store-Week",
                      "Rep Observed Units",
                      "Raw POS Units",
                      "Adjusted POS Units",
                      "POS / Rep Multiple",
                      "Incremental Lift Units",
                      "Lift % vs Baseline",
                      "ROI",
                    ],
                    filteredSortedStoreWeeks.map((sw) => {
                      const halo = computePosHaloMultiple(
                        sw.adjustedRegisterUnits,
                        sw.repObservedUnits,
                      );
                      const liftNum =
                        sw.incrementalLiftUnits != null &&
                        sw.incrementalLiftUnits !== ""
                          ? Number(sw.incrementalLiftUnits)
                          : null;
                      const liftPct = computePosLiftPct(
                        sw.adjustedRegisterUnits,
                        liftNum,
                      );
                      return [
                        sw.storeLabel,
                        sw.weekStart,
                        sw.demoCount,
                        sw.sharedStoreWeek ? "Yes" : "No",
                        sw.repObservedUnits,
                        sw.registerUnits,
                        sw.adjustedRegisterUnits,
                        halo != null ? `${halo.toFixed(1)}x` : "",
                        sw.incrementalLiftUnits,
                        liftPct != null ? `${liftPct > 0 ? "+" : ""}${liftPct}%` : "",
                        sw.roi != null ? `${sw.roi}x` : "",
                      ];
                    }),
                  )
                }
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-w-full min-w-0">
            <LeafTabs<PosWeekFilterMode>
              size="sm"
              ariaLabel="Filter store-week POS rows"
              value={weekFilterMode}
              onChange={setWeekFilterMode}
              options={[
                { key: "all", label: "All rows", count: weekFilterCounts.all },
                {
                  key: "lifted",
                  label: "Positive lift",
                  count: weekFilterCounts.lifted,
                },
                {
                  key: "shared",
                  label: "Shared weeks",
                  count: weekFilterCounts.shared,
                },
                {
                  key: "missing_pos",
                  label: "Missing POS",
                  count: weekFilterCounts.missing_pos,
                },
              ]}
            />
          </div>

          {filteredSortedStoreWeeks.length === 0 ? (
            <div className="py-6 text-center text-xs space-y-2" style={META}>
              <p className="m-0">
                No store-week POS rows match the active filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setWeekSearch("");
                  setWeekFilterMode("all");
                }}
                className="spark-btn-ghost !py-1 !px-3 !text-xs cursor-pointer"
              >
                Reset filter
              </button>
            </div>
          ) : (
            <>
              {/* Mobile stacked store POS velocity & lift cards */}
              <div
                data-testid="retailer-pos-mobile-cards"
                className="md:hidden space-y-3"
              >
                {filteredSortedStoreWeeks.map((sw) => {
                  const halo = computePosHaloMultiple(
                    sw.adjustedRegisterUnits,
                    sw.repObservedUnits,
                  );
                  const liftNum =
                    sw.incrementalLiftUnits != null &&
                    sw.incrementalLiftUnits !== ""
                      ? Number(sw.incrementalLiftUnits)
                      : null;
                  const liftPct = computePosLiftPct(
                    sw.adjustedRegisterUnits,
                    liftNum,
                  );
                  const adjPosBarPct = computeMicroBarPct(
                    sw.adjustedRegisterUnits,
                    maxAdjustedUnits,
                  );
                  const impliedBaseline =
                    sw.adjustedRegisterUnits != null &&
                    liftNum != null &&
                    Number.isFinite(liftNum)
                      ? Math.max(0, Math.round(sw.adjustedRegisterUnits - liftNum))
                      : null;
                  const velocitySummary =
                    impliedBaseline != null && sw.adjustedRegisterUnits != null
                      ? `${impliedBaseline} → ${sw.adjustedRegisterUnits} u/wk`
                      : sw.adjustedRegisterUnits != null
                        ? `${sw.adjustedRegisterUnits} adj. POS`
                        : "POS missing";
                  return (
                    <article
                      key={`${sw.storeKey}:${sw.weekStart}`}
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
                                storeKey: sw.storeKey,
                                storeName: sw.storeLabel,
                                fallbackTitle: sw.storeLabel,
                              })
                            }
                            className="inline-flex items-center gap-1 text-sm font-semibold text-left hover:underline cursor-pointer bg-transparent border-0 p-0 max-w-full"
                            style={{ color: "var(--spark-text)" }}
                          >
                            <span className="truncate">{sw.storeLabel}</span>
                            <ArrowUpRight
                              size={13}
                              strokeWidth={1.75}
                              className="shrink-0"
                              style={META}
                              aria-hidden="true"
                            />
                          </button>
                          <p
                            className="text-xs tab-num m-0 mt-0.5"
                            style={META}
                          >
                            {sw.weekStart} · {sw.demoCount} demo
                            {sw.demoCount === 1 ? "" : "s"}
                            {sw.sharedStoreWeek ? " (deduped)" : ""}
                          </p>
                        </div>
                        <span
                          className="shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap tab-num"
                          style={
                            liftPct != null && liftPct > 0
                              ? OK_BANNER_STYLE
                              : liftPct != null && liftPct < 0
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
                          {liftPct != null
                            ? `${liftPct > 0 ? "+" : ""}${liftPct}% lift`
                            : "No baseline"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs tab-num">
                        <div className="min-w-0">
                          <p className="m-0 font-medium" style={META}>
                            Baseline vs promo
                          </p>
                          <p
                            className="m-0 mt-0.5 font-semibold"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {velocitySummary}
                          </p>
                          <TableHairlineMeter
                            pct={adjPosBarPct}
                            name="mobile-adjusted-pos"
                            align="left"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="m-0 font-medium" style={META}>
                            Halo multiple
                          </p>
                          <p
                            className="m-0 mt-0.5 font-semibold"
                            style={{
                              color:
                                halo != null
                                  ? "var(--spark-ok-ink)"
                                  : "var(--spark-text-meta)",
                            }}
                          >
                            {halo != null ? `${halo.toFixed(1)}×` : "—"}
                          </p>
                          <p className="m-0 text-xs" style={META}>
                            Rep {sw.repObservedUnits} · Raw{" "}
                            {sw.registerUnits ?? "—"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="m-0 font-medium" style={META}>
                            Incremental lift
                          </p>
                          <p
                            className="m-0 mt-0.5 font-semibold"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {sw.incrementalLiftUnits
                              ? `${sw.incrementalLiftUnits} units`
                              : "Withheld"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="m-0 font-medium" style={META}>
                            ROI
                          </p>
                          <p
                            className="m-0 mt-0.5 font-semibold"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {sw.roi != null ? `${sw.roi}x` : "Withheld"}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-2"
                        style={{ borderTop: "1px solid var(--spark-border)" }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            openStoreSheet({
                              storeKey: sw.storeKey,
                              storeName: sw.storeLabel,
                              fallbackTitle: sw.storeLabel,
                            })
                          }
                          className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer"
                        >
                          Store profile
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenBuyerDeck}
                          className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Presentation
                            size={12}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Buyer Pack</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="hidden md:block max-h-[68vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
            <table className="w-full text-left text-xs">
              <thead
                className="sticky top-0 z-[2] bg-[var(--spark-surface)]"
                style={{ borderBottom: "1px solid var(--spark-border)" }}
              >
                <tr style={META}>
                  {(
                    [
                      ["store", "Store", "text-left"],
                      ["week", "Week", "text-left"],
                      ["demos", "Demos", "text-right"],
                      ["rep", "Rep Observed", "text-right"],
                      ["rawPos", "Raw POS", "text-right"],
                      ["adjPos", "Adjusted POS", "text-right"],
                      ["halo", "POS ÷ Rep", "text-right"],
                      ["lift", "Lift vs Baseline", "text-right"],
                      ["roi", "ROI", "text-right"],
                    ] as const
                  ).map(([key, label, align]) => (
                    <th
                      key={key}
                      className={`py-2 pr-3 ${align} ${
                        key === "store"
                          ? "pl-3 sticky left-0 z-[3] bg-[var(--spark-surface)]"
                          : ""
                      }`.trim()}
                      aria-sort={
                        weekSortKey === key
                          ? weekSortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => toggleWeekSort(key)}
                        className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer ${
                          align === "text-right" ? "justify-end ml-auto" : ""
                        }`}
                        style={{
                          color:
                            weekSortKey === key
                              ? "var(--spark-text)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        <span>{label}</span>
                        <ArrowUpDown size={11} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredSortedStoreWeeks.map((sw) => {
                  const halo = computePosHaloMultiple(
                    sw.adjustedRegisterUnits,
                    sw.repObservedUnits,
                  );
                  const liftNum =
                    sw.incrementalLiftUnits != null &&
                    sw.incrementalLiftUnits !== ""
                      ? Number(sw.incrementalLiftUnits)
                      : null;
                  const liftPct = computePosLiftPct(
                    sw.adjustedRegisterUnits,
                    liftNum,
                  );
                  const rawPosBarPct = computeMicroBarPct(
                    sw.registerUnits,
                    maxRegisterUnits,
                  );
                  const adjPosBarPct = computeMicroBarPct(
                    sw.adjustedRegisterUnits,
                    maxAdjustedUnits,
                  );
                  return (
                  <tr
                    key={`${sw.storeKey}:${sw.weekStart}`}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td className="py-2.5 pl-3 pr-3 sticky left-0 z-[1] bg-[var(--spark-surface)]">
                      <button
                        type="button"
                        onClick={() =>
                          openStoreSheet({
                            storeKey: sw.storeKey,
                            storeName: sw.storeLabel,
                            fallbackTitle: sw.storeLabel,
                          })
                        }
                        className="font-semibold text-left hover:underline cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {sw.storeLabel}
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 tab-num">{sw.weekStart}</td>
                    <td className="py-2.5 pr-3 text-right tab-num">
                      {sw.demoCount}
                      {sw.sharedStoreWeek ? " (deduped)" : ""}
                    </td>
                    <td className="py-2.5 pr-3 text-right tab-num">{sw.repObservedUnits}</td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num">
                      <div>
                        {sw.registerUnits != null ? sw.registerUnits : "Missing"}
                      </div>
                      <TableHairlineMeter
                        pct={rawPosBarPct}
                        name="register-units"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums tab-num font-semibold">
                      <div>
                        {sw.adjustedRegisterUnits != null
                          ? sw.adjustedRegisterUnits
                          : "Missing"}
                      </div>
                      <TableHairlineMeter
                        pct={adjPosBarPct}
                        name="adjusted-pos"
                        align="right"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right tab-num font-semibold">
                      {halo != null ? (
                        <span style={{ color: "var(--spark-ok-ink)" }}>
                          {halo.toFixed(1)}×
                        </span>
                      ) : (
                        <span style={META}>—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right tab-num">
                      <div>{sw.incrementalLiftUnits ?? "Withheld"}</div>
                      <div
                        className="text-xs font-medium"
                        style={{
                          color:
                            liftPct != null && liftPct > 0
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {liftPct != null
                          ? `${liftPct > 0 ? "+" : ""}${liftPct}% vs base`
                          : "No baseline"}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right tab-num">
                      {sw.roi != null ? `${sw.roi}x` : "Withheld"}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
              <tfoot
                className="sticky bottom-0 z-[2] bg-[var(--spark-surface)]"
                style={{
                  borderTop: "1px solid var(--spark-border-strong, var(--spark-border))",
                }}
              >
                <tr className="font-semibold">
                  <td className="py-2.5 pl-3 pr-3 sticky left-0 z-[3] bg-[var(--spark-surface)]">
                    Total ({filteredSortedStoreWeeks.length} rows)
                  </td>
                  <td className="py-2.5 pr-3" style={META}>—</td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {storeWeekTotals.demos.toLocaleString("en-US")}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {storeWeekTotals.rep.toLocaleString("en-US")}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {storeWeekTotals.rawPos != null
                      ? storeWeekTotals.rawPos.toLocaleString("en-US")
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {storeWeekTotals.adjPos != null
                      ? storeWeekTotals.adjPos.toLocaleString("en-US")
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num" style={{ color: "var(--spark-ok-ink)" }}>
                    {storeWeekTotals.halo != null
                      ? `${storeWeekTotals.halo.toFixed(1)}×`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {storeWeekTotals.lift != null
                      ? storeWeekTotals.lift.toLocaleString("en-US")
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tab-num">
                    {pos.roi != null ? `${pos.roi}x` : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};

const VALID_POS_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);

function parseExplicitPosRangeParam(raw: string | null): PilotRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (VALID_POS_RANGES.has(clean as PilotRangeKey)) {
    return clean as PilotRangeKey;
  }
  if (clean === "30") return "30d";
  if (clean === "90") return "90d";
  return null;
}

function withPosPeriodQuery(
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

export const RetailerPosPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantName = useAuthStore((s) => s.tenantMeta?.requestUrlName || s.tenantSlug || "Active workspace");
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [range, setRange] = useState<PilotRangeKey>(() => {
    const explicitUrl =
      parseExplicitPosRangeParam(searchParams.get("range")) ??
      parseExplicitPosRangeParam(searchParams.get("period"));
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
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [fetchKey, setFetchKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const prevSharedPeriodRef = useRef(sharedPeriod);

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod) return;
    const explicitUrl =
      parseExplicitPosRangeParam(searchParams.get("range")) ??
      parseExplicitPosRangeParam(searchParams.get("period"));
    if (explicitUrl === "custom" || range === "custom") return;
    const mapped = periodToPilotPeriodKey(sharedPeriod, "90d");
    const nextRange: PilotRangeKey = mapped === "180d" ? "90d" : mapped;
    if (nextRange !== range) {
      startTransition(() => setRange(nextRange));
    }
  }, [sharedPeriod, range, searchParams]);

  const handleRangeChange = useCallback(
    (next: PilotRangeKey) => {
      const norm = normalizeSharedPeriod(next);
      if (norm) {
        prevSharedPeriodRef.current = norm;
        setSharedPeriod(norm);
      }
      startTransition(() => setRange(next));
    },
    [setSharedPeriod],
  );

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (k: string, v: string) => {
      if (v) next.set(k, v);
      else next.delete(k);
    };
    setOrDelete("range", range === "all" ? "" : range);
    setOrDelete("from", range === "custom" ? customStart.trim() : "");
    setOrDelete("to", range === "custom" ? customEnd.trim() : "");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [range, customStart, customEnd, searchParams, setSearchParams]);

  const handleResetToNational = useCallback(() => {
    startTransition(() => setMode("national"));
  }, [setMode]);

  const { periodStart, periodEnd } = useMemo(
    () => resolvePilotPeriod(range, customStart, customEnd),
    [range, customStart, customEnd],
  );

  const hubTabs = useMemo(
    () =>
      withPosPeriodQuery(
        REPORTS_HUB_TABS,
        "/retailer-pos",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );
  const subTabs = useMemo(
    () =>
      withPosPeriodQuery(
        STORE_BUYER_SUBTABS,
        "/retailer-pos",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );

  return (
    <div className="space-y-5 w-full spark-scale">
      <div className="flex flex-wrap items-center gap-2">
        <SparkHubTabs tabs={hubTabs} ariaLabel="Analytics views" />
        <SparkHubTabs tabs={subTabs} ariaLabel="Store & buyer views" />
      </div>
      <SparkPageHeader
        eyebrow={`Permissioned store × SKU × week sales · ${tenantName}`}
        title="Retailer POS sales, lift & ROI"
        support="Deduplicates multiple demos in the same store-week, subtracts linked crew product purchases in adjusted views, and withholds lift/ROI until baseline and cost coverage hold."
        action={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <div className="overflow-x-auto max-w-full min-w-0">
              <PilotPeriodBar
                range={range}
                onRangeChange={handleRangeChange}
                customStart={customStart}
                onCustomStartChange={(v) => startTransition(() => setCustomStart(v))}
                customEnd={customEnd}
                onCustomEndChange={(v) => startTransition(() => setCustomEnd(v))}
                ariaLabel="Retailer POS date window"
              />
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
          </div>
        }
      />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={handleResetToNational}
      />
      {savedViewsOpen && (
        <div className="mb-4">
          <SavedViewsDigestBar
            surface="retailer_pos"
            defaultPlaceholder="Retailer POS Lift & Halo · Active Scope"
            currentFilters={{
              range,
              ...(customStart ? { customStart } : {}),
              ...(customEnd ? { customEnd } : {}),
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
                if (f.customStart !== undefined) setCustomStart(f.customStart);
                if (f.customEnd !== undefined) setCustomEnd(f.customEnd);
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
        <Suspense fallback={<RetailerPosSkeleton />}>
          <PosBody
            key={tenantId ?? "none"}
            tenantId={tenantId ? String(tenantId) : null}
            brandName={tenantName}
            scope={scope}
            periodStart={periodStart}
            periodEnd={periodEnd}
            cacheBreaker={fetchKey}
            fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
            bump={() => startTransition(() => setFetchKey((k) => k + 1))}
          />
        </Suspense>
      </div>
    </div>
  );
};

export default RetailerPosPage;
