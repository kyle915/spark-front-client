import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Link, useSearchParams } from "react-router";
import { fetchQuery } from "react-relay";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Printer,
  Search,
  Tag,
  TrendingUp,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { togglePinnedProofInsight } from "./pinnedProofInsights";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { useAppearance } from "@/theme/appearance";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
const LazyLineCanvas = lazy(() => import("@/components/charts/LazyLineCanvas"));
import {
  barSeries,
  chartOptions,
  horizontalReferenceLinePlugin,
  hoverCrosshairPlugin,
  lineSeries,
  percentLabel,
  seriesColor,
  valueLabels,
} from "@/lib/sparkChart";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { SparkInfoTip } from "@/shared/SparkInfoTip";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import type { PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

const PhotoLightbox = lazy(() =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })),
);
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { LeafTabs } from "@/motion/LeafTabs";
import { TideProgress } from "@/motion/PlanAndTideMoments";
import {
  KpiDeltaBadge,
  StudioKpiSkeleton,
} from "@/motion/StudioKpiCard";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import { directThumbUrl } from "@/utils/thumb";
import ChartBlock from "@/components/charts/ChartBlock";
import { CompetitorMentions } from "@/components/charts/CommentInsights";
import PilotPeriodBar from "@/pilot/PilotPeriodBar";
import { SavedViewsDigestBar } from "@/pilot/SavedViewsDigestBar";
import { resolvePilotPeriod, type PilotRangeKey } from "@/pilot/pilotPeriodFilter";
import RegionalAlertsCard from "./RegionalAlertsCard";
import VoiceIntelligencePanel from "./VoiceIntelligencePanel";
import { ShelfVoiceHubQuery } from "@/api/queries/ShelfVoiceHubQuery";
import type { ShelfVoiceHubQuery as ShelfVoiceHubQueryType } from "@api/queries/__generated__/ShelfVoiceHubQuery.graphql";
import { ShelfVoiceAiBriefQuery } from "@/api/queries/ShelfVoiceAiBriefQuery";
import type { ShelfVoiceAiBriefQuery as ShelfVoiceAiBriefQueryType } from "@/api/queries/__generated__/ShelfVoiceAiBriefQuery.graphql";
import { TenantCompetitorMentionsQuery } from "@/api/queries/TenantCompetitorMentionsQuery";
import {
  aggregateOsaByMarket,
  computePriceDrift,
  computeShelfProgramBenchmark,
  derivePrimaryShelfRetailer,
  filterShelfPhotos,
  filterShelfStores,
  formatShelfMerchandisingBrief,
  parseMsrpTarget,
  shelfLevelLabel,
  sortShelfStores,
  storeHasShelfAttention,
  trendBadgeMeta,
  type ShelfPhotoFilter,
  type ShelfSortDir,
  type ShelfStoreFilter,
  type ShelfStoreSortKey,
} from "./shelfVoiceHelpers";
import {
  buildDistributorShelfFixCsv,
  buildDistributorShelfFixRows,
  formatDistributorShelfFixDigest,
} from "./shelfFixPackHelpers";
import { TableHairlineMeter } from "./TableHairlineMeter";
import { CanEdit, CanEditPanel } from "@/shared/ViewOnly";

const everyPercentValue = valueLabels("all", percentLabel);
const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

const ShelfMetricExplainer: React.FC<{
  id: string;
  term: string;
  summary: string;
  formula?: string;
}> = ({ id, term, summary, formula }) => (
  <span data-testid={`shelf-explainer-${id}`} className="inline-flex items-center">
    <SparkInfoTip
      label={`Explain ${term}`}
      note={formula ? `${term}: ${summary} (${formula})` : `${term}: ${summary}`}
    />
  </span>
);
const BORDER = { border: "1px solid var(--spark-border)" } as const;

const OK_PILL = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

const WARN_PILL = {
  background: "rgba(239, 90, 42, 0.12)",
  color: "var(--spark-flag-ink, #a8340f)",
  border: "1px solid rgba(239, 90, 42, 0.34)",
} as const;

const MUTED_PILL = {
  background: "var(--spark-surface-2)",
  color: "var(--spark-text-meta)",
  border: "1px solid var(--spark-border)",
} as const;

function shelfStatusBadge(status: string): {
  label: string;
  style: React.CSSProperties;
} {
  if (status === "on_shelf" || status === "yes") {
    return { label: "On shelf", style: OK_PILL };
  }
  if (status === "not_found" || status === "no") {
    return { label: "Not found", style: WARN_PILL };
  }
  if (status === "pending") {
    return { label: "Awaiting audit", style: MUTED_PILL };
  }
  return { label: "Unclear", style: MUTED_PILL };
}

interface ShelfHeaderSnapshot {
  startDate: string;
  endDate: string;
  auditedVisits: number;
  unreadVisits: number;
  medianPrice: string | null;
  suggestedStates: string[];
}

function downloadShelfCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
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

const ShelfVoiceBody: React.FC<{
  tenantId: string;
  scope: ActiveTerritoryScope;
  periodStart: string | null;
  periodEnd: string | null;
  isPending: boolean;
  msrpInput: string;
  setMsrpInput: (v: string) => void;
  storeFilter: ShelfStoreFilter;
  setStoreFilter: (v: ShelfStoreFilter) => void;
  storeQuery: string;
  setStoreQuery: (v: string) => void;
  onHeaderSnapshot: (snap: ShelfHeaderSnapshot) => void;
}> = ({
  tenantId,
  scope,
  periodStart,
  periodEnd,
  isPending,
  msrpInput,
  setMsrpInput,
  storeFilter,
  setStoreFilter,
  storeQuery,
  setStoreQuery,
  onHeaderSnapshot,
}) => {
  const appearance = useAppearance();
  const relayEnv = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<ShelfVoiceHubQueryType>(
    ShelfVoiceHubQuery,
    {
      tenantId,
      startDate: periodStart,
      endDate: periodEnd,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );
  const hub = data?.shelfVoiceHub;

  const [photoFilter, setPhotoFilter] = useState<ShelfPhotoFilter>("all");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [storeSortKey, setStoreSortKey] = useState<ShelfStoreSortKey>("attention");
  const [storeSortDir, setStoreSortDir] = useState<ShelfSortDir>("desc");
  const [beforeAfterMode, setBeforeAfterMode] = useState<"slider" | "side_by_side">(
    "slider",
  );
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    exportMenuOpen,
    () => setExportMenuOpen(false),
    exportMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  type ShelfAiBriefPayload = {
    readonly ok: boolean;
    readonly headline: string;
    readonly summary: string;
    readonly bullets: readonly string[];
    readonly generatedAt?: string | null;
    readonly reason?: string | null;
  };
  const [aiBrief, setAiBrief] = useState<ShelfAiBriefPayload | null>(null);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBriefError, setAiBriefError] = useState<string | null>(null);
  const aiBriefReqIdRef = useRef(0);

  const statesKey = (territoryArgs.states ?? []).join(",");
  const chainsKey = (territoryArgs.chains ?? []).join(",");
  useEffect(() => {
    aiBriefReqIdRef.current += 1;
    setAiBrief(null);
    setAiBriefError(null);
    setAiBriefLoading(false);
  }, [tenantId, periodStart, periodEnd, statesKey, chainsKey]);

  const effectiveStart = hub?.startDate || periodStart || "";
  const effectiveEnd = hub?.endDate || periodEnd || "";

  const handleGenerateAiBrief = useCallback(async () => {
    const reqId = aiBriefReqIdRef.current + 1;
    aiBriefReqIdRef.current = reqId;
    setAiBriefLoading(true);
    setAiBriefError(null);
    try {
      const res = await fetchQuery<ShelfVoiceAiBriefQueryType>(
        relayEnv,
        ShelfVoiceAiBriefQuery,
        {
          tenantId,
          startDate: effectiveStart || null,
          endDate: effectiveEnd || null,
          states: territoryArgs.states ?? null,
          chains: territoryArgs.chains ?? null,
        },
      ).toPromise();
      if (aiBriefReqIdRef.current !== reqId) return;
      const brief = res?.shelfVoiceAiBrief;
      if (!brief || !brief.ok) {
        setAiBrief(null);
        setAiBriefError(
          brief?.reason ||
            "Not enough audited shelf or shopper-voice data in this window to generate a brief yet.",
        );
        return;
      }
      setAiBrief(brief);
    } catch {
      if (aiBriefReqIdRef.current !== reqId) return;
      setAiBrief(null);
      setAiBriefError(
        "Could not generate the merchandising brief right now. Please try again.",
      );
    } finally {
      if (aiBriefReqIdRef.current === reqId) {
        setAiBriefLoading(false);
      }
    }
  }, [
    relayEnv,
    tenantId,
    effectiveStart,
    effectiveEnd,
    territoryArgs.states,
    territoryArgs.chains,
  ]);

  const toggleStoreSort = useCallback(
    (nextKey: ShelfStoreSortKey, defaultDir: ShelfSortDir = "desc") => {
      if (storeSortKey === nextKey) {
        setStoreSortDir((d) => (d === "desc" ? "asc" : "desc"));
      } else {
        setStoreSortKey(nextKey);
        setStoreSortDir(defaultDir);
      }
    },
    [storeSortKey],
  );

  const targetMsrp = useMemo(
    () => parseMsrpTarget(msrpInput, hub?.medianPrice),
    [msrpInput, hub?.medianPrice],
  );

  const stores = useMemo(() => hub?.stores ?? [], [hub?.stores]);
  const shelfPhotos = useMemo(() => hub?.shelfPhotos ?? [], [hub?.shelfPhotos]);
  const beforeAfterPairs = useMemo(
    () => hub?.beforeAfterPairs ?? [],
    [hub?.beforeAfterPairs],
  );
  const competitorMarkets = useMemo(
    () => hub?.competitorMarkets ?? [],
    [hub?.competitorMarkets],
  );
  const competitorPromos = useMemo(
    () => hub?.competitorPromos ?? [],
    [hub?.competitorPromos],
  );

  const filterCounts = useMemo(() => {
    let attention = 0;
    let oos = 0;
    let missingTag = 0;
    let priceDrift = 0;
    let lowFacings = 0;
    for (const s of stores) {
      if (storeHasShelfAttention(s, targetMsrp)) attention += 1;
      if (s.notFoundVisits > 0 || s.oosGapVisits > 0 || Boolean(s.stockoutSignal)) {
        oos += 1;
      }
      if (s.missingTagVisits > 0) missingTag += 1;
      if (computePriceDrift(s.latestPrice, targetMsrp)?.isDrift) priceDrift += 1;
      if (s.latestFacings != null && s.latestFacings <= 2) lowFacings += 1;
    }
    return {
      all: stores.length,
      attention,
      oos,
      missing_tag: missingTag,
      price_drift: priceDrift,
      low_facings: lowFacings,
    };
  }, [stores, targetMsrp]);

  const visibleStores = useMemo(
    () =>
      sortShelfStores(
        filterShelfStores(stores, storeFilter, storeQuery, targetMsrp),
        storeSortKey,
        storeSortDir,
        targetMsrp,
      ),
    [stores, storeFilter, storeQuery, targetMsrp, storeSortKey, storeSortDir],
  );

  const shelfBenchmark = useMemo(
    () => computeShelfProgramBenchmark(visibleStores, targetMsrp),
    [visibleStores, targetMsrp],
  );

  const primaryShelfRetailer = useMemo(
    () => derivePrimaryShelfRetailer(visibleStores),
    [visibleStores],
  );

  const fixPackRows = useMemo(
    () => buildDistributorShelfFixRows(stores, targetMsrp),
    [stores, targetMsrp],
  );

  const visiblePhotos = useMemo(
    () => filterShelfPhotos(shelfPhotos, photoFilter),
    [shelfPhotos, photoFilter],
  );

  const marketOsaRows = useMemo(
    () =>
      aggregateOsaByMarket(stores).map((m) => ({
        ...m,
        visitCount: m.auditedVisits,
      })),
    [stores],
  );

  const osaTargetYPlugin = useMemo(() => {
    void appearance;
    return horizontalReferenceLinePlugin({
      value: 85,
      label: "85% OSA target",
      axis: "y",
    });
  }, [appearance]);

  const osaTargetXPlugin = useMemo(() => {
    void appearance;
    return horizontalReferenceLinePlugin({
      value: 85,
      label: "85% OSA target",
      axis: "x",
    });
  }, [appearance]);

  const lightboxItems: PhotoLightboxItem[] = useMemo(
    () =>
      visiblePhotos.map((p) => {
        const metaParts = [
          p.storeName,
          p.market,
          p.eventDate,
          p.facings != null ? `${p.facings} facings` : null,
          p.price ? `$${p.price}` : null,
          p.productOnShelf === "no" ? "Not found on shelf" : null,
          p.priceTagVisible === "no" ? "Missing price tag" : null,
        ].filter(Boolean);
        return {
          url: p.photoUrl,
          thumb: directThumbUrl(p.photoUrl, 400) || p.photoUrl,
          caption: metaParts.join(" · "),
          name: p.storeName,
        };
      }),
    [visiblePhotos],
  );

  const suggestedStates = useMemo(
    () =>
      Array.from(
        new Set(
          stores
            .map((s) => (s.stateCode || "").trim().toUpperCase())
            .filter((c) => c.length === 2),
        ),
      ),
    [stores],
  );

  useEffect(() => {
    if (!hub) return;
    onHeaderSnapshot({
      startDate: hub.startDate || periodStart || "",
      endDate: hub.endDate || periodEnd || "",
      auditedVisits: hub.auditedVisits,
      unreadVisits: hub.unreadVisits,
      medianPrice: hub.medianPrice ?? null,
      suggestedStates,
    });
  }, [hub, periodStart, periodEnd, suggestedStates, onHeaderSnapshot]);

  if (!hub) return null;

  const openPhotoInLightbox = (fileId: string) => {
    const idx = visiblePhotos.findIndex((p) => p.fileId === fileId);
    if (idx >= 0) {
      setLightboxIndex(idx);
      return;
    }
    setPhotoFilter("all");
    const allIdx = shelfPhotos.findIndex((p) => p.fileId === fileId);
    if (allIdx >= 0) setLightboxIndex(allIdx);
  };

  return (
    <div
      className="space-y-6 w-full max-w-[1600px] transition-opacity duration-150"
      style={{ opacity: isPending ? 0.65 : 1 }}
      aria-busy={isPending ? "true" : undefined}
    >
      {/* 1. Executive Compliance & MSRP Strip */}
      <section
        aria-label="Shelf compliance headline metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="spark-card p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium" style={META}>
              <span>On-Shelf Availability (OSA)</span>
              <ShelfMetricExplainer
                id="osa"
                term="On-Shelf Availability (OSA %)"
                summary="Share of audited retail visits where your product was verified on shelf rather than missing. Spark targets ≥ 85% OSA across active accounts."
                formula="OSA % = On-shelf visits ÷ (On-shelf + Not found)"
              />
            </span>
            <CheckCircle2
              size={15}
              style={{
                color:
                  (hub.osaRatePct ?? 100) >= 85
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-flag-ink, #a8340f)",
              }}
            />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <p className="display text-3xl font-bold tab-num" style={TEXT}>
              {hub.osaRatePct != null ? `${hub.osaRatePct}%` : "—"}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {hub.osaDeltaPp != null ? (
                <KpiDeltaBadge
                  direction={
                    hub.osaDeltaPp > 0.2
                      ? "up"
                      : hub.osaDeltaPp < -0.2
                        ? "down"
                        : "flat"
                  }
                  label={`${hub.osaDeltaPp > 0 ? "+" : ""}${hub.osaDeltaPp.toFixed(1)}pp vs prior`}
                />
              ) : hub.osaRatePct != null ? (
                <KpiDeltaBadge
                  direction={hub.osaRatePct >= 85 ? "up" : "down"}
                  label={hub.osaRatePct >= 85 ? "Healthy OSA" : "Below 85% target"}
                />
              ) : null}
            </div>
          </div>
          <TideProgress
            height={8}
            percent={hub.osaRatePct ?? 0}
            barColor={
              (hub.osaRatePct ?? 100) >= 85
                ? "var(--spark-ok-ink)"
                : "var(--spark-flag-ink, #a8340f)"
            }
            ariaLabel="On-shelf availability rate"
          />
          <p className="text-xs tab-num" style={META}>
            {hub.onShelfCount} on shelf · {hub.notFoundCount} not found
            {hub.oosGapsCount > 0 ? ` · ${hub.oosGapsCount} OOS gaps` : ""}
          </p>
        </div>

        <div className="spark-card p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium" style={META}>
              <span>Price Tag Compliance</span>
              <ShelfMetricExplainer
                id="price-tag"
                term="Price Tag %"
                summary="Share of audited shelf visits where a legible retailer price tag was visible next to your product so shoppers know the shelf price."
                formula="Price Tag % = Tagged visits ÷ (Tagged + Missing tag)"
              />
            </span>
            <Tag size={15} style={META} />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <p className="display text-3xl font-bold tab-num" style={TEXT}>
              {hub.priceTagRatePct != null ? `${hub.priceTagRatePct}%` : "—"}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {hub.priceTagDeltaPp != null ? (
                <KpiDeltaBadge
                  direction={
                    hub.priceTagDeltaPp > 0.2
                      ? "up"
                      : hub.priceTagDeltaPp < -0.2
                        ? "down"
                        : "flat"
                  }
                  label={`${hub.priceTagDeltaPp > 0 ? "+" : ""}${hub.priceTagDeltaPp.toFixed(1)}pp vs prior`}
                />
              ) : hub.priceTagRatePct != null ? (
                <KpiDeltaBadge
                  direction={hub.priceTagRatePct >= 80 ? "up" : "down"}
                  label={hub.priceTagRatePct >= 80 ? "Tagged" : "Missing tags"}
                />
              ) : null}
            </div>
          </div>
          <TideProgress
            height={8}
            percent={hub.priceTagRatePct ?? 0}
            barColor={
              (hub.priceTagRatePct ?? 100) >= 80
                ? "var(--spark-ok-ink)"
                : "var(--spark-flag-ink, #a8340f)"
            }
            ariaLabel="Price tag compliance rate"
          />
          <p className="text-xs tab-num" style={META}>
            {hub.priceTagVisibleCount} tagged · {hub.missingTagCount} missing tag
          </p>
        </div>

        <div className="spark-card p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium" style={META}>
              <span>Facings & Shelf Gaps</span>
              <ShelfMetricExplainer
                id="oos-gap-vs-not-found"
                term="OOS Gap vs. Not Found"
                summary="Not found means zero units were located on the shelf during the audit. OOS gap means your product was on shelf, but empty holes or low-stock gaps appeared in the facing block."
              />
            </span>
            <AlertTriangle
              size={15}
              style={{
                color:
                  hub.oosGapsCount > 0
                    ? "var(--spark-flag-ink, #a8340f)"
                    : "var(--spark-text-meta)",
              }}
            />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <p className="display text-3xl font-bold tab-num" style={TEXT}>
              {hub.avgFacings != null ? hub.avgFacings : "—"}
            </p>
            <KpiDeltaBadge
              direction={hub.oosGapsCount > 0 ? "down" : "flat"}
              label={
                hub.oosGapsCount > 0
                  ? `${hub.oosGapsCount} OOS gap${hub.oosGapsCount === 1 ? "" : "s"}`
                  : "0 OOS gaps"
              }
            />
          </div>
          <p className="text-xs tab-num" style={META}>
            Avg front facings per audited shelf
          </p>
          <p className="text-xs tab-num" style={SECONDARY}>
            {filterCounts.attention}{" "}
            {filterCounts.attention === 1 ? "store" : "stores"} flagged for
            attention
          </p>
        </div>

        <div className="spark-card p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={META}>
              Observed Price & Target MSRP
            </span>
            <TrendingUp size={15} style={META} />
          </div>
          <p className="display text-3xl font-bold tab-num" style={TEXT}>
            {hub.medianPrice ? `$${hub.medianPrice}` : "—"}
          </p>
          <p className="text-xs tab-num" style={META}>
            {hub.minPrice && hub.maxPrice
              ? `Range $${hub.minPrice}–$${hub.maxPrice} (${hub.pricedVisitsCount} reads)`
              : "No legible shelf prices read in window"}
          </p>
          <label className="flex items-center gap-1.5 pt-0.5 text-xs">
            <span className="shrink-0 font-medium" style={META}>
              Target MSRP $
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={msrpInput}
              onChange={(e) => setMsrpInput(e.target.value)}
              placeholder={hub.medianPrice ?? "e.g. 2.49"}
              aria-label="Target MSRP price in dollars"
              className="spark-input w-24 px-2 py-1 rounded-md text-xs tab-num"
            />
          </label>
        </div>
      </section>

      {/* 1b. On-demand Merchandising & Shopper Brief */}
      <section
        data-testid="shelf-ai-merchandising-brief-card"
        aria-label="Merchandising and shopper brief"
        className="spark-data-card space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5">
              <FileText size={14} strokeWidth={1.85} style={META} aria-hidden="true" />
              <h2 className="display text-base font-bold m-0" style={TEXT}>
                Merchandising &amp; Shopper Brief
              </h2>
            </div>
            <p className="text-xs mt-0.5 m-0" style={META}>
              Executive readout synthesizing OSA compliance, MSRP drift, shelf execution, and shopper voice for this window.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {aiBrief?.ok ? (
              <>
                <CopyMorphButton
                  onCopy={async () => {
                    const text = [
                      aiBrief.headline,
                      aiBrief.summary,
                      ...aiBrief.bullets.slice(0, 3).map((b) => `• ${b}`),
                    ]
                      .filter(Boolean)
                      .join("\n\n");
                    await navigator.clipboard?.writeText(text);
                    showAlert("Merchandising brief copied.", "success");
                  }}
                  label="Copy brief"
                  copiedLabel="Copied"
                  title="Copy merchandising brief to clipboard"
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const rangePart =
                      effectiveStart && effectiveEnd
                        ? ` from ${effectiveStart} to ${effectiveEnd}`
                        : "";
                    const scopePart = scope.active
                      ? ` in ${scope.summaryLabel}`
                      : "";
                    dispatchOpenAskSpark({
                      tenantId: String(tenantId),
                      question: `Follow up on our merchandising & shopper brief${scopePart}${rangePart} ("${aiBrief.headline}"): which stores and distributor actions should we prioritize first?`,
                    });
                  }}
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare size={12.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Ask Spark</span>
                </button>
                <button
                  type="button"
                  data-testid="shelf-generate-ai-brief-btn"
                  disabled={aiBriefLoading}
                  onClick={() => void handleGenerateAiBrief()}
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileText size={12.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>{aiBriefLoading ? "Refreshing…" : "Refresh brief"}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="shelf-generate-ai-brief-btn"
                disabled={aiBriefLoading}
                onClick={() => void handleGenerateAiBrief()}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileText size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>
                  {aiBriefLoading
                    ? "Generating brief…"
                    : "Generate merchandising brief"}
                </span>
              </button>
            )}
          </div>
        </div>

        {aiBriefLoading && !aiBrief ? (
          <div aria-busy="true" className="space-y-2 pt-1">
            <div className="h-4 w-2/3 rounded skeleton-block" />
            <div className="h-3.5 w-full rounded skeleton-block" />
            <div className="h-3.5 w-5/6 rounded skeleton-block" />
          </div>
        ) : null}

        {aiBriefError ? (
          <div
            role="alert"
            className="rounded-lg px-3 py-2 text-xs font-medium"
            style={WARN_PILL}
          >
            {aiBriefError}
          </div>
        ) : null}

        {aiBrief?.ok ? (
          <div
            className="rounded-xl p-4 space-y-2.5"
            style={{ ...BORDER, background: "var(--spark-surface-2)" }}
          >
            <p className="text-sm font-bold m-0" style={TEXT}>
              {aiBrief.headline}
            </p>
            {aiBrief.summary ? (
              <p className="text-xs leading-relaxed m-0" style={SECONDARY}>
                {aiBrief.summary}
              </p>
            ) : null}
            {aiBrief.bullets.length > 0 ? (
              <ul
                className="space-y-1.5 m-0 pl-4 list-disc text-xs leading-relaxed"
                style={TEXT}
              >
                {aiBrief.bullets.slice(0, 3).map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 2. Weekly OSA % & Price-Tag Trend + OSA by Market */}
      <section className="spark-card p-5 sm:p-6 space-y-2">
        {(hub.weeklyTrend?.length ?? 0) > 1 ? (
          <>
            <ChartBlock
              title="Weekly OSA % & price-tag compliance trend"
              height={210}
              categoryHeader="Week"
              valueHeader="OSA %"
              secondaryHeader="Price tag %"
              tableRows={(hub.weeklyTrend ?? []).map((w) => ({
                label: w.weekStart,
                value: w.osaRatePct != null ? `${w.osaRatePct}%` : "—",
                secondary: w.priceTagRatePct != null ? `${w.priceTagRatePct}%` : "—",
              }))}
            >
              <Suspense fallback={null}>
                <LazyLineCanvas
                  data={{
                    labels: (hub.weeklyTrend ?? []).map((w) => w.weekStart),
                    datasets: [
                      lineSeries({
                        label: "OSA %",
                        data: (hub.weeklyTrend ?? []).map((w) => w.osaRatePct ?? null),
                        color: seriesColor(0),
                      }),
                      lineSeries({
                        label: "Price tag %",
                        data: (hub.weeklyTrend ?? []).map((w) => w.priceTagRatePct ?? null),
                        color: seriesColor(3),
                      }),
                    ],
                  }}
                  options={chartOptions<"line">({
                    legend: true,
                    format: percentLabel,
                    suggestedMax: 100,
                  })}
                  plugins={[hoverCrosshairPlugin, osaTargetYPlugin]}
                />
              </Suspense>
            </ChartBlock>
            <p className="text-xs" style={META}>
              Weekly compliance trajectory across audited shelf visits in this date window.
            </p>
          </>
        ) : (
          <SparkEmptyState
            className="!py-6"
            title="Not enough weekly audits for a trend yet"
            body="At least two weeks of audited shelf visits in this window are needed to plot the weekly OSA % and price-tag trajectory."
          />
        )}
      </section>

      {marketOsaRows.length > 1 ? (
        <section className="spark-card p-5 sm:p-6 space-y-2">
          <ChartBlock
            title="On-shelf availability (OSA %) by market"
            height={Math.max(150, Math.min(10, marketOsaRows.length) * 34 + 36)}
            categoryHeader="Market"
            valueHeader="OSA %"
            tableRows={marketOsaRows.map((m) => ({
              label: `${m.market} (${m.stores} ${m.stores === 1 ? "store" : "stores"}, n=${m.visitCount})`,
              value: m.osaRatePct,
            }))}
          >
            <Suspense fallback={null}>
              <LazyBarCanvas
                data={{
                  labels: marketOsaRows
                    .slice(0, 10)
                    .map((m) => `${m.market} (n=${m.visitCount})`),
                  datasets: [
                    barSeries({
                      label: "OSA %",
                      data: marketOsaRows.slice(0, 10).map((m) => m.osaRatePct),
                      horizontal: true,
                    }),
                  ],
                }}
                options={chartOptions<"bar">({
                  horizontal: true,
                  format: percentLabel,
                  suggestedMax: 100,
                })}
                plugins={[everyPercentValue, osaTargetXPlugin]}
              />
            </Suspense>
          </ChartBlock>
          <p className="text-xs" style={META}>
            Lowest-compliance markets listed first — switch to Table to copy rows.
          </p>
        </section>
      ) : null}

      {/* 3. Store-by-Store Shelf, Missing Tag & MSRP Drift Table */}
      <section className="spark-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="display text-lg font-bold">
              Store Shelf Compliance & MSRP Drift
            </h2>
            <p className="text-xs mt-0.5" style={META}>
              {targetMsrp != null
                ? `Flagging shelf prices drifting ±5% or more from $${targetMsrp.toFixed(2)} ${
                    msrpInput.trim() ? "target MSRP" : "observed median"
                  }. Click any store to open its Store Profile.`
                : "Click any store to inspect visits, logistics notes, and shelf history in StoreSheet."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search
                size={14}
                className="absolute left-2.5 pointer-events-none"
                style={META}
              />
              <input
                type="search"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                placeholder="Search store or market…"
                aria-label="Search stores in shelf compliance table"
                className="spark-input pl-8 pr-3 py-1.5 rounded-lg text-xs w-56"
              />
            </label>
            <span data-testid="shelf-copy-fix-digest" className="inline-flex">
              <button
                type="button"
                data-testid="shelf-copy-fix-digest-btn"
                disabled={fixPackRows.length === 0}
                onClick={() => {
                  const digest = formatDistributorShelfFixDigest({
                    brandName: tenantSlug || "Brand",
                    startDate: effectiveStart,
                    endDate: effectiveEnd,
                    targetMsrp,
                    rows: fixPackRows,
                  });
                  void navigator.clipboard
                    ?.writeText(digest)
                    .then(() => {
                      showAlert(
                        `Distributor shelf fix digest copied (${fixPackRows.length} flagged ${fixPackRows.length === 1 ? "door" : "doors"}).`,
                        "success",
                      );
                    })
                    .catch(() => {
                      showAlert("Could not copy digest to clipboard.", "warning");
                    });
                }}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                title="Copy a Slack/email punch list of flagged doors for UNFI, KeHE, or broker reps"
              >
                <Copy size={12.5} aria-hidden="true" />
                <span className="tab-num">
                  Copy Fix Digest ({fixPackRows.length})
                </span>
              </button>
            </span>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                data-testid="shelf-export-share-menu-btn"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                aria-controls={exportMenuOpen ? "shelf-export-share-menu" : undefined}
                onClick={() => setExportMenuOpen((open) => !open)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setExportMenuOpen(true);
                  }
                }}
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={12.5} strokeWidth={1.85} aria-hidden="true" />
                <span>Export &amp; share</span>
                <ChevronDown
                  size={12}
                  strokeWidth={2}
                  className={`transition-transform duration-150 ${exportMenuOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {exportMenuOpen ? (
                <div
                  id="shelf-export-share-menu"
                  role="menu"
                  aria-label="Shelf audit export and share actions"
                  className="absolute right-0 mt-1.5 w-60 rounded-[12px] p-1.5 z-40 space-y-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 10px 28px rgba(0, 0, 0, 0.16))",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="shelf-copy-buyer-brief-btn"
                    disabled={visibleStores.length === 0}
                    onClick={() => {
                      setExportMenuOpen(false);
                      const brief = formatShelfMerchandisingBrief({
                        brandName: tenantSlug || "Brand",
                        startDate: effectiveStart,
                        endDate: effectiveEnd,
                        targetMsrp,
                        stores: visibleStores,
                        beforeAfterCount: beforeAfterPairs.length,
                      });
                      void navigator.clipboard
                        ?.writeText(brief)
                        .then(() => {
                          showAlert("Merchandising & pricing brief copied.", "success");
                        })
                        .catch(() => {
                          showAlert("Could not copy brief to clipboard.", "warning");
                        });
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)] disabled:opacity-45 disabled:cursor-not-allowed"
                    style={TEXT}
                    title="Copy executive shelf compliance and pricing summary"
                  >
                    <Copy size={13} strokeWidth={1.85} style={META} aria-hidden="true" />
                    <span>Copy buyer brief</span>
                  </button>

                  <CanEdit>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="shelf-build-buyer-deck-btn"
                    disabled={visibleStores.length === 0}
                    onClick={() => {
                      setExportMenuOpen(false);
                      useBuyerPackStore.getState().openBuyerPack({
                        tenantId: String(tenantId),
                        retailer: primaryShelfRetailer || undefined,
                        market: scope.states.length === 1 ? scope.states[0] : undefined,
                        startDate: effectiveStart || undefined,
                        endDate: effectiveEnd || undefined,
                      });
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-left cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)] disabled:opacity-45 disabled:cursor-not-allowed"
                    style={TEXT}
                    title="Package shelf compliance and pricing proof into a Retail Buyer Deck"
                  >
                    <FileText size={13} strokeWidth={1.85} style={META} aria-hidden="true" />
                    <span className="truncate">
                      {primaryShelfRetailer
                        ? `Build Buyer Deck · ${primaryShelfRetailer}`
                        : "Build Buyer Deck"}
                    </span>
                  </button>
                  </CanEdit>

                  <div
                    className="my-1 border-t"
                    style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
                  />

                  <button
                    type="button"
                    role="menuitem"
                    data-testid="shelf-export-csv-btn"
                    disabled={visibleStores.length === 0}
                    onClick={() => {
                      setExportMenuOpen(false);
                      downloadShelfCsv(
                        `shelf-compliance-${effectiveStart || "all"}-to-${effectiveEnd || "now"}.csv`,
                        [
                          "Store",
                          "Market",
                          "State",
                          "Visits",
                          "Latest Date",
                          "Latest Status",
                          "OSA %",
                          "Latest Facings",
                          "Avg Facings",
                          "Latest Shelf Price ($)",
                          "Price Drift %",
                          "Missing Tags",
                          "OOS Gaps",
                          "Stockout Signal",
                          "Competitor Promo",
                        ],
                        visibleStores.map((row) => {
                          const drift = computePriceDrift(row.latestPrice, targetMsrp);
                          return [
                            row.storeName,
                            row.market,
                            row.stateCode,
                            row.visitCount,
                            row.latestDate,
                            row.latestStatus,
                            row.osaRatePct,
                            row.latestFacings,
                            row.avgFacings,
                            row.latestPrice,
                            drift ? drift.deltaPct : row.priceDriftPct,
                            row.missingTagVisits,
                            row.oosGapVisits,
                            row.stockoutSignal,
                            row.competitorPromo,
                          ];
                        }),
                      );
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)] disabled:opacity-45 disabled:cursor-not-allowed"
                    style={TEXT}
                  >
                    <Download size={13} strokeWidth={1.85} style={META} aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    data-testid="shelf-export-flagged-csv-btn"
                    disabled={fixPackRows.length === 0}
                    onClick={() => {
                      setExportMenuOpen(false);
                      const csv = buildDistributorShelfFixCsv(fixPackRows, targetMsrp);
                      downloadShelfCsv(
                        `distributor-shelf-fix-pack-${effectiveEnd || "latest"}.csv`,
                        csv.headers,
                        csv.rows,
                      );
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)] disabled:opacity-45 disabled:cursor-not-allowed"
                    style={TEXT}
                    title="Download CSV of flagged doors only"
                  >
                    <Download size={13} strokeWidth={1.85} style={META} aria-hidden="true" />
                    <span>Export Flagged CSV ({fixPackRows.length})</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    data-testid="shelf-print-btn"
                    onClick={() => {
                      setExportMenuOpen(false);
                      window.setTimeout(() => window.print(), 80);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)]"
                    style={TEXT}
                    title="Print or save this shelf compliance view as PDF"
                  >
                    <Printer size={13} strokeWidth={1.85} style={META} aria-hidden="true" />
                    <span>Print / PDF</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <LeafTabs
          size="sm"
          ariaLabel="Filter stores by shelf issue"
          className="flex-wrap"
          value={storeFilter}
          onChange={setStoreFilter}
          options={[
            { key: "all", label: "All audited", count: filterCounts.all },
            { key: "attention", label: "Needs attention", count: filterCounts.attention },
            { key: "oos", label: "OOS / Not found", count: filterCounts.oos },
            { key: "missing_tag", label: "Missing tag", count: filterCounts.missing_tag },
            { key: "price_drift", label: "MSRP drift", count: filterCounts.price_drift },
            { key: "low_facings", label: "Low facings (≤2)", count: filterCounts.low_facings },
          ]}
        />

        {visibleStores.length === 0 ? (
          <SparkEmptyState
            className="!py-6"
            title={
              stores.length === 0
                ? "No audited shelf readings yet"
                : "No stores match the current filter"
            }
            body={
              stores.length === 0
                ? "Shelf photos filed on approved retail recaps appear here automatically."
                : "Try clearing the search query or switching back to All audited doors."
            }
            action={
              stores.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStoreFilter("all");
                    setStoreQuery("");
                  }}
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
                >
                  Reset filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile audited-door cards */}
            <div
              data-testid="shelf-voice-mobile-cards"
              className="md:hidden divide-y rounded-xl overflow-hidden"
              style={{
                ...BORDER,
                background: "var(--spark-surface)",
              }}
            >
              {visibleStores.map((row) => {
                const statusBadge = shelfStatusBadge(row.latestStatus);
                const drift = computePriceDrift(row.latestPrice, targetMsrp);
                const knownVisits = row.onShelfVisits + row.notFoundVisits;
                const isLowSample = knownVisits > 0 && knownVisits < 3;
                const osaTone: "ok" | "warn" | "default" =
                  isLowSample || row.osaRatePct == null
                    ? "default"
                    : row.osaRatePct >= 85
                      ? "ok"
                      : row.osaRatePct < 70
                        ? "warn"
                        : "default";
                const marketSubtitle = [
                  row.market,
                  row.stateCode &&
                  !row.market.toUpperCase().includes(row.stateCode.toUpperCase())
                    ? row.stateCode
                    : null,
                ]
                  .filter(Boolean)
                  .join(", ");
                const levelLabel = shelfLevelLabel(row.shelfLevel);
                const hasSignals =
                  row.missingTagVisits > 0 ||
                  row.oosGapVisits > 0 ||
                  Boolean(row.stockoutSignal) ||
                  Boolean(row.competitorPromo) ||
                  row.hasBeforeAfter ||
                  Boolean(levelLabel);

                return (
                  <article
                    key={`${row.storeKey || row.storeName}-${row.latestDate}`}
                    className="p-3.5 space-y-2.5 text-xs"
                    style={{
                      borderColor: "var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            openStoreSheet({
                              storeKey: row.storeKey || undefined,
                              recapId: row.latestRecapUuid || undefined,
                              storeName: row.storeName,
                              fallbackTitle: row.storeName,
                            })
                          }
                          className="font-semibold text-sm text-left hover:underline cursor-pointer bg-transparent border-0 p-0"
                          style={TEXT}
                        >
                          {row.storeName}
                        </button>
                        <p className="text-xs tab-num m-0 mt-0.5" style={META}>
                          {marketSubtitle || "Unmapped"} · {row.visitCount}{" "}
                          {row.visitCount === 1 ? "visit" : "visits"}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className="inline-flex px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap"
                          style={statusBadge.style}
                        >
                          {statusBadge.label}
                        </span>
                        {row.latestDate ? (
                          <span className="text-xs tab-num" style={META}>
                            {row.latestDate}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 tab-num">
                      <div
                        className="rounded-lg px-2.5 py-1.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <p className="text-xs m-0" style={META}>
                          OSA %
                        </p>
                        <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                          {row.osaRatePct != null ? (
                            osaTone === "ok" || osaTone === "warn" ? (
                              <span
                                className="inline-flex px-1.5 py-0.5 rounded text-xs font-semibold"
                                style={osaTone === "ok" ? OK_PILL : WARN_PILL}
                              >
                                {row.osaRatePct}%
                              </span>
                            ) : (
                              <span className="font-semibold" style={TEXT}>
                                {row.osaRatePct}%
                              </span>
                            )
                          ) : (
                            <span style={META}>—</span>
                          )}
                          {isLowSample ? (
                            <span
                              className="text-xs"
                              style={META}
                              title="Small sample (fewer than 3 audited visits)"
                            >
                              n={knownVisits}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div
                        className="rounded-lg px-2.5 py-1.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <p className="text-xs m-0" style={META}>
                          Facings
                        </p>
                        <p className="font-semibold m-0 mt-0.5" style={TEXT}>
                          {row.latestFacings != null ? (
                            <>
                              {row.latestFacings}
                              {row.avgFacings != null &&
                              row.avgFacings !== row.latestFacings ? (
                                <span
                                  className="font-normal text-xs"
                                  style={META}
                                >
                                  {" "}
                                  (avg {row.avgFacings})
                                </span>
                              ) : null}
                            </>
                          ) : (
                            "—"
                          )}
                        </p>
                      </div>

                      <div
                        className="rounded-lg px-2.5 py-1.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <p className="text-xs m-0" style={META}>
                          Shelf price
                        </p>
                        <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                          <span className="font-semibold" style={TEXT}>
                            {row.latestPrice ? `$${row.latestPrice}` : "—"}
                          </span>
                          {drift ? (
                            <span
                              className="px-1.5 py-0.5 rounded text-xs font-semibold"
                              style={drift.isDrift ? WARN_PILL : OK_PILL}
                            >
                              {drift.deltaPct > 0 ? "+" : ""}
                              {drift.deltaPct}%
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {hasSignals ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.missingTagVisits > 0 ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold tab-num"
                            style={WARN_PILL}
                          >
                            Missing tag ({row.missingTagVisits})
                          </span>
                        ) : null}
                        {row.oosGapVisits > 0 ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold tab-num"
                            style={WARN_PILL}
                          >
                            OOS gap ({row.oosGapVisits})
                          </span>
                        ) : null}
                        {row.stockoutSignal ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={WARN_PILL}
                            title={row.stockoutSignal}
                          >
                            Stockout
                          </span>
                        ) : null}
                        {row.competitorPromo ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={MUTED_PILL}
                            title={row.competitorPromo}
                          >
                            Comp promo
                          </span>
                        ) : null}
                        {row.hasBeforeAfter ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={OK_PILL}
                          >
                            Before/After
                          </span>
                        ) : null}
                        {levelLabel ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={MUTED_PILL}
                          >
                            {levelLabel}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {/* Desktop audited-doors table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
              <thead>
                <tr style={META}>
                  {(
                    [
                      { key: "store" as const, label: "Store / Market", align: "left", defaultDir: "asc" as const },
                      { key: "last_audited" as const, label: "Last Audited & Status", align: "left", defaultDir: "desc" as const },
                      { key: "osa" as const, label: "OSA %", align: "right", defaultDir: "asc" as const },
                      { key: "facings" as const, label: "Facings", align: "right", defaultDir: "desc" as const },
                      { key: "price" as const, label: "Shelf Price", align: "right", defaultDir: "desc" as const },
                      { key: "msrp_drift" as const, label: "MSRP Drift %", align: "right", defaultDir: "desc" as const },
                      { key: "missing_tags" as const, label: "Missing Tags", align: "right", defaultDir: "desc" as const },
                      { key: "oos_visits" as const, label: "OOS & Signals", align: "right", defaultDir: "desc" as const },
                    ]
                  ).map((col) => {
                    const active = storeSortKey === col.key;
                    const ariaSort = active
                      ? storeSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none";
                    return (
                      <th
                        key={col.key}
                        aria-sort={ariaSort}
                        className={`py-2 ${col.align === "right" ? "text-right" : ""} ${
                          col.key === "oos_visits" ? "" : "pr-3"
                        } ${col.key === "store" ? "sticky left-0 z-[3]" : ""}`.trim()}
                        style={
                          col.key === "store"
                            ? { background: "var(--spark-surface)" }
                            : undefined
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleStoreSort(col.key, col.defaultDir)}
                          className={`inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 font-semibold whitespace-nowrap ${
                            col.align === "right" ? "justify-end" : ""
                          }`}
                          style={{
                            color: active ? "var(--spark-text)" : "var(--spark-text-meta)",
                          }}
                        >
                          <span>{col.label}</span>
                          <ArrowUpDown
                            size={11}
                            strokeWidth={active ? 2.2 : 1.6}
                            aria-hidden="true"
                          />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleStores.map((store) => {
                  const statusBadge = shelfStatusBadge(store.latestStatus);
                  const drift = computePriceDrift(store.latestPrice, targetMsrp);
                  const knownVisits = store.onShelfVisits + store.notFoundVisits;
                  const isLowSample = knownVisits > 0 && knownVisits < 3;
                  const osaTone: "ok" | "warn" | "default" =
                    isLowSample || store.osaRatePct == null
                      ? "default"
                      : store.osaRatePct >= 85
                        ? "ok"
                        : store.osaRatePct < 70
                          ? "warn"
                          : "default";
                  return (
                    <tr
                      key={`${store.storeKey || store.storeName}-${store.latestDate}`}
                      style={{
                        borderTop: "1px solid var(--spark-border)",
                        contentVisibility: "auto",
                        containIntrinsicSize: "auto 52px",
                      }}
                    >
                      <td
                        className="py-2.5 pr-3 sticky left-0 z-[1]"
                        style={{ background: "var(--spark-surface)" }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            openStoreSheet({
                              storeKey: store.storeKey || undefined,
                              recapId: store.latestRecapUuid || undefined,
                              storeName: store.storeName,
                              fallbackTitle: store.storeName,
                            })
                          }
                          className="font-semibold text-left hover:underline cursor-pointer"
                          style={TEXT}
                        >
                          {store.storeName}
                        </button>
                        <div className="text-xs tab-num" style={META}>
                          {store.market} · {store.visitCount}{" "}
                          {store.visitCount === 1 ? "visit" : "visits"}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="inline-flex px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap"
                            style={statusBadge.style}
                          >
                            {statusBadge.label}
                          </span>
                          {store.latestDate ? (
                            <span className="text-xs tab-num" style={META}>
                              {store.latestDate}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tab-num font-semibold align-top whitespace-nowrap">
                        <div>
                          {store.osaRatePct != null ? (
                            osaTone === "ok" || osaTone === "warn" ? (
                              <span
                                className="inline-flex px-1.5 py-0.5 rounded text-xs font-semibold"
                                style={osaTone === "ok" ? OK_PILL : WARN_PILL}
                              >
                                {store.osaRatePct}%
                              </span>
                            ) : (
                              <span>{store.osaRatePct}%</span>
                            )
                          ) : (
                            "—"
                          )}
                        </div>
                        {store.osaRatePct != null ? (
                          <TableHairlineMeter
                            pct={store.osaRatePct}
                            name="osa"
                            tone={osaTone}
                            align="right"
                            className="ml-auto max-w-[84px]"
                          />
                        ) : null}
                        {knownVisits > 0 ? (
                          <div className="text-xs font-normal mt-0.5" style={META}>
                            ({store.onShelfVisits}/{knownVisits} clear)
                          </div>
                        ) : null}
                        {isLowSample ? (
                          <div className="mt-0.5">
                            <span
                              data-testid="shelf-low-sample-badge"
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                              style={MUTED_PILL}
                              title="Small sample (fewer than 3 audited visits)"
                            >
                              Low sample
                            </span>
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 text-right tab-num">
                        {store.latestFacings != null ? (
                          <span>
                            <strong>{store.latestFacings}</strong>
                            {store.avgFacings != null &&
                            store.avgFacings !== store.latestFacings ? (
                              <span style={META}> (avg {store.avgFacings})</span>
                            ) : null}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tab-num">
                        {store.latestPrice ? (
                          <span className="font-semibold">${store.latestPrice}</span>
                        ) : (
                          <span style={META}>—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tab-num">
                        {drift ? (
                          <span
                            className="px-1.5 py-0.5 rounded text-xs font-semibold"
                            style={drift.isDrift ? WARN_PILL : OK_PILL}
                          >
                            {drift.deltaPct > 0 ? "+" : ""}
                            {drift.deltaPct}%
                          </span>
                        ) : (
                          <span style={META}>—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tab-num">
                        {store.missingTagVisits > 0 ? (
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-semibold"
                            style={WARN_PILL}
                          >
                            {store.missingTagVisits} missing
                          </span>
                        ) : (
                          <span style={META}>0</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                          {store.oosGapVisits > 0 ? (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={WARN_PILL}
                            >
                              OOS gap ({store.oosGapVisits})
                            </span>
                          ) : null}
                          {store.stockoutSignal ? (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={WARN_PILL}
                              title={store.stockoutSignal}
                            >
                              Stockout note
                            </span>
                          ) : null}
                          {store.competitorPromo ? (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={MUTED_PILL}
                              title={store.competitorPromo}
                            >
                              Comp promo
                            </span>
                          ) : null}
                          {store.hasBeforeAfter ? (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={OK_PILL}
                            >
                              Before/After
                            </span>
                          ) : null}
                          {shelfLevelLabel(store.shelfLevel) ? (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={MUTED_PILL}
                            >
                              {shelfLevelLabel(store.shelfLevel)}
                            </span>
                          ) : null}
                          {(store.adjacentCompetitors ?? []).slice(0, 2).map((comp) => (
                            <span
                              key={comp}
                              className="px-2 py-0.5 rounded-md text-xs font-semibold"
                              style={MUTED_PILL}
                              title={`Spotted adjacent on shelf: ${comp}`}
                            >
                              Next to {comp}
                            </span>
                          ))}
                          {!store.oosGapVisits &&
                          !store.stockoutSignal &&
                          !store.competitorPromo &&
                          !store.hasBeforeAfter &&
                          !shelfLevelLabel(store.shelfLevel) &&
                          !(store.adjacentCompetitors?.length) ? (
                            <span style={META}>—</span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot
                data-testid="shelf-benchmark-footer"
                style={{
                  borderTop: "2px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
              >
                <tr className="font-semibold tab-num" style={TEXT}>
                  <td
                    className="py-2.5 pr-3 sticky left-0 z-[2]"
                    style={{ background: "var(--spark-surface-2)" }}
                  >
                    Program Shelf Benchmark ({shelfBenchmark.totalStores}{" "}
                    {shelfBenchmark.totalStores === 1 ? "door" : "doors"})
                  </td>
                  <td className="py-2.5 pr-3" style={META}>
                    {shelfBenchmark.totalVisits} audits · {shelfBenchmark.flaggedDoors} flagged
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    {shelfBenchmark.weightedOsaPct != null
                      ? `${shelfBenchmark.weightedOsaPct}%`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    {shelfBenchmark.avgFacings != null
                      ? `${shelfBenchmark.avgFacings} avg`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    {shelfBenchmark.medianPrice
                      ? `$${shelfBenchmark.medianPrice} med`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    {shelfBenchmark.avgAbsDriftPct != null
                      ? `±${shelfBenchmark.avgAbsDriftPct}% avg`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    {shelfBenchmark.totalMissingTags}
                  </td>
                  <td className="py-2.5 text-right">
                    {shelfBenchmark.totalOosGaps} OOS / not found
                  </td>
                </tr>
              </tfoot>
            </table>
            </div>
          </>
        )}
      </section>

      {/* 4. Before & After Shelf Comparison + Audited Shelf Proof Photos */}
      {beforeAfterPairs.length > 0 ? (
        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="display text-lg font-bold">
                Before & After Shelf Proof ({beforeAfterPairs.length})
              </h2>
              <p className="text-xs mt-0.5" style={META}>
                Earliest vs latest audited shelf photos at repeat-visit doors —
                drag the scrub slider or switch to Side-by-Side.
              </p>
            </div>
            <div data-testid="shelf-before-after-mode-toggle">
              <LeafTabs
                size="sm"
                ariaLabel="Before and after comparison mode"
                value={beforeAfterMode}
                onChange={setBeforeAfterMode}
                options={[
                  { key: "slider", label: "Scrub Slider" },
                  { key: "side_by_side", label: "Side-by-Side" },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {beforeAfterPairs.map((pair) => (
              <article
                key={`${pair.storeKey || pair.storeName}-${pair.afterPhoto.fileId}`}
                className="rounded-xl p-3.5 space-y-2.5"
                style={{ ...BORDER, background: "var(--spark-surface-2)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: pair.storeKey || undefined,
                          recapId: pair.afterPhoto.recapUuid || undefined,
                          storeName: pair.storeName,
                          fallbackTitle: pair.storeName,
                        })
                      }
                      className="font-semibold text-sm hover:underline cursor-pointer text-left"
                      style={TEXT}
                    >
                      {pair.storeName}
                    </button>
                    <p className="text-xs tab-num" style={META}>
                      {pair.market} · {pair.photoCount} audited shelf photos
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {pair.beforePhoto.facings != null &&
                    pair.afterPhoto.facings != null ? (
                      <span
                        className="px-2 py-0.5 rounded-md text-xs font-semibold tab-num"
                        style={
                          pair.afterPhoto.facings >= pair.beforePhoto.facings
                            ? OK_PILL
                            : WARN_PILL
                        }
                      >
                        Facings {pair.beforePhoto.facings} →{" "}
                        {pair.afterPhoto.facings}
                      </span>
                    ) : null}
                    {beforeAfterMode === "slider" ? (
                      <button
                        type="button"
                        onClick={() => openPhotoInLightbox(pair.afterPhoto.fileId)}
                        className="spark-btn-ghost !py-0.5 !px-2 !text-xs cursor-pointer"
                      >
                        Zoom
                      </button>
                    ) : null}
                  </div>
                </div>

                {beforeAfterMode === "slider" ? (
                  <BeforeAfterPhotoSlider
                    beforeUrl={pair.beforePhoto.photoUrl}
                    afterUrl={pair.afterPhoto.photoUrl}
                    beforeDate={pair.beforePhoto.eventDate}
                    afterDate={pair.afterPhoto.eventDate}
                    storeName={pair.storeName}
                    firstFacings={pair.beforePhoto.facings}
                    latestFacings={pair.afterPhoto.facings}
                    visitCount={pair.photoCount}
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        ["Before", pair.beforePhoto],
                        ["Latest", pair.afterPhoto],
                      ] as const
                    ).map(([tag, photo]) => {
                      const badge = shelfStatusBadge(photo.productOnShelf);
                      return (
                        <button
                          key={`${tag}-${photo.fileId}`}
                          type="button"
                          onClick={() => openPhotoInLightbox(photo.fileId)}
                          className="rounded-lg overflow-hidden text-left cursor-pointer transition hover:opacity-95"
                          style={{ ...BORDER, background: "var(--spark-surface)" }}
                        >
                          <div className="relative aspect-[4/3] overflow-hidden">
                            <div className="absolute inset-0 w-full h-full">
                              <RecapPhotoImg
                                displayUrl={photo.photoUrl}
                                rawUrl={photo.photoUrl}
                                width={400}
                                preferDirectThumb
                                eager
                                alt={`${tag} shelf at ${pair.storeName}`}
                                className="w-full h-full"
                              />
                            </div>
                            <span
                              className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded text-xs font-semibold"
                              style={{
                                background: "rgba(20, 22, 15, 0.8)",
                                color: "#ffffff",
                              }}
                            >
                              {tag} · {photo.eventDate}
                            </span>
                          </div>
                          <div className="p-2 flex flex-wrap items-center gap-1.5 text-xs tab-num">
                            <span
                              className="px-1.5 py-0.5 rounded font-semibold"
                              style={badge.style}
                            >
                              {badge.label}
                            </span>
                            {photo.facings != null ? (
                              <span style={SECONDARY}>
                                {photo.facings} facings
                              </span>
                            ) : null}
                            {photo.price ? (
                              <span className="font-semibold" style={TEXT}>
                                ${photo.price}
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {shelfPhotos.length > 0 ? (
        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <Camera size={16} style={META} />
              <h2 className="display text-lg font-bold tab-num">
                Audited Shelf Photos ({visiblePhotos.length})
              </h2>
            </div>
            <LeafTabs
              size="sm"
              ariaLabel="Filter shelf photos"
              value={photoFilter}
              onChange={setPhotoFilter}
              options={[
                { key: "all", label: "All" },
                { key: "oos", label: "OOS / Gaps" },
                { key: "missing_tag", label: "Missing tag" },
                { key: "on_shelf", label: "On shelf" },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {visiblePhotos.map((p, idx) => {
              const badge = shelfStatusBadge(p.productOnShelf);
              return (
                <article
                  key={p.fileId}
                  className="rounded-xl overflow-hidden flex flex-col"
                  style={{
                    ...BORDER,
                    contentVisibility: "auto",
                    containIntrinsicSize: "auto 240px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="relative aspect-[4/3] w-full block cursor-pointer overflow-hidden"
                    style={{ background: "var(--spark-surface-2)" }}
                  >
                    <div className="absolute inset-0 w-full h-full">
                      <RecapPhotoImg
                        displayUrl={p.photoUrl}
                        rawUrl={p.photoUrl}
                        width={400}
                        preferDirectThumb
                        eager={idx < 12}
                        alt={`Shelf photo at ${p.storeName}`}
                        className="w-full h-full"
                      />
                    </div>
                    <span
                      className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-xs font-semibold"
                      style={badge.style}
                    >
                      {badge.label}
                    </span>
                    {p.price ? (
                      <span
                        className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md text-xs font-semibold tab-num"
                        style={{
                          background: "rgba(20, 22, 15, 0.82)",
                          color: "#ffffff",
                        }}
                      >
                        ${p.price}
                      </span>
                    ) : null}
                  </button>
                  <div className="p-2.5 space-y-1 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: p.storeKey || undefined,
                          recapId: p.recapUuid || undefined,
                          storeName: p.storeName,
                          fallbackTitle: p.storeName,
                        })
                      }
                      className="text-xs font-semibold text-left hover:underline cursor-pointer line-clamp-1"
                      style={TEXT}
                    >
                      {p.storeName}
                    </button>
                    <p className="text-xs tab-num line-clamp-1" style={META}>
                      {p.market} · {p.eventDate}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs tab-num">
                      {p.facings != null ? (
                        <span style={SECONDARY}>{p.facings} facings</span>
                      ) : null}
                      {p.priceTagVisible === "no" ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={WARN_PILL}
                        >
                          No tag
                        </span>
                      ) : null}
                      {p.outOfStockGap === "yes" ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={WARN_PILL}
                        >
                          OOS gap
                        </span>
                      ) : null}
                      {shelfLevelLabel(p.shelfLevel) ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={MUTED_PILL}
                        >
                          {shelfLevelLabel(p.shelfLevel)}
                        </span>
                      ) : null}
                      {(p.adjacentCompetitors ?? []).slice(0, 2).map((comp) => (
                        <span
                          key={comp}
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={MUTED_PILL}
                        >
                          {comp}
                        </span>
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 5. Competitor Voice & Rising Mentions by Market */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 spark-card p-5 sm:p-6">
          <CompetitorMentions
            tenantId={tenantId}
            startDate={effectiveStart}
            endDate={effectiveEnd}
          />
        </div>

        <div className="lg:col-span-6 spark-card p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="display text-lg font-bold">
              Rising Competitor Mentions by Market
            </h2>
            <p className="text-xs mt-0.5" style={META}>
              Shopper brand mentions grouped by market vs the prior equal-length
              window. Click any store to open StoreSheet.
            </p>
          </div>

          {competitorMarkets.length === 0 ? (
            <SparkEmptyState
              className="!py-6"
              title="No market competitor mentions yet"
              body="No market-attributed competitor mentions were recorded in this window. Shopper mentions filed in approved recaps appear here automatically."
            />
          ) : (
            <div className="space-y-2.5">
              {competitorMarkets.slice(0, 12).map((cm) => {
                const badge = trendBadgeMeta(cm.trend);
                return (
                  <div
                    key={`${cm.market}-${cm.competitorBrand}`}
                    className="rounded-xl p-3.5 space-y-1.5"
                    style={{ ...BORDER, background: "var(--spark-surface-2)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm" style={TEXT}>
                          {cm.competitorBrand}
                        </span>
                        <span className="text-xs" style={META}>
                          in {cm.market}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-2 tab-num text-xs">
                        <span className="font-semibold" style={TEXT}>
                          {cm.mentionCount}{" "}
                          {cm.mentionCount === 1 ? "recap" : "recaps"}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-semibold"
                          style={{
                            background: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                          }}
                        >
                          {badge.label}
                          {cm.priorMentionCount > 0
                            ? ` (${cm.delta > 0 ? "+" : ""}${cm.delta} vs ${cm.priorMentionCount})`
                            : ""}
                        </span>
                      </div>
                    </div>
                    {cm.sampleQuote ? (
                      <p className="text-xs leading-relaxed" style={SECONDARY}>
                        “{cm.sampleQuote}”
                      </p>
                    ) : null}
                    {cm.sampleStoreName ? (
                      <button
                        type="button"
                        onClick={() =>
                          openStoreSheet({
                            storeKey: cm.sampleStoreKey || undefined,
                            recapId: cm.sampleRecapUuid || undefined,
                            storeName: cm.sampleStoreName,
                            fallbackTitle: cm.sampleStoreName,
                          })
                        }
                        className="text-xs font-medium underline underline-offset-2 cursor-pointer"
                        style={META}
                      >
                        Example door: {cm.sampleStoreName} →
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 6. In-Store Competitor Promo Alerts */}
      {competitorPromos.length > 0 ? (
        <section className="spark-card p-5 sm:p-6 space-y-3">
          <div>
            <h2 className="display text-lg font-bold tab-num">
              Field-Reported Competitor Promos ({competitorPromos.length})
            </h2>
            <p className="text-xs mt-0.5" style={META}>
              Endcap promotions, BOGOs, and rival demos flagged in approved
              shift recaps.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {competitorPromos.map((cp) => (
              <div
                key={`${cp.recapUuid}-${cp.competitorBrand}`}
                className="rounded-xl p-3.5 space-y-1.5"
                style={{ ...BORDER, background: "var(--spark-surface-2)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openStoreSheet({
                        storeKey: cp.storeKey || undefined,
                        recapId: cp.recapUuid || undefined,
                        storeName: cp.storeName,
                        fallbackTitle: cp.storeName,
                      })
                    }
                    className="font-semibold text-xs text-left hover:underline cursor-pointer"
                    style={TEXT}
                  >
                    {cp.storeName}
                  </button>
                  <span
                    className="px-2 py-0.5 rounded-md text-xs font-semibold shrink-0"
                    style={WARN_PILL}
                  >
                    {cp.competitorBrand}
                  </span>
                </div>
                <p className="text-xs tab-num" style={META}>
                  {cp.market} · {cp.eventDate}
                </p>
                <p className="text-xs leading-snug" style={SECONDARY}>
                  {cp.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {lightboxIndex !== null && lightboxItems[lightboxIndex] ? (
        <Suspense fallback={null}>
          <PhotoLightbox
            photos={lightboxItems}
            index={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onStep={setLightboxIndex}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

function parseShelfRangeParam(raw: string | null): PilotRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (
    clean === "all" ||
    clean === "30d" ||
    clean === "90d" ||
    clean === "ytd" ||
    clean === "custom"
  ) {
    return clean;
  }
  if (clean === "30") return "30d";
  if (clean === "90") return "90d";
  return null;
}

export const ShelfVoicePage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const environment = useRelayEnvironment();
  const [searchParams] = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const handleResetToNational = useCallback(() => {
    startTransition(() => setMode("national"));
  }, [setMode]);

  const initialRange = useMemo<PilotRangeKey>(() => {
    const explicitUrl =
      parseShelfRangeParam(searchParams.get("period")) ??
      parseShelfRangeParam(searchParams.get("range"));
    if (explicitUrl) return explicitUrl;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      const mapped = periodToPilotPeriodKey(storedPeriod, "90d");
      return mapped === "180d" ? "90d" : mapped;
    }
    return "90d";
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inspect URL ?period=/?range= and shared session period once on mount
  }, []);

  const [uiRange, setUiRange] = useState<PilotRangeKey>(initialRange);
  const [queryRange, setQueryRange] = useState<PilotRangeKey>(initialRange);
  const [uiCustomStart, setUiCustomStart] = useState("");
  const [queryCustomStart, setQueryCustomStart] = useState("");
  const [uiCustomEnd, setUiCustomEnd] = useState("");
  const [queryCustomEnd, setQueryCustomEnd] = useState("");

  const [msrpInput, setMsrpInput] = useState("");
  const [storeFilter, setStoreFilter] = useState<ShelfStoreFilter>("all");
  const [storeQuery, setStoreQuery] = useState("");
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [headerSnap, setHeaderSnap] = useState<ShelfHeaderSnapshot | null>(null);

  const handleRangeChange = useCallback(
    (next: PilotRangeKey) => {
      setUiRange(next);
      const norm = normalizeSharedPeriod(next);
      if (norm) setSharedPeriod(norm);
      startTransition(() => {
        setQueryRange(next);
      });
    },
    [setSharedPeriod],
  );

  const handleCustomStartChange = useCallback((next: string) => {
    setUiCustomStart(next);
    startTransition(() => {
      setQueryCustomStart(next);
    });
  }, []);

  const handleCustomEndChange = useCallback((next: string) => {
    setUiCustomEnd(next);
    startTransition(() => {
      setQueryCustomEnd(next);
    });
  }, []);

  const { periodStart: uiStart, periodEnd: uiEnd } = useMemo(
    () => resolvePilotPeriod(uiRange, uiCustomStart, uiCustomEnd),
    [uiRange, uiCustomStart, uiCustomEnd],
  );

  const { periodStart: queryStart, periodEnd: queryEnd } = useMemo(
    () => resolvePilotPeriod(queryRange, queryCustomStart, queryCustomEnd),
    [queryRange, queryCustomStart, queryCustomEnd],
  );

  // Fire TenantCompetitorMentionsQuery at T=0ms in parallel with ShelfVoiceHubQuery
  // instead of waiting in a 2-stage waterfall behind ShelfVoiceBody's Suspense boundary.
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  useEffect(() => {
    if (!tenantId || import.meta.env.VITEST) return;
    void fetchQuery(environment, TenantCompetitorMentionsQuery, {
      tenantId: String(tenantId),
      startDate: queryStart ?? "",
      endDate: queryEnd ?? "",
      ...territoryArgs,
    })
      .toPromise()
      .catch(() => {});
  }, [environment, tenantId, queryStart, queryEnd, territoryArgs]);

  const activeTargetMsrp = useMemo(
    () => parseMsrpTarget(msrpInput, headerSnap?.medianPrice),
    [msrpInput, headerSnap?.medianPrice],
  );

  const displayStart = uiStart || headerSnap?.startDate || "";
  const displayEnd = uiEnd || headerSnap?.endDate || "";

  return (
    <div className="space-y-5 w-full max-w-[1600px] spark-scale">
      <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
      {!tenantId ? (
        <SparkEmptyState
          illustration="reports-pos"
          title="Select a workspace"
          body="Select a brand workspace to view shelf compliance and competitor voice."
        />
      ) : (
        <>
          <SparkPageHeader
            eyebrow="Shelf compliance · Pricing · Competitor voice"
            title="Shelf & Voice Intelligence"
            support={
              <span className="tab-num">
                {displayStart && displayEnd
                  ? `${displayStart} → ${displayEnd}`
                  : "All time"}
                {headerSnap ? (
                  <>
                    {" "}
                    · <strong>{headerSnap.auditedVisits}</strong> audited shelf{" "}
                    {headerSnap.auditedVisits === 1 ? "visit" : "visits"}
                    {headerSnap.unreadVisits > 0
                      ? ` · ${headerSnap.unreadVisits} awaiting audit`
                      : ""}
                  </>
                ) : null}
              </span>
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                {isPending ? (
                  <span
                    className="text-xs tab-num px-2 py-0.5 rounded-md"
                    style={MUTED_PILL}
                  >
                    Updating…
                  </span>
                ) : null}
                <PilotPeriodBar
                  range={uiRange}
                  onRangeChange={handleRangeChange}
                  customStart={uiCustomStart}
                  onCustomStartChange={handleCustomStartChange}
                  customEnd={uiCustomEnd}
                  onCustomEndChange={handleCustomEndChange}
                  ariaLabel="Shelf and voice date window"
                />
                <CanEdit>
                <button
                  type="button"
                  data-testid="shelf-voice-pin-proof-btn"
                  onClick={() => {
                    if (!tenantId) return;
                    const windowLabel =
                      displayStart && displayEnd
                        ? `${displayStart} → ${displayEnd}`
                        : "All time";
                    const res = togglePinnedProofInsight(tenantId, {
                      id: `shelf_voice:${windowLabel}`,
                      source: "shelf_voice",
                      title: `Shelf & Voice Intelligence (${windowLabel})`,
                      summary: headerSnap
                        ? `${headerSnap.auditedVisits} audited shelf visits`
                        : "Shelf compliance & shopper voice snapshot",
                      windowLabel,
                    });
                    useAlertStore
                      .getState()
                      .showAlert(
                        res.pinned
                          ? "Insight pinned to Buyer Proof Pack (saved on this device)."
                          : "Removed insight pin.",
                        "success",
                      );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  Pin insight to Buyer Proof Pack
                </button>
                </CanEdit>
                <CanEdit>
                <button
                  type="button"
                  data-testid="toggle-saved-views-btn"
                  aria-expanded={savedViewsOpen}
                  onClick={() => setSavedViewsOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap"
                  style={
                    savedViewsOpen
                      ? {
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text)",
                          border: "1px solid var(--spark-text)",
                        }
                      : {
                          background: "var(--spark-surface)",
                          color: "var(--spark-text-secondary)",
                          border: "1px solid var(--spark-border)",
                        }
                  }
                >
                  <Bookmark size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Saved views</span>
                </button>
                </CanEdit>
                <button
                  type="button"
                  data-testid="shelf-voice-ask-spark-btn"
                  onClick={() => {
                    const rangePart =
                      displayStart && displayEnd
                        ? ` from ${displayStart} to ${displayEnd}`
                        : "";
                    const scopePart = scope.active
                      ? ` in ${scope.summaryLabel}`
                      : "";
                    dispatchOpenAskSpark({
                      tenantId: String(tenantId),
                      question: `Summarize our on-shelf availability, stores with missing price tags or MSRP drift, and rising competitor mentions${scopePart}${rangePart}.`,
                    });
                  }}
                  className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Ask Spark</span>
                </button>
                <Link
                  to="/setup-guide#shelf-voice"
                  className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center no-underline"
                >
                  Setup guide
                </Link>
              </div>
            }
          />

          <TerritoryScopeBadge
            scope={scope}
            onResetToNational={handleResetToNational}
          />

          {savedViewsOpen && (
            <div className="mb-4">
              <CanEdit>
              <SavedViewsDigestBar
                surface="shelf_voice"
                defaultPlaceholder="Shelf OOS & MSRP Drift · Last 90d"
                currentFilters={{
                  range: uiRange,
                  ...(uiCustomStart ? { customStart: uiCustomStart } : {}),
                  ...(uiCustomEnd ? { customEnd: uiCustomEnd } : {}),
                  ...(storeFilter !== "all" ? { storeFilter } : {}),
                  ...(storeQuery ? { storeQuery } : {}),
                  ...(msrpInput.trim() ? { targetMsrp: msrpInput.trim() } : {}),
                }}
                onApply={(f) => {
                  if (f.range) handleRangeChange(f.range as PilotRangeKey);
                  handleCustomStartChange(f.customStart ?? "");
                  handleCustomEndChange(f.customEnd ?? "");
                  setStoreFilter((f.storeFilter as ShelfStoreFilter) || "all");
                  setStoreQuery(f.storeQuery ?? "");
                  setMsrpInput(f.targetMsrp ?? "");
                }}
              />
              </CanEdit>
            </div>
          )}

          <Suspense fallback={null}>
            <CanEditPanel>
            <RegionalAlertsCard
              tenantId={String(tenantId)}
              suggestedStates={headerSnap?.suggestedStates ?? []}
              activeTargetMsrp={activeTargetMsrp}
            />
            </CanEditPanel>
          </Suspense>

          <Suspense
            fallback={
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <StudioKpiSkeleton />
                  <StudioKpiSkeleton />
                  <StudioKpiSkeleton />
                  <StudioKpiSkeleton />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 spark-card p-6 h-64 skeleton-block" />
                  <div className="lg:col-span-7 spark-card p-6 h-64 skeleton-block" />
                </div>
              </div>
            }
          >
            <ShelfVoiceBody
              key={String(tenantId)}
              tenantId={String(tenantId)}
              scope={scope}
              periodStart={queryStart}
              periodEnd={queryEnd}
              isPending={isPending}
              msrpInput={msrpInput}
              setMsrpInput={setMsrpInput}
              storeFilter={storeFilter}
              setStoreFilter={setStoreFilter}
              storeQuery={storeQuery}
              setStoreQuery={setStoreQuery}
              onHeaderSnapshot={setHeaderSnap}
            />
          </Suspense>

          <VoiceIntelligencePanel
            tenantId={String(tenantId)}
            startDate={queryStart}
            endDate={queryEnd}
            scope={scope}
          />
        </>
      )}
    </div>
  );
};

export default ShelfVoicePage;
