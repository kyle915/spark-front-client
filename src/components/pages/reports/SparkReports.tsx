import { flushSync } from "react-dom";
import type { ProgramBriefRequest } from "./ProgramBriefCard";
import useStickyState from "@/hooks/useStickyState";
import { ReportsBestPhotosQuery } from "@/api/queries/ReportsBestPhotosQuery";
import type { ReportsBestPhotosQuery as ReportsBestPhotosQueryType } from "@api/queries/__generated__/ReportsBestPhotosQuery.graphql";
import { TenantPhotoGalleryQuery } from "@/api/queries/TenantPhotoGalleryQuery";
import type { TenantPhotoGalleryQuery as TenantPhotoGalleryQueryType } from "@api/queries/__generated__/TenantPhotoGalleryQuery.graphql";
import { bestPhotoCaption, onePhotoPerStop, type FieldPhotoView } from "./fieldPhotos";
import { conversionFigure } from "./conversionTile";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { thumbUrl } from "@/utils/thumb";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkInfoTip from "@/shared/SparkInfoTip";
import { SOLID_STICKY_BAR } from "@/components/dashboard/solidStickyBar";
import SparkHubTabs from "@/shared/SparkHubTabs";
import PresentModeControl from "@/shared/PresentModeControl";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { monthOfDate } from "@/lib/storeProfile";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { Link, useSearchParams } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Layers,
  List,
  MoreHorizontal,
  Printer,
  Lock,
  Share2,
  X,
} from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import {
  buildReportsUrlParams,
  isBandVisibleInLens,
  parseReportsUrlParams,
  REPORT_LENSES,
  normalizeReportLens,
  type ReportLens,
  type ReportSectionBand,
  type ReportPhotosMode,
} from "./reportsUrlState";
import {
  buildReportsKeyTakeawaysBullets,
  buildReportsRange,
  fmtNum,
  HERO_OVERLAY_OPTIONS,
  HERO_PRIMARY_SERIES,
  isoWeekKey,
  LENS_LABEL_BY_BAND,
  mapHorizonToReportRangeKey,
  parseYmd,
  parseYmdLocal,
  REPORT_SECTIONS,
  SHARE_READINESS_CLIENT_NO_BREAKDOWN_QUERY,
  SHARE_READINESS_CLIENT_QUERY,
  SHARE_READINESS_STAFF_NO_BREAKDOWN_QUERY,
  SHARE_READINESS_STAFF_QUERY,
  weekBuckets,
  ymdLocal,
  type AccountBreakdownTab,
  type ProductBreakdownTab,
  type RangeKey,
  type ReportsRange,
  type ShareReadinessResult,
  type SharedReportHorizon,
  type VelocityKpiTab,
} from "./sparkReportsHelpers";
// eslint-disable-next-line react-refresh/only-export-components
export { buildReportsRange, mapHorizonToReportRangeKey };
export type { SharedReportHorizon };
import type { DateRange } from "react-day-picker";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs } from "@/motion/LeafTabs";
import { ProgramReportHeaderQuery } from "@/api/queries/ProgramReportHeaderQuery";
import type { ProgramReportHeaderQuery as ProgramReportHeaderQueryType } from "@api/queries/__generated__/ProgramReportHeaderQuery.graphql";
import { ProgramReportOverviewQuery } from "@/api/queries/ProgramReportOverviewQuery";
import type { ProgramReportOverviewQuery as ProgramReportOverviewQueryType } from "@api/queries/__generated__/ProgramReportOverviewQuery.graphql";
import { KpiExplainTrigger } from "@/components/ai/KpiExplanation";
import { useAuthStore } from "@/store/authStore";
import {
  normalizeSharedPeriod,
  periodToScorecardRangeKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  TerritoryScopeOverrideProvider,
  matchesTerritoryScope,
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { normalizeDashboardRatePct } from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import { normalizeCrossFilterStateCode } from "./cohortAndRepeatHelpers";
import { lazy, Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { useAlertStore } from "@/store/alertStore";
import { TenantRequestsRollupQuery } from "@/api/queries/TenantRequestsRollupQuery";
import type { TenantRequestsRollupQuery as TenantRequestsRollupQueryType } from "@api/queries/__generated__/TenantRequestsRollupQuery.graphql";
import { ConsumerBreakdownQuery } from "@/api/queries/ConsumerBreakdownQuery";
import type { ConsumerBreakdownQuery as ConsumerBreakdownQueryType } from "@api/queries/__generated__/ConsumerBreakdownQuery.graphql";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import FieldEfficiencySectionQueryNode from "./__generated__/FieldEfficiencySectionQuery.graphql";
import type { FieldEfficiencySectionQuery as FieldEfficiencySectionQueryType } from "./__generated__/FieldEfficiencySectionQuery.graphql";
import type { Chart as ChartJS } from "chart.js";
import { ChartHeadlineMetric } from "@/components/charts/ChartHeadlineMetric";
import type { WeeklyOverlayMetric } from "@/components/charts/ConsumerCharts";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import { pickTopStoresForWave, storeKeysByLabel } from "@/components/charts/rebookTopStores";
import { ChannelComparisonStrip } from "@/components/charts/ProgramPerformanceStage";
import {
  purchaseIntentBaseNote,
  type TenantChannelSplitData,
} from "@/components/charts/programPerformanceHelpers";
import { buildTrackerUrlParams } from "@/requests/masterTrackerFilters";

const ReportsRebookTopStores: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
}> = ({ tenantId, startDate, endDate }) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const storeNames = useMemo(
    () =>
      pickTopStoresForWave(
        (breakdown?.byStore ?? []).map((s) => ({
          label: s.label,
          sampled: s.consumers,
          kind: s.kind,
        })),
      ),
    [breakdown?.byStore],
  );
  if (storeNames.length === 0) return null;
  return (
    <div className="print:hidden">
      <RebookTopStoresBar
        storeNames={storeNames}
        storeKeys={storeKeysByLabel(breakdown?.byStore ?? [])}
        noun="top stores"
      />
    </div>
  );
};
import { computeWeeklyScrubReadout } from "@/components/charts/weeklyScrubMath";
import { mergeSameLabel, rankRows, sharePercent } from "@/lib/chartRows";
import { foldToOther } from "@/lib/sparkChart";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import { SparkMark } from "@/recap/SparkMark";
import { askAiSubjectFromTenant } from "@/components/ai/askAiSubjectName";
import { useConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import {
  KpiDeltaBadge,
  StudioKpiSkeleton,
} from "@/motion/StudioKpiCard";
import { splitDeltaLabel } from "@/motion/sparklineMath";
import { ofAsked } from "@/lib/consumerBreakdown";
import { TenantConversionKpisQuery } from "@/api/queries/TenantConversionKpisQuery";
import type { TenantConversionKpisQuery as TenantConversionKpisQueryType } from "@api/queries/__generated__/TenantConversionKpisQuery.graphql";
import {
  buildProgramExecutiveBrief,
  buildProgramReportCsv,
  computePriorDateWindow,
  formatPercentDelta,
  formatPointDelta,
  type DeltaBadge,
  type ReportChartMetric,
} from "./programReportHelpers";
import { DeferredReportBand } from "./DeferredReportBand";

const BuyerProofPackSheet = lazy(() => import("./BuyerProofPackSheet"));
const TenantGeoHeatmap = lazy(() => import("@/components/ai/TenantGeoHeatmap"));
const DayPicker = lazy(() => import("./LazyDayPicker"));
const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
const ExecutiveSnapshotCard = lazy(() => import("./ExecutiveSnapshotCard"));
const ProgramShareControl = lazy(() => import("./ProgramShareControl"));
const RecapFieldTotalsSection = lazy(() => import("./RecapFieldTotalsSection"));
const SampledQuestionNote = lazy(() =>
  import("./RecapFieldTotalsSection").then((m) => ({
    default: m.SampledQuestionNote,
  })),
);
const FieldEfficiencySection = lazy(() => import("./FieldEfficiencySection"));
const CohortAndRepeatSection = lazy(() => import("./CohortAndRepeatSection"));
const SalesConversionVelocityPanel = lazy(() =>
  import("./CohortAndRepeatSection").then((m) => ({
    default: m.SalesConversionVelocityPanel,
  })),
);
const ProgramInsightsBand = lazy(() =>
  import("./ProgramInsightsPanels").then((m) => ({
    default: m.ProgramInsightsBand,
  })),
);
const WeeklyUnitsOverlayBridge = lazy(() =>
  import("./ProgramInsightsPanels").then((m) => ({
    default: m.WeeklyUnitsOverlayBridge,
  })),
);
const SavedViewsDigestBar = lazy(() =>
  import("@/pilot/SavedViewsDigestBar").then((m) => ({
    default: m.SavedViewsDigestBar,
  })),
);
const VoiceIntelligencePanel = lazy(() => import("./VoiceIntelligencePanel"));
const CampaignPhotoHighlights = lazy(
  () => import("@/reports/CampaignPhotoHighlights"),
);
const OnShelfSummary = lazy(() => import("@/components/charts/OnShelfSummary"));
const MonthHighlight = lazy(() => import("@/components/explain/MonthHighlight"));
const ProgramBriefCard = lazy(() => import("./ProgramBriefCard"));
const ExecutiveInsightsStrip = lazy(
  () => import("@/components/insights/ExecutiveInsightsStrip"),
);
const ReportTopFew = lazy(() => import("./ReportTopFew"));
const ReportEvidenceStrip = lazy(() => import("./ReportEvidenceStrip"));
const RecapDecksCard = lazy(
  () => import("@/components/pages/client-recap/RecapDecksCard"),
);
const LazyRankedBars = lazy(() =>
  import("@/components/charts/LazyReportBars").then((m) => ({
    default: m.LazyRankedBars,
  })),
);
const LazyEventsPerWeekBar = lazy(() =>
  import("@/components/charts/LazyReportBars").then((m) => ({
    default: m.LazyEventsPerWeekBar,
  })),
);
const ConsumersPerWeek = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.ConsumersPerWeek,
  })),
);
const ConsumersByStore = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.ConsumersByStore,
  })),
);
const ConsumersByRetailer = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.ConsumersByRetailer,
  })),
);
const ConsumersByState = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.ConsumersByState,
  })),
);
const SamplesByProduct = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.SamplesByProduct,
  })),
);
const ConsumersAddUpNote = lazy(() =>
  import("@/components/charts/ConsumerCharts").then((m) => ({
    default: m.ConsumersAddUpNote,
  })),
);
const FeedbackThemes = lazy(() => import("@/components/charts/FeedbackThemes"));
const CompetitorMentions = lazy(() =>
  import("@/components/charts/CommentInsights").then((m) => ({
    default: m.CompetitorMentions,
  })),
);
const ProductRegions = lazy(() =>
  import("@/components/charts/CommentInsights").then((m) => ({
    default: m.ProductRegions,
  })),
);

const purchaseIntentNote = (staff: boolean): string =>
  `Formula: Shoppers planning to buy ÷ shoppers asked. ${purchaseIntentBaseNote(staff)}`;

/** Section a URL hash points at. Repeat-store links share the cohort section. */
const sectionForHash = () => {
  if (typeof window === "undefined") return null;
  const id = window.location.hash.replace(/^#/, "");
  const target = id === "report-repeat" ? "report-cohorts" : id;
  return REPORT_SECTIONS.find((sec) => sec.id === target) ?? null;
};

const ChartEmpty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="spark-chart-empty h-full">{children}</div>
);

const RankedBars: React.FC<{
  label: string;
  rows: ReadonlyArray<{ label: string; value: number }>;
}> = ({ label, rows }) => (
  <Suspense
    fallback={
      <div
        className="h-full w-full min-h-[160px] spark-skeleton-bar rounded-[12px]"
        aria-hidden="true"
      />
    }
  >
    <LazyRankedBars label={label} rows={rows} />
  </Suspense>
);

const ReportsRangeContext = createContext<ReportsRange>(
  buildReportsRange("90", "", ""),
);
const useReportsRange = () => useContext(ReportsRangeContext);

const useReportsRequestsRollup = () => {
  const { tenantId } = useAuthStore();
  const range = useReportsRange();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  return useLazyLoadQuery<TenantRequestsRollupQueryType>(
    TenantRequestsRollupQuery,
    {
      tenantId: tenantId || null,
      startDate: ymdLocal(range.start),
      endDate: ymdLocal(range.end),
      dateField: "created_at",
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  ).tenantRequestsRollup;
};

const EventsPerWeekChart: React.FC<{
  labels: string[];
  values: number[];
  hoveredIndex: number | null;
  selectedIndex?: number | null;
  onHoverIndex: (idx: number | null) => void;
  onSelectWeek?: (idx: number, label: string, value: number) => void;
  attachBarRef: (instance: ChartJS<"bar", number[], string> | null | undefined) => void;
}> = ({
  labels,
  values,
  hoveredIndex,
  selectedIndex = null,
  onHoverIndex,
  onSelectWeek,
  attachBarRef,
}) => {
  if (values.every((v) => v === 0)) {
    return <ChartEmpty>No requests created in this window.</ChartEmpty>;
  }
  return (
    <Suspense
      fallback={
        <div
          className="h-full w-full min-h-[200px] spark-skeleton-bar rounded-[12px]"
          aria-hidden="true"
        />
      }
    >
      <LazyEventsPerWeekBar
        labels={labels}
        values={values}
        hoveredIndex={hoveredIndex}
        selectedIndex={selectedIndex}
        onHoverIndex={onHoverIndex}
        onSelectWeek={onSelectWeek}
        attachBarRef={attachBarRef}
      />
    </Suspense>
  );
};

const RequestsPerWeekCard: React.FC = () => {
  const rollup = useReportsRequestsRollup();
  const range = useReportsRange();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const lastHoveredIndexRef = useRef<number | null>(null);
  const canvasCleanupRef = useRef<(() => void) | null>(null);

  const setHoveredIndexSafe = useCallback((next: number | null) => {
    if (lastHoveredIndexRef.current === next) return;
    lastHoveredIndexRef.current = next;
    setHoveredIndex(next);
  }, []);

  const resetHover = useCallback(() => {
    setHoveredIndexSafe(null);
  }, [setHoveredIndexSafe]);

  const handleSelectWeek = useCallback((idx: number) => {
    setSelectedIndex((prev) => (prev === idx ? null : idx));
  }, []);

  const attachBarRef = useCallback(
    (instance: ChartJS<"bar", number[], string> | null | undefined) => {
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
      const canvas = instance?.canvas;
      if (!canvas) return;
      const onLeave = () => resetHover();
      canvas.addEventListener("mouseleave", onLeave);
      canvasCleanupRef.current = () => {
        canvas.removeEventListener("mouseleave", onLeave);
      };
    },
    [resetHover],
  );

  useEffect(() => () => canvasCleanupRef.current?.(), []);

  const { keys, labels, values } = useMemo(() => {
    const buckets = weekBuckets(range);
    const idxByKey = new Map(buckets.map((b, i) => [b.key, i]));

    for (const dayRow of rollup.byDay) {
      const d = parseYmd(dayRow.date);
      if (!d || dayRow.count <= 0) continue;
      const key = isoWeekKey(d);
      const idx = idxByKey.get(key);
      if (idx !== undefined) buckets[idx].count += dayRow.count;
    }
    return {
      keys: buckets.map((b) => b.key),
      labels: buckets.map((b) => b.label),
      values: buckets.map((b) => b.count),
    };
  }, [rollup.byDay, range]);

  useEffect(() => {
    resetHover();
    setSelectedIndex(null);
  }, [keys.length, values, resetHover]);

  const hasRequests = values.some((v) => v > 0);
  const activeScrubIndex = hoveredIndex ?? selectedIndex;
  const readout = useMemo(
    () =>
      computeWeeklyScrubReadout({
        labels,
        values,
        hoveredIndex: activeScrubIndex,
        restingContextLabel:
          values.length === 1 ? labels[0] || "1 week" : `${values.length}-week total`,
      }),
    [labels, values, activeScrubIndex],
  );

  const selectedWeekInfo = useMemo(() => {
    if (selectedIndex === null || selectedIndex < 0 || selectedIndex >= keys.length) {
      return null;
    }
    const startKey = keys[selectedIndex];
    const displayLabel = labels[selectedIndex] ?? startKey;
    const startDateObj = parseYmd(startKey);
    let endKey = startKey;
    if (startDateObj) {
      const endDateObj = new Date(startDateObj);
      endDateObj.setDate(startDateObj.getDate() + 6);
      endKey = ymdLocal(endDateObj);
    }
    const params = buildTrackerUrlParams(new URLSearchParams(), {
      dateRange: "custom",
      customRange: { startDate: startKey, endDate: endKey },
    });
    return {
      label: displayLabel,
      count: values[selectedIndex] ?? 0,
      href: `/requests/list?${params.toString()}`,
    };
  }, [selectedIndex, keys, labels, values]);

  return (
    <ChartCard
      title="Requests per week"
      subtitle="Inbound activation volume. Click a week bar to inspect."
      headline={
        hasRequests ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ChartHeadlineMetric readout={readout} />
            {selectedWeekInfo ? (
              <div
                data-testid="requests-week-inspection-bar"
                className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs tab-num bg-spark-surface-2 border border-spark-border"
              >
                <span className="text-spark-secondary">
                  Week of{" "}
                  <strong className="text-spark-text">{selectedWeekInfo.label}</strong>{" "}
                  · {selectedWeekInfo.count.toLocaleString("en-US")}{" "}
                  {selectedWeekInfo.count === 1 ? "request" : "requests"}
                </span>
                <Link
                  to={selectedWeekInfo.href}
                  className="font-semibold no-underline hover:underline text-spark-text whitespace-nowrap"
                >
                  View in tracker →
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(null)}
                  aria-label="Clear selected week"
                  className="inline-flex items-center justify-center p-0.5 rounded bg-transparent border-0 cursor-pointer text-spark-meta hover:text-spark-text"
                >
                  <X size={12} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        ) : undefined
      }
      onPlotMouseLeave={resetHover}
    >
      <EventsPerWeekChart
        labels={labels}
        values={values}
        hoveredIndex={hoveredIndex}
        selectedIndex={selectedIndex}
        onHoverIndex={setHoveredIndexSafe}
        onSelectWeek={handleSelectWeek}
        attachBarRef={attachBarRef}
      />
    </ChartCard>
  );
};

const ActivationMixChart: React.FC = () => {
  const rollup = useReportsRequestsRollup();
  const mix = useMemo(() => {
    const rows = rollup.byRequestType
      .filter((r) => r.count > 0)
      .map((r) => ({
        label: r.name === "Unspecified" ? "Other" : r.name,
        value: r.count,
      }));
    return rankRows(mergeSameLabel(foldToOther(rows, 7)));
  }, [rollup.byRequestType]);

  if (mix.length === 0) {
    return <ChartEmpty>No requests in this date range.</ChartEmpty>;
  }
  const total = mix.reduce((sum, r) => sum + r.value, 0);
  if (mix.length === 1) {
    return (
      <div className="flex h-full flex-col justify-center gap-1">
        <p className="tab-num text-3xl font-semibold text-spark-text tracking-[-0.035em]">
          {total.toLocaleString()}
        </p>
        <p className="text-sm text-spark-secondary">
          {total === 1 ? "request" : "requests"}, all {mix[0].label}
        </p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="relative min-h-0 flex-1">
        <RankedBars label="Requests" rows={mix} />
      </div>
      <p className="text-xs text-spark-meta">
        {mix[0].label} is {sharePercent(mix[0].value, total)}% of{" "}
        {total.toLocaleString()} requests.
      </p>
    </div>
  );
};

const AllFieldPhotosQueryBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  extra: ReadonlyArray<{ url: string; caption: string }>;
}> = ({ tenantId, startDate, endDate, extra }) => {
  const scope = useActiveTerritoryScope();
  const singleState =
    scope.active && scope.states.length === 1 ? scope.states[0] : null;
  const data = useLazyLoadQuery<TenantPhotoGalleryQueryType>(
    TenantPhotoGalleryQuery,
    {
      tenantId,
      startDate,
      endDate,
      state: singleState,
      picksOnly: false,
      first: 36,
      offset: 0,
    },
    { fetchPolicy: "store-or-network" },
  );
  const photos = useMemo(
    () =>
      (data?.tenantPhotoGallery?.photos ?? [])
        .filter((p) =>
          !scope.active
            ? true
            : matchesTerritoryScope(scope, {
                stateCode: p.state,
                retailer: p.store,
              }),
        )
        .slice(0, 24)
        .map((p) => ({
          url: thumbUrl(p.url, 800) || p.url,
          caption: bestPhotoCaption({
            caption: p.caption,
            store: p.store,
            state: p.state,
            eventDate: p.eventDate,
          }),
        })),
    [data, scope],
  );
  const dedupedExtra = extra.filter((frame) => !photos.some((photo) => photo.url === frame.url));
  const allPhotos = [...photos, ...dedupedExtra];
  if (allPhotos.length === 0) return null;
  return <CampaignPhotoHighlights photos={allPhotos} />;
};

const AllFieldPhotosLoader: React.FC<{
  tenantId: string | null;
  startDate: string;
  endDate: string;
  extra: ReadonlyArray<{ url: string; caption: string }>;
}> = ({ tenantId, startDate, endDate, extra }) => {
  if (!tenantId) {
    if (extra.length === 0) return null;
    return <CampaignPhotoHighlights photos={[...extra]} />;
  }
  return (
    <AllFieldPhotosQueryBody
      tenantId={tenantId}
      startDate={startDate}
      endDate={endDate}
      extra={extra}
    />
  );
};

const FieldPhotos: React.FC<{
  view?: FieldPhotoView;
  onViewChange?: (next: FieldPhotoView) => void;
  states?: string[];
  chains?: string[];
}> = ({ view: controlledView, onViewChange, states, chains }) => {
  const { tenantId } = useAuthStore();
  const range = useReportsRange();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(states ? { states } : base.states ? { states: base.states } : {}),
      ...(chains ? { chains } : base.chains ? { chains: base.chains } : {}),
    };
  }, [scope, states, chains]);
  const [localView, setLocalView] = useState<FieldPhotoView>("best");
  const view = controlledView ?? localView;
  const setView = (next: FieldPhotoView) => {
    setLocalView(next);
    onViewChange?.(next);
  };
  const startStr = ymdLocal(range.start);
  const endStr = ymdLocal(range.end);
  const best = useLazyLoadQuery<ReportsBestPhotosQueryType>(
    ReportsBestPhotosQuery,
    {
      tenantId: String(tenantId ?? ""),
      startDate: startStr,
      endDate: endStr,
      first: 80,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );
  const picked = useMemo(() => {
    const frames = (best?.tenantPhotoGallery?.photos ?? []).map((p) => ({
      url: thumbUrl(p.url, 800) || p.url,
      store: p.store,
      state: p.state,
      eventDate: p.eventDate,
      caption: p.caption,
    }));
    const split = onePhotoPerStop(frames);
    const toView = (p: (typeof frames)[number]) => ({
      url: p.url,
      caption: bestPhotoCaption(p),
    });
    return { best: split.best.map(toView), rest: split.rest.map(toView) };
  }, [best]);
  const hasBest = picked.best.length > 0;
  const showAll = !hasBest || view === "all";
  return (
    <div className="spark-card p-5 sm:p-6 spark-print-keep" id="report-photos">
      {hasBest ? (
        <LeafTabs
          size="sm"
          ariaLabel="Which photos to show"
          className="mb-3 print:hidden"
          value={view}
          onChange={setView}
          options={[
            { key: "best", label: "Best photos" },
            { key: "all", label: "All photos" },
          ]}
        />
      ) : null}
      <Suspense
        fallback={
          <div
            className="min-h-[220px] rounded-lg spark-skeleton-bar"
            aria-hidden="true"
          />
        }
      >
        {showAll ? (
          <AllFieldPhotosLoader
            tenantId={tenantId}
            startDate={startStr}
            endDate={endStr}
            extra={picked.rest}
          />
        ) : (
          <CampaignPhotoHighlights photos={picked.best} />
        )}
      </Suspense>
    </div>
  );
};

const ReportChartsGridSkeleton: React.FC = () => (
  <div
    className="grid lg:grid-cols-3 gap-5"
    aria-busy="true"
    aria-label="Loading request charts"
  >
    <div className="lg:col-span-2 spark-card p-5 sm:p-6 space-y-3">
      <div className="skeleton-block h-4 w-36" />
      <div className="skeleton-block h-3 w-48" />
      <div className="skeleton-block h-[220px] sm:h-[240px] w-full rounded-[12px]" />
    </div>
    <div className="spark-card p-5 sm:p-6 space-y-3">
      <div className="skeleton-block h-4 w-32" />
      <div className="skeleton-block h-3 w-44" />
      <div className="skeleton-block h-[220px] sm:h-[240px] w-full rounded-[12px]" />
    </div>
  </div>
);

const ReportPhotoGridSkeleton: React.FC = () => (
  <div
    className="spark-card p-5 sm:p-6 space-y-4"
    aria-busy="true"
    aria-label="Loading field photos"
  >
    <div className="skeleton-block h-7 w-44 rounded-full" />
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="skeleton-block aspect-[4/3] w-full rounded-[10px]"
        />
      ))}
    </div>
  </div>
);

const ProgramReportLayoutSkeleton: React.FC = () => (
  <div
    data-testid="program-report-skeleton"
    className="space-y-6 w-full"
    aria-busy="true"
    aria-label="Loading program report"
  >
    <div className="flex items-center justify-between gap-2.5 flex-wrap py-2">
      <div className="skeleton-block h-8 w-72 rounded-full" />
      <div className="flex items-center gap-2">
        <div className="skeleton-block h-8 w-32 rounded-[8px]" />
        <div className="skeleton-block h-8 w-28 rounded-[8px]" />
      </div>
    </div>
    <section className="spark-card p-5 sm:p-6 space-y-5">
      <div className="space-y-1.5">
        <div className="skeleton-block h-5 w-52 rounded" />
        <div className="skeleton-block h-3 w-40 rounded" />
      </div>
      <div className="rounded-[10px] p-4 sm:p-5 bg-spark-surface-2 border border-spark-hairline">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-2">
            <div className="skeleton-block h-3 w-28 rounded" />
            <div className="skeleton-block h-9 w-36 rounded" />
            <div className="skeleton-block h-3 w-40 rounded" />
          </div>
          <div className="space-y-2">
            <div className="skeleton-block h-3 w-24 rounded" />
            <div className="skeleton-block h-9 w-32 rounded" />
            <div className="skeleton-block h-3 w-36 rounded" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-spark-hairline">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-2">
            <div className="skeleton-block h-3 w-24 rounded" />
            <div className="skeleton-block h-7 w-20 rounded" />
            <div className="skeleton-block h-3 w-28 rounded" />
          </div>
        ))}
      </div>
      <div className="pt-5 border-t border-spark-hairline space-y-3">
        <div className="skeleton-block h-7 w-80 max-w-full rounded-full" />
        <div className="skeleton-block h-[248px] w-full rounded-[12px]" />
      </div>
    </section>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {[0, 1].map((idx) => (
        <div key={idx} className="spark-card p-5 sm:p-6 space-y-3.5">
          <div className="skeleton-block h-7 w-48 rounded-full" />
          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="skeleton-block h-8 w-full rounded-[8px]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

const ProgramReportOverviewHydrator: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  priorStartDate: string;
  priorEndDate: string;
  hasPrior: boolean;
  filters: ProgramReportHeaderQueryType["variables"]["filters"];
  priorFilters: ProgramReportHeaderQueryType["variables"]["priorFilters"];
  comparePrior: boolean;
  states?: readonly string[];
  chains?: readonly string[];
  children: React.ReactNode;
}> = ({
  tenantId,
  startDate,
  endDate,
  priorStartDate,
  priorEndDate,
  hasPrior,
  filters,
  priorFilters,
  comparePrior,
  states,
  chains,
  children,
}) => {
  const variables = useMemo(
    () =>
      ({
        tenantId,
        rollupTenantId: tenantId || null,
        filters,
        priorFilters,
        comparePrior,
        startDate,
        endDate,
        priorStartDate,
        priorEndDate,
        hasPrior,
        rollupStartDate: startDate,
        rollupEndDate: endDate,
        photoFirst: 80,
        ...(states && states.length > 0 ? { states } : {}),
        ...(chains && chains.length > 0 ? { chains } : {}),
      }) as ProgramReportOverviewQueryType["variables"],
    [
      tenantId,
      filters,
      priorFilters,
      comparePrior,
      startDate,
      endDate,
      priorStartDate,
      priorEndDate,
      hasPrior,
      states,
      chains,
    ],
  );

  useLazyLoadQuery<ProgramReportOverviewQueryType>(
    ProgramReportOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );

  return <>{children}</>;
};

const ChartCard: React.FC<{
  title: string;
  subtitle: string;
  headline?: React.ReactNode;
  onPlotMouseLeave?: () => void;
  tall?: boolean;
  empty?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, headline, onPlotMouseLeave, tall, empty, children }) => (
  <div className="spark-card p-5 sm:p-6 spark-print-keep">
    <h3 className="spark-title font-semibold mb-1">{title}</h3>
    <p
      className={headline ? "text-xs mb-2.5 text-spark-meta" : "text-xs mb-3 text-spark-meta"}
    >
      {subtitle}
    </p>
    {headline ? <div className="mb-3">{headline}</div> : null}
    <div
      className={
        tall
          ? "relative h-[200px] sm:h-[260px] md:h-[300px]"
          : "relative h-[180px] sm:h-[240px] md:h-[260px]"
      }
      onMouseLeave={onPlotMouseLeave}
    >
      {empty ? (
        <ChartEmpty>No data for this range yet.</ChartEmpty>
      ) : (
        <Suspense
          fallback={
            <div
              className="grid place-items-center h-full text-xs text-spark-meta"
            >
              Loading…
            </div>
          }
        >
          {children}
        </Suspense>
      )}
    </div>
  </div>
);

const RequestChartsRow: React.FC = () => {
  const rollup = useReportsRequestsRollup();
  if (rollup.totalCount <= 0) return null;
  return (
    <div className="space-y-2">
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <RequestsPerWeekCard />
        </div>
        <ChartCard title="Activation mix" subtitle="Requests by type in this range.">
          <ActivationMixChart />
        </ChartCard>
      </div>
    </div>
  );
};

/* ───────────────────────── summary ───────────────────────── */

const DeltaPill: React.FC<{ badge: DeltaBadge | null }> = ({ badge }) => {
  if (!badge) return null;
  // The comparison window is named once in the summary header.
  return (
    <div className="mt-1.5">
      <KpiDeltaBadge
        direction={badge.direction}
        label={splitDeltaLabel(badge.text).figure}
      />
    </div>
  );
};

const SummaryItem: React.FC<{
  label: string;
  figure: React.ReactNode;
  delta?: DeltaBadge | null;
  note?: React.ReactNode;
  infoTip?: string;
  explainSlot?: React.ReactNode;
  tier?: "headline" | "supporting";
  className?: string;
  style?: React.CSSProperties;
}> = ({
  label,
  figure,
  delta,
  note,
  infoTip,
  explainSlot,
  tier = "supporting",
  className = "",
  style,
}) => (
  <div
    className={`min-w-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 ${className}`.trim()}
    style={style}
  >
    <dt className="col-start-1 row-start-1 text-xs font-medium leading-none text-spark-secondary truncate min-h-[20px] flex items-center">
      {label}
    </dt>
    <dd
      className={
        tier === "headline"
          ? "col-span-2 row-start-2 display tab-num m-0 mt-1.5 text-2xl sm:text-3xl font-semibold truncate leading-none text-spark-text tracking-[-0.03em]"
          : "col-span-2 row-start-2 display tab-num m-0 mt-1.5 text-xl sm:text-2xl font-semibold truncate leading-none text-spark-text tracking-[-0.03em]"
      }
    >
      {figure}
    </dd>
    {explainSlot ? (
      <span
        className={`inline-flex items-center shrink-0 whitespace-nowrap min-h-[20px] print:hidden ${
          tier === "headline"
            ? "col-start-2 row-start-1"
            : "max-sm:col-span-2 max-sm:mt-1 sm:col-start-2 sm:row-start-1"
        }`}
      >
        {explainSlot}
      </span>
    ) : infoTip ? (
      <span className="col-start-2 row-start-1 inline-flex items-center shrink-0 min-h-[20px] print:hidden">
        <SparkInfoTip
          note={infoTip}
          label={`How ${label.toLowerCase()} is calculated`}
        />
      </span>
    ) : null}
    {delta ? (
      <div className="col-span-2">
        <DeltaPill badge={delta} />
      </div>
    ) : null}
    {note ? (
      <dd className="col-span-2 m-0 mt-1.5 text-xs tab-num leading-snug text-spark-meta">
        {note}
      </dd>
    ) : null}
  </div>
);

const ReportsSubnavScroller: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const sync = useCallback(() => {
    const nav = hostRef.current?.querySelector("nav");
    if (!nav) {
      setCanScrollRight(false);
      return;
    }
    setCanScrollRight(nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const nav = hostRef.current?.querySelector("nav");
    if (!nav) return;
    sync();
    nav.addEventListener("scroll", sync, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(sync);
      ro.observe(nav);
    }
    window.addEventListener("resize", sync);
    return () => {
      nav.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      ro?.disconnect();
    };
  }, [sync]);

  const scrollRight = () => {
    const nav = hostRef.current?.querySelector("nav");
    if (!nav) return;
    nav.scrollBy({ left: Math.max(180, Math.round(nav.clientWidth * 0.5)), behavior: "smooth" });
  };

  return (
    <div
      ref={hostRef}
      data-present-hide="true"
      className="relative print:hidden [&_.spark-hub-tab]:shrink-0 [&_.spark-hub-tab]:whitespace-nowrap [&_.spark-hub-tabs]:pr-10"
    >
      <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
      {canScrollRight ? (
        <button
          type="button"
          data-testid="reports-subnav-scroll-cue"
          onClick={scrollRight}
          aria-label="More analytics views to the right"
          className="absolute right-0 top-0 bottom-0 flex items-center pl-6 pr-1.5 cursor-pointer border-0"
          style={{
            background: "linear-gradient(to right, transparent, var(--spark-bg, var(--spark-surface)) 55%)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};

export interface ReportsKeyTakeawaysProps {
  rangeLabel: string;
  consumersSampled: number | null;
  approvedRecaps?: number | null;
  unitsSold?: number | null;
  conversionPct?: number | null;
  eventsRun?: number | null;
  intentRate?: string | null;
  awarenessRate?: string | null;
  consumersDelta?: DeltaBadge | null;
  soldDelta?: DeltaBadge | null;
  conversionDelta?: DeltaBadge | null;
  eventsDelta?: DeltaBadge | null;
}

export const ReportsKeyTakeaways: React.FC<ReportsKeyTakeawaysProps> = ({
  rangeLabel,
  consumersSampled,
  approvedRecaps,
  unitsSold,
  conversionPct,
  eventsRun,
  intentRate,
  awarenessRate,
  consumersDelta,
  soldDelta,
  conversionDelta,
  eventsDelta,
}) => {
  const bullets = buildReportsKeyTakeawaysBullets({
    consumersSampled,
    approvedRecaps,
    unitsSold,
    conversionPct,
    eventsRun,
    intentRate,
    awarenessRate,
    consumersDelta,
    soldDelta,
    conversionDelta,
    eventsDelta,
  });

  if (bullets.length === 0) return null;

  return (
    <section
      data-testid="reports-key-takeaways"
      aria-label="Key takeaways"
      className="spark-card p-5 sm:p-6 spark-print-keep"
    >
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2
          className="display text-base font-semibold m-0 text-spark-text tracking-[-0.02em]"
        >
          Key takeaways
        </h2>
        <span
          className="text-xs tab-num text-spark-meta"
        >
          {rangeLabel}
        </span>
      </div>
      <ul className="m-0 mt-2.5 pl-4 list-disc space-y-1.5">
        {bullets.map((line) => (
          <li
            key={line}
            className="text-sm leading-relaxed tab-num text-spark-text"
          >
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
};

const PriorConsumersDelta: React.FC<{
  tenantId: string;
  currentTotal: number;
  priorStartDate: string;
  priorEndDate: string;
  priorShortLabel: string;
  onDelta?: (badge: DeltaBadge | null) => void;
}> = ({
  tenantId,
  currentTotal,
  priorStartDate,
  priorEndDate,
  priorShortLabel,
  onDelta,
}) => {
  const prior = useConsumerBreakdown(tenantId, priorStartDate, priorEndDate);
  const badge = useMemo(
    () => formatPercentDelta(currentTotal, prior?.total, priorShortLabel),
    [currentTotal, prior?.total, priorShortLabel],
  );
  useEffect(() => {
    onDelta?.(badge);
  }, [badge, onDelta]);
  return <DeltaPill badge={badge} />;
};

const ConsumersSummary: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  everyRecap: number | null | undefined;
  channelSplitTotalRecaps?: number | null;
  comparePrior: boolean;
  explainYear: number | null;
  onLoaded?: (payload: { total: number; recaps: number }) => void;
  onPriorDelta?: (badge: DeltaBadge | null) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  everyRecap,
  channelSplitTotalRecaps,
  comparePrior,
  explainYear,
  onLoaded,
  onPriorDelta,
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const { isAdmin } = useSparkRole();
  useEffect(() => {
    if (!breakdown) return;
    onLoaded?.({ total: breakdown.total, recaps: breakdown.recaps });
  }, [breakdown, onLoaded]);
  if (!breakdown) return <ConsumersUnavailable />;
  const waiting =
    isAdmin && typeof everyRecap === "number" && everyRecap > breakdown.total
      ? everyRecap
      : null;
  const zeroSampledApproved =
    typeof channelSplitTotalRecaps === "number" &&
    channelSplitTotalRecaps > breakdown.recaps
      ? channelSplitTotalRecaps - breakdown.recaps
      : 0;
  const priorWin = comparePrior ? computePriorDateWindow(startDate, endDate) : null;
  return (
    <div className="min-w-0">
      <SummaryItem
        tier="headline"
        label="Consumers sampled"
        figure={breakdown.total.toLocaleString()}
        infoTip="Unique shoppers sampled across approved recaps in this window — not reach or total samples handed out."
        explainSlot={
          <KpiExplainTrigger
            tenantId={tenantId}
            metric="consumers_reached"
            year={explainYear}
            label="Consumers sampled"
            className="!w-auto inline-flex whitespace-nowrap shrink-0"
          >
            <span className="text-xs underline underline-offset-2 whitespace-nowrap text-spark-meta">
              How counted
            </span>
          </KpiExplainTrigger>
        }
      />
      {priorWin ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <PriorConsumersDelta
              tenantId={tenantId}
              currentTotal={breakdown.total}
              priorStartDate={priorWin.startDate}
              priorEndDate={priorWin.endDate}
              priorShortLabel={priorWin.shortLabel}
              onDelta={onPriorDelta}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <dd className="m-0 mt-1.5 text-xs text-spark-meta">
        on {breakdown.recaps.toLocaleString()} approved{" "}
        {breakdown.recaps === 1 ? "recap" : "recaps"}
        {zeroSampledApproved > 0
          ? ` (+${zeroSampledApproved.toLocaleString()} with 0 sampled)`
          : ""}
        {waiting !== null ? (
          <span className="block">
            {waiting.toLocaleString()} counting every recap filed, approved or not
          </span>
        ) : null}
      </dd>
    </div>
  );
};

const ConsumersUnavailable: React.FC = () => (
  <SummaryItem
    tier="headline"
    label="Consumers sampled"
    figure="—"
    note="This figure could not load."
    infoTip="Unique shoppers sampled across approved recaps in this window — not reach or total samples handed out."
  />
);

const PeriodUnitsSoldHeadline: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  comparePrior: boolean;
  explainYear: number | null;
  onLoaded?: (payload: {
    sold: number;
    soldDelta: DeltaBadge | null;
    conversionPct: number | null;
    conversionFigure: string;
    conversionDelta: DeltaBadge | null;
  }) => void;
}> = ({ tenantId, startDate, endDate, comparePrior, explainYear, onLoaded }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantConversionKpisQueryType>(
    TenantConversionKpisQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const kpis = data.tenantConversionKpis;
  const sold = kpis?.sold ?? 0;
  const sampled = kpis?.engagements ?? 0;
  const pct = kpis?.pct ?? null;
  const priorLabel = kpis?.previousLabel?.trim() || "prior window";
  const soldDelta = useMemo(
    () =>
      comparePrior ? formatPercentDelta(sold, kpis?.previousSold, priorLabel) : null,
    [comparePrior, sold, kpis?.previousSold, priorLabel],
  );
  const convDelta = useMemo(
    () =>
      comparePrior ? formatPointDelta(pct, kpis?.previousPct, priorLabel) : null,
    [comparePrior, pct, kpis?.previousPct, priorLabel],
  );
  const convFigure = useMemo(
    () => conversionFigure(sold, sampled, pct),
    [sold, sampled, pct],
  );
  useEffect(() => {
    onLoaded?.({
      sold,
      soldDelta,
      conversionPct: pct,
      conversionFigure: convFigure,
      conversionDelta: convDelta,
    });
  }, [sold, soldDelta, pct, convFigure, convDelta, onLoaded]);
  return (
    <SummaryItem
      tier="headline"
      label="Units sold"
      figure={sold > 0 ? sold.toLocaleString() : "—"}
      delta={soldDelta}
      note={sold > 0 ? "retail and on-premise recaps" : "No units sold recorded in approved recaps"}
      infoTip="Retail and on-premise units sold across approved recaps in this window (excludes Event Activations)."
      explainSlot={
        <KpiExplainTrigger
          tenantId={tenantId}
          metric="products_sold"
          year={explainYear}
          label="Units sold"
          className="!w-auto inline-flex whitespace-nowrap shrink-0"
        >
          <span className="text-xs underline underline-offset-2 whitespace-nowrap text-spark-meta">
            How counted
          </span>
        </KpiExplainTrigger>
      }
    />
  );
};

const PeriodConversionSupport: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  comparePrior: boolean;
  totalSampled?: number | null;
}> = ({ tenantId, startDate, endDate, comparePrior, totalSampled }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantConversionKpisQueryType>(
    TenantConversionKpisQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const kpis = data.tenantConversionKpis;
  const sold = kpis?.sold ?? 0;
  const sampled = kpis?.engagements ?? 0;
  const pct = kpis?.pct;
  const figure = conversionFigure(sold, sampled, pct);
  const priorLabel = kpis?.previousLabel?.trim() || "prior window";
  const convDelta = comparePrior
    ? formatPointDelta(pct, kpis?.previousPct, priorLabel)
    : null;
  const baseDiffers =
    typeof totalSampled === "number" && totalSampled > 0 && totalSampled !== sampled;
  const counts: React.ReactNode =
    sold > 0 && sampled > 0 && baseDiffers ? (
      <span>
        {sold.toLocaleString()} sold / {sampled.toLocaleString()} samples
        <span className="block opacity-85">
          {sampled > (totalSampled ?? 0)
            ? "Counts samples, and one person can take several"
            : "Retail & on-premise demos only"}
        </span>
      </span>
    ) : sold > 0 || sampled > 0 ? (
      `${sold.toLocaleString()} sold / ${sampled.toLocaleString()} samples`
    ) : (
      "No units sold recorded in approved recaps"
    );
  return (
    <SummaryItem
      tier="supporting"
      label="Conversion"
      figure={figure}
      delta={convDelta}
      note={counts}
      infoTip="Units sold ÷ samples handed out, from approved retail and on-premise recaps. Recaps with no sample count use people sampled. Event activations are left out."
    />
  );
};

const ShareReadinessGuardrail: React.FC<{
  open: boolean;
  tenantId: string | null;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
  isClient: boolean;
  fallbackDemosCount: number | null;
  preloadedBreakdown?: { recaps: number } | null;
  canWidenTo90d: boolean;
  onWidenTo90d: () => void;
  onNavigateAway: () => void;
}> = ({
  open,
  tenantId,
  startDate,
  endDate,
  states,
  chains,
  isClient,
  fallbackDemosCount,
  preloadedBreakdown,
  canWidenTo90d,
  onWidenTo90d,
  onNavigateAway,
}) => {
  const preloadedRecaps =
    preloadedBreakdown && typeof preloadedBreakdown.recaps === "number"
      ? preloadedBreakdown.recaps
      : null;
  const [state, setState] = useState<{
    loading: boolean;
    demoCount: number | null;
    photoCount: number | null;
    unapprovedRecaps: number;
    missingRecaps: number;
  }>({
    loading: false,
    demoCount: preloadedRecaps ?? fallbackDemosCount,
    photoCount: null,
    unapprovedRecaps: 0,
    missingRecaps: 0,
  });

  const statesKey = (states ?? []).join(",");
  const chainsKey = (chains ?? []).join(",");

  useEffect(() => {
    if (!open || !tenantId) return;
    let cancelled = false;
    setState((prev) => ({
      ...prev,
      loading: true,
      demoCount: preloadedRecaps ?? fallbackDemosCount,
    }));
    const skipBreakdown = preloadedRecaps !== null;
    const query = isClient
      ? skipBreakdown
        ? SHARE_READINESS_CLIENT_NO_BREAKDOWN_QUERY
        : SHARE_READINESS_CLIENT_QUERY
      : skipBreakdown
        ? SHARE_READINESS_STAFF_NO_BREAKDOWN_QUERY
        : SHARE_READINESS_STAFF_QUERY;
    executeAuthenticatedGraphQL<ShareReadinessResult>(
      query,
      {
        tenantId,
        startDate,
        endDate,
        states: states && states.length > 0 ? states : null,
        chains: chains && chains.length > 0 ? chains : null,
      },
      { operationKind: "query" },
    )
      .then((res) => {
        if (cancelled) return;
        const galleryTotal = res.data?.tenantPhotoGallery?.total;
        const bdRecaps = res.data?.tenantConsumerBreakdown?.recaps;
        const health = !isClient ? res.data?.tenantProgramHealth : null;
        const unapproved =
          !isClient && health
            ? Math.max(0, (health.filed ?? 0) - (health.approved ?? 0))
            : 0;
        const missing =
          !isClient && health ? Math.max(0, health.missing ?? 0) : 0;
        setState({
          loading: false,
          demoCount:
            preloadedRecaps !== null
              ? preloadedRecaps
              : typeof bdRecaps === "number"
                ? bdRecaps
                : fallbackDemosCount,
          photoCount: typeof galleryTotal === "number" ? galleryTotal : null,
          unapprovedRecaps: unapproved,
          missingRecaps: missing,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          demoCount: preloadedRecaps ?? fallbackDemosCount,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    tenantId,
    startDate,
    endDate,
    statesKey,
    chainsKey,
    isClient,
    fallbackDemosCount,
    preloadedRecaps,
    states,
    chains,
  ]);

  if (!tenantId) return null;

  const effectiveDemos = state.demoCount ?? fallbackDemosCount;
  const lowSample = effectiveDemos !== null && effectiveDemos < 5;
  const zeroPhotos = state.photoCount === 0;
  const staffUnapproved = !isClient ? state.unapprovedRecaps : 0;
  const staffMissing = !isClient ? state.missingRecaps : 0;
  const hasStaffQueueNotice = !isClient && (staffUnapproved > 0 || staffMissing > 0);
  const hasWarnings = lowSample || zeroPhotos || hasStaffQueueNotice;

  if (state.loading && !hasWarnings) {
    return (
      <div
        data-testid="pre-share-readiness-guardrail"
        className="rounded-xl px-3.5 py-2.5 text-xs bg-spark-surface-2 border border-spark-border text-spark-meta"
      >
        Checking readiness for this window…
      </div>
    );
  }

  if (!hasWarnings) {
    return (
      <div
        data-testid="pre-share-readiness-guardrail"
        className="rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium"
        style={{
          background: "var(--spark-ok-bg)",
          border: "1px solid var(--spark-ok-border)",
          color: "var(--spark-ok-ink)",
        }}
      >
        <CheckCircle2 size={14} strokeWidth={2} className="shrink-0" aria-hidden="true" />
        <span>Ready to share. Metrics and photos verified.</span>
      </div>
    );
  }

  const staffNoticeParts = [
    staffUnapproved > 0
      ? `${staffUnapproved} unapproved ${staffUnapproved === 1 ? "recap" : "recaps"}`
      : null,
    staffMissing > 0
      ? `${staffMissing} missing ${staffMissing === 1 ? "recap" : "recaps"}`
      : null,
  ].filter(Boolean);

  return (
    <div
      data-testid="pre-share-readiness-guardrail"
      className="rounded-xl p-3.5 space-y-2 text-xs"
      style={{
        background: "color-mix(in srgb, var(--spark-orange) 8%, var(--spark-surface))",
        border: "1px solid color-mix(in srgb, var(--spark-orange) 32%, var(--spark-border))",
        color: "var(--spark-text)",
      }}
    >
      <div
        className="flex items-center gap-1.5 font-semibold text-spark-orange"
      >
        <AlertTriangle size={13.5} strokeWidth={2} className="shrink-0" aria-hidden="true" />
        <span>Pre-share readiness check</span>
      </div>
      <ul className="m-0 pl-4 list-disc space-y-1.5">
        {lowSample && effectiveDemos !== null ? (
          <li className="leading-snug tab-num">
            <span>
              Small sample slice ({effectiveDemos}{" "}
              {effectiveDemos === 1 ? "demo" : "demos"}) — consider widening to 90d before sharing externally.
            </span>
            {canWidenTo90d ? (
              <button
                type="button"
                onClick={onWidenTo90d}
                className="ml-1.5 font-semibold underline bg-transparent border-0 p-0 cursor-pointer text-spark-text"
              >
                Widen to 90d
              </button>
            ) : null}
          </li>
        ) : null}
        {zeroPhotos ? (
          <li className="leading-snug">
            No activation photos in this filtered slice.
          </li>
        ) : null}
        {hasStaffQueueNotice ? (
          <li className="leading-snug tab-num">
            <span>
              {staffNoticeParts.join(" / ")} in this window aren&apos;t yet reflected in external client links.
            </span>{" "}
            <span className="inline-flex items-center gap-2 ml-1">
              <Link
                to="/recaps/list?status=needs_review"
                onClick={onNavigateAway}
                className="font-semibold underline text-spark-text"
              >
                Recap triage →
              </Link>
              <Link
                to="/approvals"
                onClick={onNavigateAway}
                className="font-semibold underline text-spark-text"
              >
                Approvals →
              </Link>
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
};

interface ProgramReportBodyInnerProps {
  embedded: boolean;
  initialUrlPatch: ReturnType<typeof parseReportsUrlParams>;
  rangeKey: RangeKey;
  setRangeKey: (next: RangeKey) => void;
  customFrom: string;
  setCustomFrom: (next: string) => void;
  customTo: string;
  setCustomTo: (next: string) => void;
  comparePrior: boolean;
  setComparePrior: (next: boolean) => void;
  crossChain: string;
  setCrossChain: React.Dispatch<React.SetStateAction<string>>;
  crossState: string;
  setCrossState: React.Dispatch<React.SetStateAction<string>>;
  isPending: boolean;
  startTransition: React.TransitionStartFunction;
  range: ReportsRange;
  customIncomplete: boolean;
  startYmd: string;
  endYmd: string;
  territoryScope: ReturnType<typeof useActiveTerritoryScope>;
  territoryArgs: { states?: string[]; chains?: string[] };
  priorWin: ReturnType<typeof computePriorDateWindow>;
  headerFilters: NonNullable<ProgramReportHeaderQueryType["variables"]["filters"]>;
  priorHeaderFilters: NonNullable<
    ProgramReportHeaderQueryType["variables"]["priorFilters"]
  >;
}

export function ProgramReportBody({
  embedded = false,
  initialRange,
}: {
  embedded?: boolean;
  /** Preserves the parent dashboard's selected reporting period (30d / 90d / ytd) when embedded. */
  initialRange?: SharedReportHorizon;
} = {}) {
  const { tenantId } = useAuthStore();
  const [searchParams] = useSearchParams();
  const explicitUrlRange = useMemo(
    () => parseReportsUrlParams(searchParams.toString()).range,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inspect initial URL ?range= override once on mount
    [],
  );
  const mappedInitialRange = mapHorizonToReportRangeKey(initialRange);
  const initialSharedRange = useMemo<RangeKey | null>(() => {
    if (mappedInitialRange || explicitUrlRange) return null;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (!storedPeriod) return null;
    return periodToScorecardRangeKey(storedPeriod, "90");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inspect shared session period once on mount
  }, []);
  const initialUrlPatch = useMemo(
    () => (embedded ? {} : parseReportsUrlParams(searchParams.toString())),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read initial URL params once on mount
    [],
  );
  const stickyKey = `@spark.view.reports/${tenantId || "all"}`;
  const [stickyRangeKey, setStickyRangeKey] = useStickyState<RangeKey>(
    `${stickyKey}/range`,
    initialUrlPatch.range ?? mappedInitialRange ?? initialSharedRange ?? "90",
    (raw) =>
      raw === "30" || raw === "90" || raw === "180" || raw === "ytd" || raw === "custom"
        ? raw
        : null,
  );
  const [sessionRangeKey, setSessionRangeKey] = useState<RangeKey | null>(() => {
    if (explicitUrlRange) return explicitUrlRange;
    if (embedded && mappedInitialRange) return mappedInitialRange;
    if (initialSharedRange) return initialSharedRange;
    return null;
  });
  const prevInitialRangeRef = useRef<RangeKey | null>(mappedInitialRange);
  useEffect(() => {
    if (!embedded) return;
    if (mappedInitialRange && mappedInitialRange !== prevInitialRangeRef.current) {
      prevInitialRangeRef.current = mappedInitialRange;
      if (!explicitUrlRange) {
        setSessionRangeKey(mappedInitialRange);
      }
    }
  }, [embedded, mappedInitialRange, explicitUrlRange]);
  const rangeKey: RangeKey =
    sessionRangeKey !== null ? sessionRangeKey : stickyRangeKey;
  const setRangeKey = useCallback(
    (next: RangeKey) => {
      setSessionRangeKey(next);
      setStickyRangeKey(next);
    },
    [setStickyRangeKey],
  );
  const isYmd = (raw: unknown) =>
    typeof raw === "string" && (raw === "" || /^\d{4}-\d{2}-\d{2}$/.test(raw)) ? raw : null;
  const [customFrom, setCustomFrom] = useStickyState<string>(
    `${stickyKey}/from`,
    initialUrlPatch.from ?? "",
    isYmd,
  );
  const [customTo, setCustomTo] = useStickyState<string>(
    `${stickyKey}/to`,
    initialUrlPatch.to ?? "",
    isYmd,
  );
  const [comparePrior, setComparePrior] = useStickyState<boolean>(
    `${stickyKey}/comparePrior`,
    initialUrlPatch.comparePrior ?? false,
    (raw) => (typeof raw === "boolean" ? raw : null),
  );
  const [crossChain, setCrossChain] = useState<string>(initialUrlPatch.chain ?? "");
  const [crossState, setCrossState] = useState<string>(initialUrlPatch.state ?? "");
  const [isPending, startTransition] = useTransition();
  const urlHydratedRef = useRef(false);

  useEffect(() => {
    if (embedded || urlHydratedRef.current) return;
    urlHydratedRef.current = true;
    if (initialUrlPatch.range) setRangeKey(initialUrlPatch.range);
    if (initialUrlPatch.from) setCustomFrom(initialUrlPatch.from);
    if (initialUrlPatch.to) setCustomTo(initialUrlPatch.to);
    if (initialUrlPatch.comparePrior !== undefined) {
      setComparePrior(initialUrlPatch.comparePrior);
    }
  }, [
    embedded,
    initialUrlPatch,
    setRangeKey,
    setCustomFrom,
    setCustomTo,
    setComparePrior,
  ]);

  const range = useMemo(
    () => buildReportsRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo],
  );
  const customIncomplete =
    rangeKey === "custom" && range.label.startsWith("Last ");
  const startYmd = ymdLocal(range.start);
  const endYmd = ymdLocal(range.end);
  const territoryScope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(territoryScope);
    const mergedChains = crossChain.trim()
      ? [crossChain.trim()]
      : base.chains;
    const mergedStates = crossState.trim()
      ? [crossState.trim().toUpperCase()]
      : base.states;
    return {
      ...(mergedStates && mergedStates.length > 0 ? { states: mergedStates } : {}),
      ...(mergedChains && mergedChains.length > 0 ? { chains: mergedChains } : {}),
    };
  }, [territoryScope, crossChain, crossState]);
  const priorWin = useMemo(
    () => computePriorDateWindow(startYmd, endYmd),
    [startYmd, endYmd],
  );
  // "View as Client" must count what a client sees: approved recaps only.
  const { isClient: countAsClient } = useSparkRole();
  const headerFilters = useMemo(
    () => ({
      ...(countAsClient ? { clientView: true } : {}),
      tenantId: tenantId || "",
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate: startYmd,
      endDate: endYmd,
      ...territoryArgs,
    }),
    [countAsClient, tenantId, startYmd, endYmd, territoryArgs],
  );
  const priorHeaderFilters = useMemo(
    () => ({
      ...(countAsClient ? { clientView: true } : {}),
      tenantId: tenantId || "",
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate: priorWin?.startDate ?? startYmd,
      endDate: priorWin?.endDate ?? endYmd,
      ...territoryArgs,
    }),
    [countAsClient, tenantId, priorWin?.startDate, priorWin?.endDate, startYmd, endYmd, territoryArgs],
  );

  const reportContent = (
    <ProgramReportBodyInner
      embedded={embedded}
      initialUrlPatch={initialUrlPatch}
      rangeKey={rangeKey}
      setRangeKey={setRangeKey}
      customFrom={customFrom}
      setCustomFrom={setCustomFrom}
      customTo={customTo}
      setCustomTo={setCustomTo}
      comparePrior={comparePrior}
      setComparePrior={setComparePrior}
      crossChain={crossChain}
      setCrossChain={setCrossChain}
      crossState={crossState}
      setCrossState={setCrossState}
      isPending={isPending}
      startTransition={startTransition}
      range={range}
      customIncomplete={customIncomplete}
      startYmd={startYmd}
      endYmd={endYmd}
      territoryScope={territoryScope}
      territoryArgs={territoryArgs}
      priorWin={priorWin}
      headerFilters={headerFilters}
      priorHeaderFilters={priorHeaderFilters}
    />
  );

  if (!tenantId) return reportContent;

  return (
    <ErrorBoundary key={tenantId} fallback={reportContent}>
      <Suspense fallback={<ProgramReportLayoutSkeleton />}>
        <ProgramReportOverviewHydrator
          tenantId={tenantId}
          startDate={startYmd}
          endDate={endYmd}
          priorStartDate={priorWin?.startDate ?? startYmd}
          priorEndDate={priorWin?.endDate ?? endYmd}
          hasPrior={Boolean(comparePrior && priorWin)}
          filters={headerFilters}
          priorFilters={priorHeaderFilters}
          comparePrior={Boolean(comparePrior && tenantId && priorWin)}
          states={territoryArgs.states}
          chains={territoryArgs.chains}
        >
          {reportContent}
        </ProgramReportOverviewHydrator>
      </Suspense>
    </ErrorBoundary>
  );
}

function ProgramReportBodyInner({
  embedded,
  initialUrlPatch,
  rangeKey,
  setRangeKey,
  customFrom,
  setCustomFrom,
  customTo,
  setCustomTo,
  comparePrior,
  setComparePrior,
  crossChain,
  setCrossChain,
  crossState,
  setCrossState,
  isPending,
  startTransition,
  range,
  customIncomplete,
  startYmd,
  endYmd,
  territoryScope,
  territoryArgs,
  priorWin,
  headerFilters,
  priorHeaderFilters,
}: ProgramReportBodyInnerProps) {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isAdmin: isStaffView, isClient } = useSparkRole();
  const environment = useRelayEnvironment();
  const [searchParams, setSearchParams] = useSearchParams();
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [photosView, setPhotosView] = useState<ReportPhotosMode>(
    initialUrlPatch.photos ?? "best",
  );
  const [lens, setLens] = useState<ReportLens>(
    () => sectionForHash()?.band ?? initialUrlPatch.lens ?? "overview",
  );
  const [forceMountBands, setForceMountBands] = useState(false);
  const bandResetKey = `${startYmd}|${endYmd}|${crossChain}|${crossState}`;
  // Paper carries every lens, not only the one on screen.
  const [printing, setPrinting] = useState(false);
  const reportRootRef = useRef<HTMLDivElement | null>(null);
  const [briefRequest, setBriefRequest] = useState<ProgramBriefRequest | null>(null);
  const showBand = (band: ReportSectionBand) =>
    printing || isBandVisibleInLens(band, lens);
  const [activeSectionId, setActiveSectionId] = useState<string>(REPORT_SECTIONS[0].id);
  const [chartMetric, setChartMetric] = useState<ReportChartMetric>("sampled");
  const [velocityKpiTab, setVelocityKpiTab] = useState<VelocityKpiTab>("sampled");
  const [overlayMetric, setOverlayMetric] = useState<WeeklyOverlayMetric>("none");
  const [accountTab, setAccountTab] = useState<AccountBreakdownTab>("stores");
  const [productTab, setProductTab] = useState<ProductBreakdownTab>("skus");
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareSheetMounted, setShareSheetMounted] = useState(false);
  const openShareSheet = useCallback((open: boolean) => {
    if (open) setShareSheetMounted(true);
    setShareSheetOpen(open);
  }, []);
  const [buyerPackOpen, setBuyerPackOpen] = useState(false);
  const [buyerPackScope, setBuyerPackScope] = useState<{
    retailer?: string;
    market?: string;
  } | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [rangePopoverOpen, setRangePopoverOpen] = useState(false);
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [overlayMenuOpen, setOverlayMenuOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState<"csv" | "brief" | null>(null);
  const autoExportFiredRef = useRef(false);

  useEffect(() => {
    if (embedded) return;
    const next = buildReportsUrlParams({
      range: rangeKey,
      from: customFrom,
      to: customTo,
      comparePrior,
      photos: photosView,
      lens,
      chain: crossChain,
      stateCode: crossState,
    });
    const nextStr = next.toString();
    const cur = new URLSearchParams(searchParams);
    cur.delete("export");
    if (nextStr !== cur.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    embedded,
    rangeKey,
    customFrom,
    customTo,
    comparePrior,
    photosView,
    lens,
    crossChain,
    crossState,
    searchParams,
    setSearchParams,
  ]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return;
    }
    const targets = REPORT_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (targets.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0 && visible[0].target.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: "-18% 0px -65% 0px", threshold: 0 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [lens, tenantId, forceMountBands]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBeforePrint = () => flushSync(() => setPrinting(true));
    const onAfterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  /** Loads the other lenses first, so the PDF is not a page of placeholders. */
  const printFullReport = useCallback(async () => {
    setPrinting(true);
    const pending = () =>
      reportRootRef.current?.querySelector(
        ".spark-skeleton-bar, [aria-busy='true'], [data-deferred-report-band='pending']",
      );
    const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
    const giveUpAt = Date.now() + 15_000;
    await wait(400);
    while (pending() && Date.now() < giveUpAt) await wait(200);
    await wait(600);
    window.print();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "p") return;
      e.preventDefault();
      if (!e.repeat) void printFullReport();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [printFullReport]);

  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const rangePopoverRef = useRef<HTMLDivElement | null>(null);
  const sectionMenuRef = useRef<HTMLDivElement | null>(null);
  const overlayMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(
    exportMenuOpen,
    () => setExportMenuOpen(false),
    exportMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  useDismissableLayer(
    rangePopoverOpen,
    () => setRangePopoverOpen(false),
    rangePopoverRef,
    { priority: LAYER_PRIORITY.POPOVER },
  );
  useDismissableLayer(
    sectionMenuOpen,
    () => setSectionMenuOpen(false),
    sectionMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  useDismissableLayer(
    overlayMenuOpen,
    () => setOverlayMenuOpen(false),
    overlayMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const activeSection = useMemo(() => {
    const match = REPORT_SECTIONS.find((s) => s.id === activeSectionId);
    if (match && (match.band === null || isBandVisibleInLens(match.band, lens))) {
      return match;
    }
    return REPORT_SECTIONS[0];
  }, [activeSectionId, lens]);

  const handleJumpToSection = useCallback(
    (sec: (typeof REPORT_SECTIONS)[number]) => {
      setSectionMenuOpen(false);
      setActiveSectionId(sec.id);
      setForceMountBands(true);
      const hiddenByLens = sec.band !== null && !isBandVisibleInLens(sec.band, lens);
      if (hiddenByLens && sec.band) {
        startTransition(() => setLens(sec.band!));
      }
      const scrollToTarget = () => {
        document
          .getElementById(sec.id)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      if (hiddenByLens || !forceMountBands) {
        // The lens switch renders in a transition, so wait for the section to exist.
        let tries = 0;
        const scrollWhenReady = () => {
          if (document.getElementById(sec.id) || tries > 40) scrollToTarget();
          else {
            tries += 1;
            window.setTimeout(scrollWhenReady, 100);
          }
        };
        window.setTimeout(scrollWhenReady, 60);
      } else {
        scrollToTarget();
      }
    },
    [lens, forceMountBands, startTransition],
  );
  const jumpToSectionId = useCallback(
    (id: string) => {
      const sec = REPORT_SECTIONS.find((item) => item.id === id);
      if (sec) handleJumpToSection(sec);
    },
    [handleJumpToSection],
  );

  // A link such as #report-repeat opens on its own section.
  const hashSectionRef = useRef(sectionForHash());
  useEffect(() => {
    const target = hashSectionRef.current;
    hashSectionRef.current = null;
    if (target) handleJumpToSection(target);
    const onHashChange = () => {
      const next = sectionForHash();
      if (next) handleJumpToSection(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [handleJumpToSection]);

  const requestBrief = (kind: ProgramBriefRequest["kind"]) => {
    setExportMenuOpen(false);
    setBriefRequest((prev) => ({ kind, id: (prev?.id ?? 0) + 1 }));
    startTransition(() => setLens("overview"));
    window.setTimeout(() => {
      briefSlotRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 250);
  };

  const toggleCrossChain = useCallback(
    (chain: string) => {
      const cleaned = chain.trim();
      if (!cleaned) return;
      startTransition(() => {
        setCrossChain((prev) =>
          prev.toLowerCase() === cleaned.toLowerCase() ? "" : cleaned,
        );
      });
    },
    [startTransition, setCrossChain],
  );
  const toggleCrossState = useCallback(
    (rawState: string) => {
      const code = normalizeCrossFilterStateCode(rawState);
      if (!code) return;
      startTransition(() => {
        setCrossState((prev) =>
          prev.toUpperCase() === code ? "" : code,
        );
      });
    },
    [startTransition, setCrossState],
  );
  const reportScopeOverride = useMemo(
    () => (crossChain.trim() || crossState.trim() ? territoryArgs : null),
    [crossChain, crossState, territoryArgs],
  );
  const headerVariables = {
    tenantId: tenantId || "",
    startDate: startYmd,
    endDate: endYmd,
    ...(territoryArgs.states && territoryArgs.states.length > 0
      ? { states: territoryArgs.states }
      : {}),
    ...(territoryArgs.chains && territoryArgs.chains.length > 0
      ? { chains: territoryArgs.chains }
      : {}),
    includeChannelSplit: Boolean(tenantId),
    filters: headerFilters,
    priorFilters: priorHeaderFilters,
    comparePrior: Boolean(comparePrior && tenantId && priorWin),
  } as ProgramReportHeaderQueryType["variables"];
  const headerData = useLazyLoadQuery<ProgramReportHeaderQueryType>(
    ProgramReportHeaderQuery,
    headerVariables,
    { fetchPolicy: "store-or-network" },
  );
  const channelSplit: TenantChannelSplitData | null =
    (
      headerData as {
        readonly tenantChannelSplit?: TenantChannelSplitData | null;
      }
    ).tenantChannelSplit ?? null;
  const eventsOnlyProgram = Boolean(
    channelSplit &&
      channelSplit.fieldRecaps > 0 &&
      channelSplit.retailRecaps === 0 &&
      channelSplit.onpremRecaps === 0,
  );
  const showAlert = useAlertStore((st) => st.showAlert);
  const selectedDayRange: DateRange | undefined = useMemo(() => {
    const from = parseYmdLocal(customFrom);
    const to = parseYmdLocal(customTo);
    if (!from && !to) return undefined;
    return { from, to };
  }, [customFrom, customTo]);
  const defaultCalendarMonth = useMemo(() => {
    const anchor = selectedDayRange?.from ?? selectedDayRange?.to ?? new Date();
    return new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1);
  }, [selectedDayRange?.from, selectedDayRange?.to]);
  const m = headerData.eventDashboard.metrics;
  const pm = headerData.priorDashboard?.metrics ?? null;
  const intent = ofAsked(m.purchaseIntent, m.purchaseIntentBase);
  const awareness = ofAsked(m.brandAwareness, m.brandAwarenessBase);
  const intentPctNum = normalizeDashboardRatePct(
    m.purchaseIntent,
    m.purchaseIntentBase,
  );
  const awarenessPctNum = normalizeDashboardRatePct(
    m.brandAwareness,
    m.brandAwarenessBase,
  );
  const priorShortLabel = priorWin?.shortLabel ?? "prior window";
  const eventsDelta = useMemo(
    () =>
      comparePrior && pm
        ? formatPercentDelta(m.totalEvents, pm.totalEvents, priorShortLabel)
        : null,
    [comparePrior, pm, m.totalEvents, priorShortLabel],
  );
  const intentDelta = useMemo(() => {
    if (!comparePrior || !pm) return null;
    const prevIntentPct = normalizeDashboardRatePct(
      pm.purchaseIntent,
      pm.purchaseIntentBase,
    );
    return formatPointDelta(intentPctNum, prevIntentPct, priorShortLabel);
  }, [comparePrior, pm, intentPctNum, priorShortLabel]);
  const awarenessDelta = useMemo(() => {
    if (!comparePrior || !pm) return null;
    const prevAwarePct = normalizeDashboardRatePct(
      pm.brandAwareness,
      pm.brandAwarenessBase,
    );
    return formatPointDelta(awarenessPctNum, prevAwarePct, priorShortLabel);
  }, [comparePrior, pm, awarenessPctNum, priorShortLabel]);

  const explainYear =
    range.start.getFullYear() === range.end.getFullYear()
      ? range.end.getFullYear()
      : null;

  const [showSampledBreakdown, setShowSampledBreakdown] = useState(false);
  const [loadedConsumers, setLoadedConsumers] = useState<{
    total: number;
    recaps: number;
  } | null>(null);
  const [consumersDelta, setConsumersDelta] = useState<DeltaBadge | null>(null);
  const [loadedConversion, setLoadedConversion] = useState<{
    sold: number;
    soldDelta: DeltaBadge | null;
    conversionPct: number | null;
    conversionFigure: string;
    conversionDelta: DeltaBadge | null;
  } | null>(null);
  const briefSlotRef = useRef<HTMLDivElement | null>(null);
  const [briefHasContent, setBriefHasContent] = useState(false);

  const kpiWindowKey = `${tenantId ?? ""}|${startYmd}|${endYmd}|${crossChain}|${crossState}`;
  useEffect(() => {
    setLoadedConsumers(null);
    setConsumersDelta(null);
    setLoadedConversion(null);
    setBriefRequest(null);
  }, [kpiWindowKey]);

  useEffect(() => {
    if (!comparePrior) {
      setConsumersDelta(null);
    }
  }, [comparePrior]);

  // Prefetch prior-period ConsumerBreakdownQuery in parallel with the current
  // window so PriorConsumersDelta resolves from Relay cache without a sequential waterfall.
  useEffect(() => {
    if (!comparePrior || !tenantId || !priorWin) return;
    const priorVariables = {
      tenantId,
      startDate: priorWin.startDate,
      endDate: priorWin.endDate,
      ...territoryArgs,
    };
    const subscription = fetchQuery<ConsumerBreakdownQueryType>(
      environment,
      ConsumerBreakdownQuery,
      priorVariables,
      { fetchPolicy: "store-or-network" },
    ).subscribe({});
    return () => {
      subscription.unsubscribe();
    };
  }, [comparePrior, tenantId, priorWin, territoryArgs, environment]);

  useEffect(() => {
    setBriefHasContent(false);
    const el = briefSlotRef.current;
    if (!el || typeof MutationObserver === "undefined") return;
    const sync = () => {
      setBriefHasContent(Boolean(el.querySelector("section")));
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [tenantId, startYmd, endYmd, lens]);

  const handleConsumersLoaded = useCallback(
    (payload: { total: number; recaps: number }) => {
      setLoadedConsumers((prev) =>
        prev && prev.total === payload.total && prev.recaps === payload.recaps
          ? prev
          : payload,
      );
    },
    [],
  );
  const handleConsumersPriorDelta = useCallback((badge: DeltaBadge | null) => {
    setConsumersDelta((prev) =>
      prev?.text === badge?.text && prev?.direction === badge?.direction
        ? prev
        : badge,
    );
  }, []);
  const handleConversionLoaded = useCallback(
    (payload: {
      sold: number;
      soldDelta: DeltaBadge | null;
      conversionPct: number | null;
      conversionFigure: string;
      conversionDelta: DeltaBadge | null;
    }) => {
      setLoadedConversion((prev) =>
        prev &&
        prev.sold === payload.sold &&
        prev.conversionPct === payload.conversionPct &&
        prev.conversionFigure === payload.conversionFigure &&
        prev.soldDelta?.text === payload.soldDelta?.text &&
        prev.conversionDelta?.text === payload.conversionDelta?.text
          ? prev
          : payload,
      );
    },
    [],
  );
  const brandTitle =
    askAiSubjectFromTenant({
      name: null,
      requestUrlName: tenantMeta?.requestUrlName ?? tenantSlug,
    }) || "Program";

  const collectExportPayload = async () => {
    if (!tenantId) return null;
    const [bd, conv, sku, eff] = await Promise.all([
      fetchQuery<ConsumerBreakdownQueryType>(
        environment,
        ConsumerBreakdownQuery,
        { tenantId, startDate: startYmd, endDate: endYmd, ...territoryArgs },
        { fetchPolicy: "store-or-network" },
      )
        .toPromise()
        .catch(() => null),
      fetchQuery<TenantConversionKpisQueryType>(
        environment,
        TenantConversionKpisQuery,
        { tenantId, startDate: startYmd, endDate: endYmd, ...territoryArgs },
        { fetchPolicy: "store-or-network" },
      )
        .toPromise()
        .catch(() => null),
      fetchQuery<TenantSkuPulseQueryType>(
        environment,
        TenantSkuPulseQuery,
        { tenantId, startDate: startYmd, endDate: endYmd, ...territoryArgs },
        { fetchPolicy: "store-or-network" },
      )
        .toPromise()
        .catch(() => null),
      fetchQuery<FieldEfficiencySectionQueryType>(
        environment,
        FieldEfficiencySectionQueryNode,
        { tenantId, startDate: startYmd, endDate: endYmd, ...territoryArgs },
        { fetchPolicy: "store-or-network" },
      )
        .toPromise()
        .catch(() => null),
    ]);
    const breakdown = bd?.tenantConsumerBreakdown;
    const convKpis = conv?.tenantConversionKpis;
    const effData = eff?.tenantFieldEfficiency;
    return {
      brandName: brandTitle,
      rangeLabel: range.label,
      startDate: startYmd,
      endDate: endYmd,
      consumersSampled: breakdown?.total ?? m.consumersSampled ?? 0,
      approvedRecaps: breakdown?.recaps ?? 0,
      unitsSold: convKpis?.sold ?? 0,
      conversionPct: convKpis?.pct ?? null,
      eventsRun: m.totalEvents ?? 0,
      samplesPerHour: effData?.total?.samplesPerHour ?? null,
      unitsPerHour: effData?.total?.unitsPerHour ?? null,
      byWeek: breakdown?.byWeek ?? [],
      byStore: breakdown?.byStore ?? [],
      byState: breakdown?.byState ?? [],
      skus: sku?.tenantSkuPulse?.items ?? [],
      topEfficiencyStores: effData?.topStores ?? [],
    };
  };

  const handleExportCsv = async () => {
    if (!tenantId || exportBusy) return;
    setExportBusy("csv");
    try {
      const payload = await collectExportPayload();
      if (!payload) return;
      const csv = buildProgramReportCsv(payload);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `spark-program-report-${startYmd}-to-${endYmd}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showAlert("Exported program report CSV.", "success");
    } catch {
      showAlert("Couldn't export CSV right now.", "error");
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportCsvRef = useRef<() => void>(() => {});
  handleExportCsvRef.current = () => {
    void handleExportCsv();
  };

  useEffect(() => {
    if (embedded) return;
    const onExportEvent = () => handleExportCsvRef.current();
    window.addEventListener("spark:reports-export-csv", onExportEvent);
    return () => {
      window.removeEventListener("spark:reports-export-csv", onExportEvent);
    };
  }, [embedded]);

  useEffect(() => {
    if (embedded || !tenantId || !initialUrlPatch.exportCsv || autoExportFiredRef.current) {
      return;
    }
    autoExportFiredRef.current = true;
    const timer = window.setTimeout(() => {
      handleExportCsvRef.current();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [embedded, tenantId, initialUrlPatch.exportCsv]);

  const handleCopyBrief = async () => {
    if (!tenantId || exportBusy) return;
    setExportBusy("brief");
    try {
      const payload = await collectExportPayload();
      if (!payload) return;
      const text = buildProgramExecutiveBrief(payload);
      await navigator.clipboard.writeText(text);
      showAlert("Copied executive brief to clipboard.", "success");
    } catch {
      showAlert("Couldn't copy brief to clipboard.", "error");
    } finally {
      setExportBusy(null);
    }
  };

  const presentPeriodControls = (
    <div
      role="group"
      aria-label="Switch presentation report period"
      className="inline-flex items-center gap-0.5"
    >
      {(
        [
          ["30", "30d"],
          ["90", "90d"],
          ["180", "6m"],
          ["ytd", "YTD"],
        ] as const
      ).map(([key, shortLabel]) => {
        const active = rangeKey === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => {
              const norm = normalizeSharedPeriod(key);
              if (norm) setSharedPeriod(norm);
              startTransition(() => setRangeKey(key));
            }}
            className="px-2 py-0.5 rounded-full text-xs font-semibold cursor-pointer transition border-0"
            style={
              active
                ? {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
                : {
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                  }
            }
          >
            {shortLabel}
          </button>
        );
      })}
    </div>
  );

  const reportHeaderActions = (
    <>
      <PresentModeControl
        className={`max-sm:hidden ${embedded ? "!py-1 !px-2.5 !text-xs" : ""}`.trim()}
        extraControls={presentPeriodControls}
        onCopySummary={tenantId ? handleCopyBrief : undefined}
        copyLabel="Copy executive brief"
      />

      <div ref={exportMenuRef} className="relative">
        <SparkGhostButton
          className={embedded ? "!py-1 !px-2.5 !text-xs" : ""}
          onClick={() => setExportMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={exportMenuOpen}
          aria-label="More report actions: export and share"
        >
          <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden />
          <span className="max-sm:hidden">Export &amp; share</span>
        </SparkGhostButton>

        <div
          role="menu"
          aria-label="More report actions"
          aria-hidden={!exportMenuOpen}
          className={`${exportMenuOpen ? "block" : "hidden"} absolute max-sm:left-0 sm:right-0 mt-1.5 w-60 rounded-[12px] p-1.5 z-40 bg-spark-surface border border-spark-border`}
          style={{
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          {briefHasContent && !briefRequest ? null : (
            <button
              type="button"
              role="menuitem"
              onClick={() => requestBrief("readout")}
              disabled={!tenantId}
              title="Write a short summary with three recommended actions from approved recaps in this view"
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileText size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
              <span>Generate executive readout</span>
            </button>
          )}

          {isStaffView && !briefHasContent ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => requestBrief("write")}
              disabled={!tenantId || customIncomplete}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileText size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
              <span>Write brief</span>
            </button>
          ) : null}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuOpen(false);
              void handleCopyBrief();
            }}
            disabled={Boolean(exportBusy) || !tenantId}
            title="Copy a formatted executive summary for the selected date range"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <FileText size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
            <span>{exportBusy === "brief" ? "Copying…" : "Copy brief"}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuOpen(false);
              void handleExportCsv();
            }}
            disabled={Boolean(exportBusy) || !tenantId}
            title="Download CSV of KPIs, weekly velocity, top stores, states, and SKUs for this date range"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
            <span>{exportBusy === "csv" ? "Exporting…" : "Export CSV"}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuOpen(false);
              void printFullReport();
            }}
            title="Save the full report as a print-ready PDF"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2"
          >
            <Printer size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
            <span>Export PDF</span>
          </button>

          <div
            className="my-1 border-t border-spark-hairline"
          />

          {isStaffView ? (
            <Link
              role="menuitem"
              to={`/reports/client-recap?start=${ymdLocal(range.start)}&end=${ymdLocal(range.end)}`}
              onClick={() => setExportMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium no-underline text-spark-text transition hover:bg-spark-surface-2"
            >
              <Layers size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
              <span>Build deck</span>
            </Link>
          ) : null}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuOpen(false);
              setBuyerPackScope(null);
              setBuyerPackOpen(true);
            }}
            disabled={!tenantId}
            title="Make a link whose results stay as they are today"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Lock size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
            <span>Share a frozen copy</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuOpen(false);
              openShareSheet(true);
            }}
            disabled={!tenantId}
            title="Share a live public link or manage monthly report emails"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Share2 size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
            <span>Share live link &amp; schedule</span>
          </button>

          <div
            className="my-1 border-t border-spark-hairline sm:hidden"
          />

          {tenantId ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setExportMenuOpen(false);
                setSavedViewsOpen((v) => !v);
              }}
              className="sm:hidden w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2"
            >
              <Bookmark size={13.5} strokeWidth={1.75} className="text-spark-meta" aria-hidden />
              <span>{savedViewsOpen ? "Hide saved views" : "Saved views"}</span>
            </button>
          ) : null}

          <div
            className="pt-0.5 sm:hidden"
            onClick={() => setExportMenuOpen(false)}
          >
            <PresentModeControl
              renderDock={false}
              className="w-full justify-start !px-2.5 !py-2"
            />
          </div>
        </div>
      </div>

      <SparkPrimaryButton
        className={embedded ? "!py-1 !px-2.5 !text-xs" : ""}
        onClick={() => {
          setBuyerPackScope(null);
          setBuyerPackOpen(true);
        }}
        disabled={!tenantId}
        title="Generate a chain-scoped Retail Buyer Proof Pack share link & print-ready PDF"
      >
        Generate buyer readout
      </SparkPrimaryButton>
    </>
  );

  return (
      <ReportsRangeContext.Provider value={range}>
        <TerritoryScopeOverrideProvider value={reportScopeOverride}>
        <div ref={reportRootRef} className="space-y-6 w-full spark-fade-in spark-scale [&_[id^=report-]]:scroll-mt-24">
          {/* Print-only executive masthead */}
          <header
            className="hidden print:flex items-center justify-between pb-4 mb-6"
            style={{ borderBottom: "1px solid #d1d5db" }}
          >
            <div>
              <p className="text-xs font-medium" style={{ color: "#6b7280" }}>
                Program performance report · {range.label} ({startYmd} → {endYmd})
              </p>
              <h1 className="display text-2xl font-semibold mt-0.5">
                {brandTitle}
              </h1>
              <p className="text-xs mt-0.5" style={{ color: "#6b7280" }}>
                Compiled from approved recaps on Spark by Ignite Productions
              </p>
            </div>
            <SparkMark height={38} />
          </header>

          {!embedded ? <ReportsSubnavScroller /> : null}

          {!embedded ? (
            <div className="print:hidden">
              <SparkPageHeader
                title="Program report"
                infoTip="Approved recap metrics, photos, and consumer feedback for the selected window. Consumers counted are sampled — not reach or total samples handed out."
                action={reportHeaderActions}
              />
            </div>
          ) : null}

          {/* Single slim sticky control bar: segmented Focus Lens on the left, compact filter popovers on the right */}
          <div
            className="spark-insights-range sticky z-20 overflow-visible print:hidden !py-2 space-y-2"
            style={SOLID_STICKY_BAR}
          >
            {isPending ? (
              <div className="spark-transition-hairline" aria-hidden="true" />
            ) : null}

            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              {/* Left: Segmented Focus Lens control (no second underline bar under SparkHubTabs) */}
              <LeafTabs
                size="sm"
                ariaLabel="Report focus lens"
                className="max-w-full overflow-x-auto spark-scroll-fade"
                value={lens}
                onChange={(next) => startTransition(() => setLens(next))}
                options={REPORT_LENSES.map((item) => ({
                  key: item.value,
                  label: item.label,
                }))}
              />

              {/* Right: Compact filter popovers (Date range, Saved views, Section jump) */}
              <div className="flex items-center gap-2 flex-wrap">
                <div ref={rangePopoverRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSectionMenuOpen(false);
                      setOverlayMenuOpen(false);
                      setRangePopoverOpen((open) => !open);
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={rangePopoverOpen}
                    aria-label="Date range and compare prior window"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-semibold cursor-pointer transition whitespace-nowrap bg-spark-surface text-spark-text border border-spark-border"
                  >
                    <Calendar
                      size={13}
                      strokeWidth={1.9}
                      className="text-spark-meta"
                      aria-hidden
                    />
                    <span className="tab-num">{range.label}</span>
                    {comparePrior ? (
                      <span
                        className="inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-semibold bg-spark-lime"
                        style={{
                          color: "var(--spark-on-accent)",
                        }}
                      >
                        vs prior
                      </span>
                    ) : null}
                    <ChevronDown
                      size={12.5}
                      strokeWidth={2}
                      className={`text-spark-meta transition-transform duration-150 ${rangePopoverOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {rangePopoverOpen ? (
                    <div
                      role="dialog"
                      aria-label="Date range and comparison settings"
                      className={`absolute left-0 sm:left-auto sm:right-0 mt-1.5 rounded-[12px] p-3 z-40 bg-spark-surface border border-spark-border ${
                        rangeKey === "custom"
                          ? "w-[calc(100vw-2rem)] max-w-[660px]"
                          : "w-[296px] sm:w-[320px]"
                      }`}
                      style={{
                        boxShadow: "var(--spark-elev-2)",
                      }}
                    >
                      <div
                        className={
                          rangeKey === "custom"
                            ? "grid grid-cols-1 md:grid-cols-[176px_1fr] gap-3"
                            : "space-y-3"
                        }
                      >
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <p
                              className="text-xs font-medium px-2 m-0 text-spark-meta"
                            >
                              Period
                            </p>
                            <div
                              className="space-y-0.5"
                              role="radiogroup"
                              aria-label="Report date range"
                            >
                              {(
                                [
                                  ["30", "30 days"],
                                  ["90", "90 days"],
                                  ["180", "6 months"],
                                  ["ytd", "Year to date"],
                                  ["custom", "Custom"],
                                ] as [RangeKey, string][]
                              ).map(([key, label]) => {
                                const active = rangeKey === key;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => {
                                      const norm = normalizeSharedPeriod(key);
                                      if (norm) setSharedPeriod(norm);
                                      startTransition(() => setRangeKey(key));
                                      if (key !== "custom") setRangePopoverOpen(false);
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition text-left border-0 ${
                                      active
                                        ? "bg-spark-surface-2 text-spark-text"
                                        : "bg-transparent text-spark-secondary"
                                    }`}
                                  >
                                    <span>{label}</span>
                                    {active ? (
                                      <Check
                                        size={13}
                                        strokeWidth={2.2}
                                        className="text-spark-text"
                                        aria-hidden
                                      />
                                    ) : null}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div
                            className="pt-2.5 border-t border-spark-hairline flex items-center justify-between gap-2"
                          >
                            <InkSwitch
                              checked={comparePrior}
                              onChange={(next) =>
                                startTransition(() => setComparePrior(next))
                              }
                              label={
                                <span
                                  className="text-xs font-medium text-spark-text"
                                >
                                  Compare prior window
                                </span>
                              }
                              ariaLabel="Compare prior window"
                            />
                          </div>
                        </div>

                        {rangeKey === "custom" ? (
                          <div
                            className="pt-3 md:pt-0 md:pl-3 border-t md:border-t-0 md:border-l border-spark-hairline space-y-2.5 min-w-0"
                          >
                            <Suspense
                              fallback={
                                <div
                                  className="spark-card min-h-[268px] sm:min-w-[460px] w-full spark-skeleton-bar"
                                  aria-busy="true"
                                  aria-label="Loading date picker"
                                />
                              }
                            >
                              <DayPicker
                                mode="range"
                                numberOfMonths={2}
                                showOutsideDays
                                selected={selectedDayRange}
                                defaultMonth={defaultCalendarMonth}
                                onSelect={(next) => {
                                  startTransition(() => {
                                    setCustomFrom(next?.from ? ymdLocal(next.from) : "");
                                    setCustomTo(next?.to ? ymdLocal(next.to) : "");
                                  });
                                }}
                                className="text-xs tab-num select-none"
                                classNames={{
                                  root: "w-full",
                                  months: "grid grid-cols-1 sm:grid-cols-2 gap-4 relative",
                                  month: "space-y-2",
                                  month_caption:
                                    "flex items-center justify-center h-7 font-semibold text-xs",
                                  caption_label: "text-xs font-semibold",
                                  nav: "flex items-center justify-between absolute top-0 inset-x-0 z-10 pointer-events-none",
                                  button_previous:
                                    "pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-md cursor-pointer border-0 bg-transparent hover:bg-[var(--spark-surface-2)]",
                                  button_next:
                                    "pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-md cursor-pointer border-0 bg-transparent hover:bg-[var(--spark-surface-2)]",
                                  month_grid: "w-full border-collapse",
                                  weekdays: "grid grid-cols-7 mb-1",
                                  weekday:
                                    "text-center text-xs font-medium py-0.5 opacity-60",
                                  week: "grid grid-cols-7",
                                  day: "p-0 text-center",
                                  day_button:
                                    "w-full h-7 rounded-md text-xs font-medium cursor-pointer border-0 bg-transparent transition hover:bg-[var(--spark-surface-2)]",
                                  today: "font-bold underline underline-offset-2",
                                  outside: "opacity-35",
                                  disabled: "opacity-25 cursor-not-allowed",
                                }}
                                styles={{
                                  root: { color: "var(--spark-text)" },
                                  range_start: {
                                    backgroundColor: "var(--spark-lime)",
                                    color: "var(--spark-on-accent)",
                                    borderRadius: "6px 0 0 6px",
                                    fontWeight: 700,
                                  },
                                  range_end: {
                                    backgroundColor: "var(--spark-lime)",
                                    color: "var(--spark-on-accent)",
                                    borderRadius: "0 6px 6px 0",
                                    fontWeight: 700,
                                  },
                                  range_middle: {
                                    backgroundColor: "var(--spark-surface-2)",
                                    color: "var(--spark-text)",
                                    borderRadius: 0,
                                  },
                                  selected: {
                                    backgroundColor: "var(--spark-lime)",
                                    color: "var(--spark-on-accent)",
                                    borderRadius: 6,
                                    fontWeight: 700,
                                  },
                                }}
                                components={{
                                  Chevron: ({ orientation }) =>
                                    orientation === "left" ? (
                                      <ChevronLeft
                                        size={14}
                                        strokeWidth={2}
                                        className="text-spark-secondary"
                                      />
                                    ) : (
                                      <ChevronRight
                                        size={14}
                                        strokeWidth={2}
                                        className="text-spark-secondary"
                                      />
                                    ),
                                }}
                              />
                            </Suspense>
                            <div
                              className="flex items-center justify-between gap-2 pt-2 border-t border-spark-hairline text-xs tab-num text-spark-secondary"
                            >
                              <span>
                                {customFrom || "Start date"} → {customTo || "End date"}
                              </span>
                              {customFrom || customTo ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    startTransition(() => {
                                      setCustomFrom("");
                                      setCustomTo("");
                                    });
                                  }}
                                  className="text-xs font-semibold cursor-pointer bg-transparent border-0 p-0 hover:underline text-spark-meta"
                                >
                                  Clear
                                </button>
                              ) : null}
                            </div>
                            {customIncomplete ? (
                              <p
                                className="text-xs m-0 text-spark-meta"
                              >
                                Pick both dates. Showing 90 days.
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                {tenantId ? (
                  <button
                    type="button"
                    aria-expanded={savedViewsOpen}
                    onClick={() => setSavedViewsOpen((v) => !v)}
                    className={`max-sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer transition whitespace-nowrap border ${
                      savedViewsOpen
                        ? "bg-spark-surface-2 text-spark-text border-spark-text"
                        : "bg-spark-surface text-spark-secondary border-spark-border"
                    }`}
                  >
                    <Bookmark size={12.5} strokeWidth={1.9} aria-hidden />
                    <span>Saved views</span>
                  </button>
                ) : null}

                <div ref={sectionMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRangePopoverOpen(false);
                      setOverlayMenuOpen(false);
                      setSectionMenuOpen((open) => !open);
                    }}
                    aria-haspopup="menu"
                    aria-expanded={sectionMenuOpen}
                    aria-label="Jump to report section"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer transition whitespace-nowrap border ${
                      sectionMenuOpen
                        ? "bg-spark-surface-2 text-spark-text border-spark-text"
                        : "bg-spark-surface text-spark-secondary border-spark-border"
                    }`}
                  >
                    <List
                      size={12.5}
                      strokeWidth={1.9}
                      className="text-spark-meta"
                      aria-hidden
                    />
                    <span className="max-w-[140px] truncate">{activeSection.label}</span>
                    <ChevronDown
                      size={12.5}
                      strokeWidth={2}
                      className={`text-spark-meta transition-transform duration-150 ${sectionMenuOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {sectionMenuOpen ? (
                    <div
                      role="menu"
                      aria-label="Report sections"
                      className="absolute right-0 mt-1.5 w-56 rounded-[12px] p-1.5 z-40 space-y-0.5 bg-spark-surface border border-spark-border"
                      style={{
                        boxShadow: "var(--spark-elev-2)",
                      }}
                    >
                      {REPORT_SECTIONS.map((sec) => {
                        const isActiveSection = activeSection.id === sec.id;
                        const hiddenByLens =
                          sec.band !== null && !isBandVisibleInLens(sec.band, lens);
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            role="menuitem"
                            aria-current={isActiveSection ? "location" : undefined}
                            onClick={() => handleJumpToSection(sec)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-left cursor-pointer border-0 transition hover:bg-spark-surface-2 ${
                              isActiveSection
                                ? "bg-spark-surface-2 text-spark-text"
                                : "bg-transparent text-spark-secondary"
                            }`}
                          >
                            <span className="truncate">{sec.label}</span>
                            {isActiveSection ? (
                              <Check
                                size={12.5}
                                strokeWidth={2.2}
                                className="text-spark-text"
                                aria-hidden
                              />
                            ) : hiddenByLens && sec.band ? (
                              <span
                                className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 text-spark-meta"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: "rgba(var(--spark-ink-rgb), 0.35)" }}
                                  aria-hidden="true"
                                />
                                {LENS_LABEL_BY_BAND[sec.band]}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                {embedded ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="hidden sm:inline-block h-4 w-px shrink-0 bg-spark-hairline"
                    />
                    <div className="flex items-center gap-2 flex-wrap">
                      {reportHeaderActions}
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            {crossChain || crossState ? (
              <div
                className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-spark-hairline"
                aria-label="Active report cross-filters"
              >
                {crossChain ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    <span>Filtered: {crossChain}</span>
                    <button
                      type="button"
                      aria-label={`Clear ${crossChain} filter`}
                      onClick={() => startTransition(() => setCrossChain(""))}
                      className="inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: "inherit" }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ) : null}
                {crossState ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    <span>Filtered: {crossState}</span>
                    <button
                      type="button"
                      aria-label={`Clear ${crossState} filter`}
                      onClick={() => startTransition(() => setCrossState(""))}
                      className="inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: "inherit" }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {tenantId && savedViewsOpen ? (
            <div className="print:hidden">
              <Suspense fallback={<PanelSkeleton label="Loading saved views" />}>
                <SavedViewsDigestBar
                surface="program_report"
                currentFilters={{
                  range: rangeKey === "custom" ? "custom" : `${rangeKey}d`,
                  customStart: rangeKey === "custom" ? customFrom : "",
                  customEnd: rangeKey === "custom" ? customTo : "",
                  comparePrior: comparePrior ? "1" : "",
                  photos: photosView,
                  lens,
                  states: (territoryArgs.states ?? []).join(","),
                  chains: (territoryArgs.chains ?? []).join(","),
                }}
                onApply={(f) => {
                  const r = (f.range || "90d").replace(/d$/, "");
                  startTransition(() => {
                    if (r === "30" || r === "90" || r === "180" || r === "ytd" || r === "custom") {
                      const norm = normalizeSharedPeriod(r);
                      if (norm) setSharedPeriod(norm);
                      setRangeKey(r);
                      if (r === "custom") {
                        setCustomFrom(f.customStart || "");
                        setCustomTo(f.customEnd || "");
                      }
                    }
                    if (f.comparePrior !== undefined) {
                      setComparePrior(f.comparePrior === "1" || f.comparePrior === "true");
                    }
                    if (f.photos === "best" || f.photos === "all") {
                      setPhotosView(f.photos);
                    }
                    const savedLens = normalizeReportLens(f.lens);
                    if (savedLens) setLens(savedLens);
                    setCrossChain((f.chains || "").split(",")[0]?.trim() || "");
                    setCrossState((f.states || "").split(",")[0]?.trim().toUpperCase() || "");
                  });
                }}
                defaultPlaceholder="e.g. Executive Weekly Program Summary"
              />
              </Suspense>
            </div>
          ) : null}

          <div className={`space-y-6 ${isPending ? "spark-pending-dim" : ""}`}>
          {/* 2-tier executive performance summary directly beneath the sticky toolbar */}
          <section
            id="report-kpis"
            className="spark-card p-5 sm:p-6 spark-print-keep"
            aria-label={`Summary, ${range.label}`}
          >
            <div className="flex items-baseline justify-between gap-2 flex-wrap mb-4">
              <div>
                <h2
                  className="display font-semibold text-base m-0 text-spark-text tracking-[-0.02em]"
                >
                  Program performance summary
                </h2>
                <p
                  className="text-xs mt-0.5 m-0 tab-num text-spark-meta"
                >
                  {range.label} ({startYmd} → {endYmd})
                  {comparePrior ? ` · vs ${priorShortLabel}` : ""}
                </p>
              </div>
              <div className="print:hidden">
                <CopyBrandedCardButton
                  variant="compact"
                  label="Slide card"
                  card={{
                    kind: "kpi-snapshot",
                    brandName: brandTitle,
                    periodLabel: `${range.label} (${startYmd} → ${endYmd})`,
                    comparisonLabel: comparePrior ? "Compared to prior window" : null,
                    tiles: [
                      {
                        label: "Consumers sampled",
                        value: fmtNum(loadedConsumers?.total ?? m.consumersSampled),
                        delta: comparePrior ? (consumersDelta?.text ?? null) : null,
                        direction: comparePrior ? consumersDelta?.direction : undefined,
                        sublabel:
                          loadedConsumers && loadedConsumers.recaps > 0
                            ? `${loadedConsumers.recaps.toLocaleString()} approved recaps`
                            : "approved recaps",
                      },
                      {
                        label: "Units sold",
                        value:
                          loadedConversion && loadedConversion.sold > 0
                            ? loadedConversion.sold.toLocaleString()
                            : "—",
                        delta: comparePrior
                          ? (loadedConversion?.soldDelta?.text ?? null)
                          : null,
                        direction: comparePrior
                          ? loadedConversion?.soldDelta?.direction
                          : undefined,
                        sublabel: "retail & on-premise",
                      },
                      {
                        label: "Conversion %",
                        value: loadedConversion?.conversionFigure ?? "—",
                        delta: comparePrior
                          ? (loadedConversion?.conversionDelta?.text ?? null)
                          : null,
                        direction: comparePrior
                          ? loadedConversion?.conversionDelta?.direction
                          : undefined,
                        sublabel: "units sold ÷ sampled",
                      },
                      {
                        label: "Events run",
                        value: fmtNum(m.totalEvents),
                        delta: comparePrior ? (eventsDelta?.text ?? null) : null,
                        direction: comparePrior ? eventsDelta?.direction : undefined,
                        sublabel: "events with recap",
                      },
                      {
                        label: "Purchase intent",
                        value: intent ? intent.rate : "—",
                        delta: comparePrior ? (intentDelta?.text ?? null) : null,
                        direction: comparePrior ? intentDelta?.direction : undefined,
                        sublabel: intent?.asked ?? "shopper intent",
                      },
                      {
                        label: "Brand awareness",
                        value: awareness ? awareness.rate : "—",
                        delta: comparePrior ? (awarenessDelta?.text ?? null) : null,
                        direction: comparePrior ? awarenessDelta?.direction : undefined,
                        sublabel: awareness?.asked ?? "brand recall",
                      },
                    ],
                  }}
                />
              </div>
            </div>

            {/* Tier 1: 2 headline figures inside a --spark-surface-2 inset box */}
            <div
              className="rounded-[10px] p-4 sm:p-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dl
                className={`m-0 grid grid-cols-1 gap-5 sm:gap-0 ${
                  eventsOnlyProgram ? "" : "sm:grid-cols-2"
                }`}
              >
                <div className={eventsOnlyProgram ? "min-w-0" : "sm:pr-6 min-w-0"}>
                  {tenantId ? (
                    <ErrorBoundary
                      key={`${tenantId}|${startYmd}|${endYmd}`}
                      fallback={<ConsumersUnavailable />}
                    >
                      <Suspense
                        fallback={
                          <StudioKpiSkeleton
                            variant="inline"
                            label="Consumers sampled"
                          />
                        }
                      >
                        <ConsumersSummary
                          tenantId={tenantId}
                          startDate={startYmd}
                          endDate={endYmd}
                          everyRecap={m.consumersSampled}
                          channelSplitTotalRecaps={channelSplit?.totalRecaps ?? null}
                          comparePrior={comparePrior}
                          explainYear={explainYear}
                          onLoaded={handleConsumersLoaded}
                          onPriorDelta={handleConsumersPriorDelta}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  ) : (
                    <SummaryItem
                      tier="headline"
                      label="Consumers sampled"
                      figure={fmtNum(m.consumersSampled)}
                      infoTip="Unique shoppers sampled across approved recaps in this window — not reach or total samples handed out."
                    />
                  )}
                </div>

                {eventsOnlyProgram ? null : (
                  <div
                    className="pt-4 border-t sm:pt-0 sm:border-t-0 sm:pl-6 sm:border-l border-spark-hairline min-w-0"
                  >
                    {tenantId ? (
                      <ErrorBoundary
                        key={`sold|${tenantId}|${startYmd}|${endYmd}`}
                        fallback={
                          <SummaryItem
                            tier="headline"
                            label="Units sold"
                            figure="—"
                            note="No units sold recorded in approved recaps"
                            infoTip="Retail and on-premise units sold across approved recaps in this window (excludes Event Activations)."
                          />
                        }
                      >
                        <Suspense
                          fallback={
                            <StudioKpiSkeleton
                              variant="inline"
                              label="Units sold"
                            />
                          }
                        >
                          <PeriodUnitsSoldHeadline
                            tenantId={tenantId}
                            startDate={startYmd}
                            endDate={endYmd}
                            comparePrior={comparePrior}
                            explainYear={explainYear}
                            onLoaded={handleConversionLoaded}
                          />
                        </Suspense>
                      </ErrorBoundary>
                    ) : (
                      <SummaryItem
                        tier="headline"
                        label="Units sold"
                        figure="—"
                        note="No units sold recorded in approved recaps"
                        infoTip="Retail and on-premise units sold across approved recaps in this window (excludes Event Activations)."
                      />
                    )}
                  </div>
                )}
              </dl>
            </div>

            {/* Tier 2: Hairline-divided supporting metrics */}
            <dl
              className={`m-0 mt-4 pt-4 grid grid-cols-2 border-t border-spark-hairline ${
                eventsOnlyProgram ? "md:grid-cols-3" : "md:grid-cols-4"
              }`}
            >
              {eventsOnlyProgram ? null : (
                <div
                  className="pr-4 pb-3.5 md:p-0 md:pr-5 border-spark-hairline min-w-0"
                >
                  {tenantId ? (
                    <ErrorBoundary
                      key={`conv|${tenantId}|${startYmd}|${endYmd}`}
                      fallback={
                        <SummaryItem
                          tier="supporting"
                          label="Conversion"
                          figure="—"
                          note="No units sold recorded in approved recaps"
                          infoTip="Units sold ÷ samples handed out, from approved retail and on-premise recaps. Recaps with no sample count use people sampled. Event activations are left out."
                        />
                      }
                    >
                      <Suspense
                        fallback={
                          <StudioKpiSkeleton
                            variant="inline"
                            label="Conversion"
                          />
                        }
                      >
                        <PeriodConversionSupport
                          tenantId={tenantId}
                          startDate={startYmd}
                          endDate={endYmd}
                          comparePrior={comparePrior}
                          totalSampled={loadedConsumers?.total ?? m.consumersSampled}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  ) : (
                    <SummaryItem
                      tier="supporting"
                      label="Conversion"
                      figure="—"
                      note="No units sold recorded in approved recaps"
                      infoTip="Units sold ÷ samples handed out, from approved retail and on-premise recaps. Recaps with no sample count use people sampled. Event activations are left out."
                    />
                  )}
                </div>
              )}

              <div
                className="pl-4 pb-3.5 border-l md:p-0 md:px-5 md:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Events run"
                  figure={fmtNum(m.totalEvents)}
                  delta={eventsDelta}
                  note={
                    isStaffView && channelSplit
                      ? `events w/ any recap · ${channelSplit.totalRecaps.toLocaleString("en-US")} approved recaps`
                      : "events with an approved recap"
                  }
                  infoTip="Completed activations with at least one recap filed in this window (for Ignite staff, includes pending/unapproved recaps; channel split totals below count approved unarchived recaps)."
                  explainSlot={
                    tenantId ? (
                      <KpiExplainTrigger
                        tenantId={tenantId}
                        metric="total_engagements"
                        year={explainYear}
                        label="Events run"
                        className="!w-auto inline-flex whitespace-nowrap shrink-0"
                      >
                        <span className="text-xs underline underline-offset-2 whitespace-nowrap text-spark-meta">
                          How counted
                        </span>
                      </KpiExplainTrigger>
                    ) : undefined
                  }
                />
              </div>
              <div
                className="pr-4 pt-3.5 border-t md:p-0 md:px-5 md:border-t-0 md:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Purchase intent"
                  figure={intent ? intent.rate : "—"}
                  delta={intentDelta}
                  note={
                    intent
                      ? (intent.asked ?? undefined)
                      : "not asked on these recaps"
                  }
                  infoTip={purchaseIntentNote(isStaffView)}
                />
              </div>
              <div
                className="pl-4 pt-3.5 border-t border-l md:p-0 md:pl-5 md:border-t-0 md:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Brand awareness"
                  figure={awareness ? awareness.rate : "—"}
                  delta={awarenessDelta}
                  note={
                    awareness
                      ? (awareness.asked ?? undefined)
                      : "not asked on these recaps"
                  }
                  infoTip="Formula: Shoppers already familiar with the brand ÷ Shoppers asked on approved recaps that included the brand awareness question."
                />
              </div>
            </dl>
            {channelSplit?.hasMultipleChannels ? (
              <ChannelComparisonStrip
                split={channelSplit}
                className="mt-4 rounded-[10px] border border-spark-hairline"
              />
            ) : null}
            {tenantId ? (
              <div
                className="mt-4 pt-3 border-t border-spark-hairline"
              >
                {showSampledBreakdown || forceMountBands || printing ? (
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <div
                          className="min-h-[48px] spark-skeleton-bar rounded-[12px]"
                          aria-hidden="true"
                        />
                      }
                    >
                      <SampledQuestionNote
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        states={territoryArgs.states}
                        chains={territoryArgs.chains}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : (
                  <button
                    type="button"
                    data-testid="toggle-sampled-question-note"
                    onClick={() => setShowSampledBreakdown(true)}
                    className="print:hidden inline-flex items-center gap-1.5 text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline text-spark-meta"
                  >
                    <span>Show sampled question breakdown</span>
                    <ChevronDown size={12} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : null}

            {/* Move 1: Fused weekly trend + dual-metric overlay stage attached directly to #report-kpis */}
            {tenantId ? (
              <div
                className="mt-5 pt-5 space-y-4 border-t border-spark-hairline"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                  <LeafTabs
                    size="sm"
                    ariaLabel="Primary weekly chart metric"
                    className="max-w-full overflow-x-auto spark-scroll-fade"
                    value={velocityKpiTab}
                    onChange={(next) => {
                      startTransition(() => {
                        setVelocityKpiTab(next);
                        if (
                          next === "sampled" ||
                          next === "avg" ||
                          next === "activations"
                        ) {
                          setChartMetric(next);
                          if (overlayMetric === next) {
                            setOverlayMetric("none");
                          }
                        }
                      });
                    }}
                    options={HERO_PRIMARY_SERIES}
                  />

                  {velocityKpiTab !== "sold" && velocityKpiTab !== "conversion" ? (
                    <div ref={overlayMenuRef} className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRangePopoverOpen(false);
                          setSectionMenuOpen(false);
                          setOverlayMenuOpen((open) => !open);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={overlayMenuOpen}
                        aria-label="Second weekly chart"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer transition whitespace-nowrap border border-spark-border ${
                          overlayMetric !== "none"
                            ? "bg-spark-surface-2 text-spark-text"
                            : "bg-spark-surface text-spark-secondary"
                        }`}
                      >
                        {overlayMetric !== "none" ? (
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: "var(--spark-sky, #2a78d6)" }}
                          />
                        ) : null}
                        <span>
                          {overlayMetric === "none"
                            ? "Add a chart"
                            : `Overlay: ${
                                HERO_OVERLAY_OPTIONS.find((o) => o.key === overlayMetric)
                                  ?.label ?? overlayMetric
                              }`}
                        </span>
                        <ChevronDown
                          size={12.5}
                          strokeWidth={2}
                          className={`text-spark-meta transition-transform duration-150 ${overlayMenuOpen ? "rotate-180" : ""}`}
                          aria-hidden
                        />
                      </button>

                      {overlayMenuOpen ? (
                        <div
                          role="menu"
                          aria-label="Second chart options"
                          className="absolute right-0 mt-1.5 w-48 rounded-[12px] p-1.5 z-40 space-y-0.5 bg-spark-surface border border-spark-border"
                          style={{
                            boxShadow: "var(--spark-elev-2)",
                          }}
                        >
                          {HERO_OVERLAY_OPTIONS.filter(
                            (opt) => opt.key !== velocityKpiTab,
                          ).map((opt) => {
                            const active = overlayMetric === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                onClick={() => {
                                  setOverlayMenuOpen(false);
                                  startTransition(() => setOverlayMetric(opt.key));
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-left cursor-pointer border-0 transition hover:bg-spark-surface-2 ${
                                  active
                                    ? "bg-spark-surface-2 text-spark-text"
                                    : "bg-transparent text-spark-secondary"
                                }`}
                              >
                                <span>{opt.label}</span>
                                {active ? (
                                  <Check
                                    size={12.5}
                                    strokeWidth={2.2}
                                    className="text-spark-text"
                                    aria-hidden
                                  />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {velocityKpiTab === "sold" || velocityKpiTab === "conversion" ? (
                  <ErrorBoundary
                    key={`sales-conv|${tenantId}|${startYmd}|${endYmd}|${velocityKpiTab}`}
                    fallback={
                      <p
                        className="text-sm text-spark-meta"
                      >
                        Chart unavailable.
                      </p>
                    }
                  >
                    <Suspense
                      fallback={
                        <div
                          className="min-h-[240px] spark-skeleton-bar rounded-[12px]"
                          aria-hidden="true"
                        />
                      }
                    >
                      <SalesConversionVelocityPanel
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        mode={velocityKpiTab}
                        onCrossFilterChain={toggleCrossChain}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : (
                  <ErrorBoundary
                    key={`hero-wk|${tenantId}|${startYmd}|${endYmd}`}
                    fallback={null}
                  >
                    <Suspense
                      fallback={
                        <div
                          className="min-h-[248px] spark-skeleton-bar rounded-[12px]"
                          aria-hidden="true"
                        />
                      }
                    >
                      {overlayMetric === "sold" ||
                      overlayMetric === "conversion" ? (
                        <WeeklyUnitsOverlayBridge
                          tenantId={tenantId}
                          startDate={startYmd}
                          endDate={endYmd}
                          states={territoryArgs.states}
                          chains={territoryArgs.chains}
                          enabled
                        >
                          {(weeklyUnits) => (
                            <ConsumersPerWeek
                              tenantId={tenantId}
                              startDate={startYmd}
                              endDate={endYmd}
                              metric={chartMetric}
                              comparePrior={comparePrior}
                              overlayMetric={overlayMetric}
                              weeklyUnitsSeries={weeklyUnits}
                              hideRestingHeadline
                              height={248}
                            />
                          )}
                        </WeeklyUnitsOverlayBridge>
                      ) : (
                        <ConsumersPerWeek
                          tenantId={tenantId}
                          startDate={startYmd}
                          endDate={endYmd}
                          metric={chartMetric}
                          comparePrior={comparePrior}
                          overlayMetric={overlayMetric}
                          weeklyUnitsSeries={[]}
                          hideRestingHeadline
                          height={248}
                        />
                      )}
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>
            ) : null}
          </section>

          {showBand("overview") && tenantId ? (
            <>
              <div ref={briefSlotRef}>
                <ErrorBoundary
                  key={`brief|${tenantId}|${startYmd}|${endYmd}`}
                  fallback={
                    isStaffView ? (
                      <p className="text-sm text-spark-meta">
                        The brief could not load.
                      </p>
                    ) : null
                  }
                >
                  <Suspense fallback={null}>
                    <ProgramBriefCard
                      tenantId={tenantId}
                      startDate={startYmd}
                      endDate={endYmd}
                      states={territoryArgs.states}
                      chains={territoryArgs.chains}
                      preset={customIncomplete ? "90" : rangeKey}
                      staff={isStaffView}
                      canWrite={!customIncomplete}
                      request={briefRequest}
                    />
                  </Suspense>
                </ErrorBoundary>
              </div>
              {printing && !isStaffView && !briefHasContent ? (
                <ReportsKeyTakeaways
                  rangeLabel={range.label}
                  consumersSampled={loadedConsumers?.total ?? m.consumersSampled}
                  approvedRecaps={loadedConsumers?.recaps ?? null}
                  unitsSold={loadedConversion?.sold ?? null}
                  conversionPct={loadedConversion?.conversionPct ?? null}
                  eventsRun={m.totalEvents}
                  intentRate={intent ? intent.rate : null}
                  awarenessRate={awareness ? awareness.rate : null}
                  consumersDelta={comparePrior ? consumersDelta : null}
                  soldDelta={comparePrior ? (loadedConversion?.soldDelta ?? null) : null}
                  conversionDelta={
                    comparePrior ? (loadedConversion?.conversionDelta ?? null) : null
                  }
                  eventsDelta={eventsDelta}
                />
              ) : null}
            </>
          ) : null}

          {showBand("stores") && tenantId ? (
            <ErrorBoundary
              key={`what-changed|${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
              fallback={null}
            >
              <Suspense
                fallback={
                  <div
                    className="min-h-[84px] spark-skeleton-bar rounded-[12px]"
                    aria-hidden="true"
                  />
                }
              >
                <ExecutiveInsightsStrip
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  rangeLabel={range.label}
                  comparisonPeriod={
                    rangeKey === "30"
                      ? "month"
                      : rangeKey === "ytd"
                        ? "year"
                        : "quarter"
                  }
                  mode="what-changed"
                  onCrossFilterChain={toggleCrossChain}
                  onCrossFilterState={toggleCrossState}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}

          {showBand("overview") && tenantId ? (
            <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={132}>
              <Suspense
                fallback={
                  <div
                    className="min-h-[132px] spark-skeleton-bar rounded-[12px]"
                    aria-hidden="true"
                  />
                }
              >
                <ReportEvidenceStrip
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  onJump={jumpToSectionId}
                />
              </Suspense>
            </DeferredReportBand>
          ) : null}

          {showBand("overview") && tenantId ? (
            <ReportTopFew
              key={`${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
              tenantId={tenantId}
              startDate={startYmd}
              endDate={endYmd}
              onSeeAll={() => jumpToSectionId("report-velocity")}
            />
          ) : null}

          {showBand("photos") && tenantId ? (
            <Suspense fallback={<PanelSkeleton label="Loading month highlight" />}>
              <MonthHighlight
                tenantId={tenantId}
                month={monthOfDate(endYmd)}
                className="spark-card p-5 sm:p-6 spark-print-keep"
              />
            </Suspense>
          ) : null}

          {showBand("stores") ? (
            <Suspense fallback={<ReportChartsGridSkeleton />}>
              <RequestChartsRow />
            </Suspense>
          ) : null}

          {/* Move 2: Two-column tabbed breakdown panels (Left: Stores | Retailers | States; Right: SKUs | Trial-to-Sale Funnel) */}
          {showBand("stores") && tenantId ? (
            <section
              id="report-velocity"
              className="space-y-3 spark-print-keep"
              aria-label="Account and SKU breakdowns"
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                {/* Left Breakdown Card: Stores | Retailers | States */}
                <div className="spark-card p-5 sm:p-6 space-y-4 min-w-0">
                  <div className="max-w-full overflow-x-auto spark-scroll-fade">
                    <div
                      className="spark-hub-tabs"
                      role="tablist"
                      aria-label="Account and geography breakdown"
                    >
                      {(
                        [
                          ["stores", "Stores"],
                          ["retailers", "Retailers"],
                          ["states", "States"],
                        ] as [AccountBreakdownTab, string][]
                      ).map(([key, lbl]) => {
                        const active = accountTab === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setAccountTab(key)}
                            className={`spark-hub-tab whitespace-nowrap shrink-0 ${active ? "is-active" : ""}`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Suspense
                    fallback={
                      <div
                        className="min-h-[240px] spark-skeleton-bar rounded-[12px]"
                        aria-hidden="true"
                      />
                    }
                  >
                    {accountTab === "stores" ? (
                      <ConsumersByStore
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        metric={chartMetric}
                      />
                    ) : accountTab === "retailers" ? (
                      <ConsumersByRetailer
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        metric={chartMetric}
                        onCrossFilterChain={toggleCrossChain}
                      />
                    ) : (
                      <ConsumersByState
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        metric={chartMetric}
                        onCrossFilterState={toggleCrossState}
                      />
                    )}
                  </Suspense>

                  <Suspense fallback={null}>
                    <ReportsRebookTopStores
                      tenantId={tenantId}
                      startDate={startYmd}
                      endDate={endYmd}
                    />
                  </Suspense>
                </div>

                {/* Right Breakdown Card: SKUs | Trial-to-Sale Funnel */}
                <div className="spark-card p-5 sm:p-6 space-y-4 min-w-0">
                  <div className="max-w-full overflow-x-auto spark-scroll-fade">
                    <div
                      className="spark-hub-tabs"
                      role="tablist"
                      aria-label="Product and funnel breakdown"
                    >
                      {(
                        [
                          ["skus", "SKUs"],
                          ["funnel", "Trial-to-Sale Funnel"],
                        ] as [ProductBreakdownTab, string][]
                      ).map(([key, lbl]) => {
                        const active = productTab === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setProductTab(key)}
                            className={`spark-hub-tab whitespace-nowrap shrink-0 ${active ? "is-active" : ""}`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {productTab === "skus" ? (
                    <Suspense
                      fallback={
                        <div
                          className="min-h-[240px] spark-skeleton-bar rounded-[12px]"
                          aria-hidden="true"
                        />
                      }
                    >
                      <SamplesByProduct
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                      />
                    </Suspense>
                  ) : (
                    <ErrorBoundary
                      key={`funnel-tab|${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
                      fallback={null}
                    >
                      <Suspense
                        fallback={
                          <div
                            className="min-h-[240px] rounded-lg spark-skeleton-bar"
                            aria-hidden="true"
                          />
                        }
                      >
                        <ProgramInsightsBand
                          tenantId={tenantId}
                          startDate={startYmd}
                          endDate={endYmd}
                          states={territoryArgs.states}
                          chains={territoryArgs.chains}
                          periodLabel={range.label}
                          band="funnel_only"
                          onCrossFilterChain={toggleCrossChain}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              </div>

              <Suspense fallback={null}>
                <ConsumersAddUpNote
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  metric={chartMetric}
                />
              </Suspense>
            </section>
          ) : null}

          {showBand("stores") && tenantId ? (
            <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
              <Suspense fallback={<PanelSkeleton label="Loading recap totals" />}>
                <RecapFieldTotalsSection
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  states={territoryArgs.states}
                  chains={territoryArgs.chains}
                />
              </Suspense>
            </DeferredReportBand>
          ) : null}

          {showBand("stores") && tenantId ? (
            <div id="report-efficiency" className="spark-print-keep">
              <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading field efficiency" />}>
                  <FieldEfficiencySection
                    tenantId={tenantId}
                    startDate={startYmd}
                    endDate={endYmd}
                    extraChains={territoryArgs.chains}
                    extraStates={territoryArgs.states}
                    periodLabel={range.label}
                  />
                </Suspense>
                <ErrorBoundary
                  key={`insights-stores|${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
                  fallback={null}
                >
                  <Suspense fallback={<PanelSkeleton label="Loading store insights" />}>
                    <ProgramInsightsBand
                      tenantId={tenantId}
                      startDate={startYmd}
                      endDate={endYmd}
                      states={territoryArgs.states}
                      chains={territoryArgs.chains}
                      periodLabel={range.label}
                      band="stores"
                      onCrossFilterChain={toggleCrossChain}
                    />
                  </Suspense>
                </ErrorBoundary>
              </DeferredReportBand>
            </div>
          ) : null}

          {showBand("stores") && tenantId ? (
            <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
              <Suspense fallback={<PanelSkeleton label="Loading repeat-store analysis" />}>
                <CohortAndRepeatSection
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  extraChains={territoryArgs.chains}
                  extraStates={territoryArgs.states}
                  onCrossFilterChain={toggleCrossChain}
                  onCrossFilterState={toggleCrossState}
                  onOpenProofPack={(packScope) => {
                    setBuyerPackScope(packScope);
                    setBuyerPackOpen(true);
                  }}
                />
              </Suspense>
            </DeferredReportBand>
          ) : null}

          {showBand("stores") && tenantId ? (
            <div id="report-markets" className="spark-print-keep">
              <h3 className="display font-bold mb-3" style={{ letterSpacing: "-0.02em" }}>
                Where we activated
              </h3>
              <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading the map" />}>
                  <TenantGeoHeatmap
                    tenantId={tenantId}
                    startDate={startYmd}
                    endDate={endYmd}
                    states={territoryArgs.states}
                    chains={territoryArgs.chains}
                    rangeLabel={range.label}
                    selectedState={crossState || null}
                    onStateSelect={toggleCrossState}
                    onClearState={() => startTransition(() => setCrossState(""))}
                  />
                </Suspense>
              </DeferredReportBand>
            </div>
          ) : null}

          {showBand("shelf") && tenantId ? (
            <section className="spark-card p-5 sm:p-6 spark-print-keep space-y-6" id="report-themes">
              <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
                <Suspense
                  fallback={
                    <div
                      className="min-h-[180px] spark-skeleton-bar rounded-[12px]"
                      aria-hidden="true"
                    />
                  }
                >
                  <FeedbackThemes tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                </Suspense>
                <div
                  className="pt-5 border-t border-spark-hairline"
                >
                  <Suspense
                    fallback={
                      <div
                        className="min-h-[220px] rounded-lg spark-skeleton-bar"
                        aria-hidden="true"
                      />
                    }
                  >
                    <VoiceIntelligencePanel
                      tenantId={tenantId}
                      startDate={startYmd}
                      endDate={endYmd}
                      scope={territoryScope}
                      compact
                    />
                  </Suspense>
                </div>
              </DeferredReportBand>
            </section>
          ) : null}
          {/* Shared Recap Decks (renders nothing when none are published) */}
          {showBand("photos") ? (
            <div className="print:hidden">
              <Suspense fallback={null}>
                <RecapDecksCard
                  tenantId={tenantId ? String(tenantId) : null}
                  staffView={isStaffView}
                />
              </Suspense>
            </div>
          ) : null}
          {showBand("photos") ? (
            <DeferredReportBand
              resetKey={bandResetKey}
              forceMount={forceMountBands || printing}
              minHeight={260}
              anchorId="report-photos"
            >
              <Suspense fallback={<ReportPhotoGridSkeleton />}>
                <FieldPhotos
                  view={photosView}
                  onViewChange={setPhotosView}
                  states={territoryArgs.states}
                  chains={territoryArgs.chains}
                />
              </Suspense>
            </DeferredReportBand>
          ) : null}
          {/* Move 4: Borderless 2-up analytical grid on #FAF9F5 canvas */}
          {showBand("shelf") && tenantId ? (
            <div
              className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-5 border-t border-spark-hairline spark-print-keep"
              id="report-competitors"
            >
              <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
                <section className="min-w-0">
                  <Suspense fallback={<PanelSkeleton label="Loading competitor mentions" />}>
                    <CompetitorMentions tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                  </Suspense>
                </section>
                <section className="min-w-0">
                  <Suspense fallback={<PanelSkeleton label="Loading regional product demand" />}>
                    <ProductRegions tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                  </Suspense>
                </section>
              </DeferredReportBand>
            </div>
          ) : null}
          {showBand("shelf") && tenantId ? (
            <div id="report-shelf" className="spark-print-keep">
              <DeferredReportBand resetKey={bandResetKey} forceMount={forceMountBands || printing} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading shelf summary" />}>
                  <OnShelfSummary tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                </Suspense>
                <ErrorBoundary
                  key={`insights-shelf|${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
                  fallback={null}
                >
                  <Suspense fallback={<PanelSkeleton label="Loading shelf insights" />}>
                    <ProgramInsightsBand
                      tenantId={tenantId}
                      startDate={startYmd}
                      endDate={endYmd}
                      states={territoryArgs.states}
                      chains={territoryArgs.chains}
                      periodLabel={range.label}
                      band="shelf"
                      onCrossFilterChain={toggleCrossChain}
                    />
                  </Suspense>
                </ErrorBoundary>
              </DeferredReportBand>
            </div>
          ) : null}
          </div>
        </div>

        {/* Docked Share & Schedule studio drawer */}
        {shareSheetOpen || shareSheetMounted ? (
          <Suspense fallback={null}>
            <SparkSheet
              open={shareSheetOpen}
              onOpenChange={openShareSheet}
              side="right"
              eyebrow={`Reports · ${brandTitle}`}
              title="Share & monthly schedule"
            >
              <div className="space-y-5">
                <ShareReadinessGuardrail
                  open={shareSheetOpen}
                  tenantId={tenantId ? String(tenantId) : null}
                  startDate={startYmd}
                  endDate={endYmd}
                  states={territoryArgs.states}
                  chains={territoryArgs.chains}
                  isClient={isClient}
                  fallbackDemosCount={
                    loadedConsumers?.recaps ?? m.totalEvents ?? null
                  }
                  preloadedBreakdown={loadedConsumers}
                  canWidenTo90d={rangeKey !== "90"}
                  onWidenTo90d={() => {
                    setSharedPeriod("90d");
                    startTransition(() => setRangeKey("90"));
                  }}
                  onNavigateAway={() => openShareSheet(false)}
                />

                <Suspense fallback={<PanelSkeleton label="Loading share link" />}>
                  <ProgramShareControl tenantId={tenantId || null} />
                </Suspense>

                {tenantId ? (
                  <ErrorBoundary
                    key={`exec-snapshot|${tenantId}`}
                    fallback={null}
                  >
                    <Suspense fallback={<PanelSkeleton label="Loading monthly snapshot" />}>
                      <ExecutiveSnapshotCard tenantId={tenantId} embeddedInSheet />
                    </Suspense>
                  </ErrorBoundary>
                ) : null}

                <div
                  className="rounded-xl p-4 space-y-2 bg-spark-surface-2 border border-spark-border"
                >
                  <p className="text-xs font-semibold m-0 text-spark-text">
                    Live Google Sheets sync &amp; Excel Data Pack
                  </p>
                  <p className="text-xs m-0 text-spark-meta">
                    Sync to Google Sheets, Excel, or BI feeds.
                  </p>
                  <Link
                    to="/ai-connector#data-sync"
                    onClick={() => openShareSheet(false)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold no-underline hover:underline"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    <span>Open Data Sync &amp; BI Feeds</span>
                    <ArrowRight size={12.5} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </SparkSheet>
          </Suspense>
        ) : null}

        {buyerPackOpen ? (
          <Suspense fallback={null}>
            <BuyerProofPackSheet
              open={buyerPackOpen}
              onOpenChange={(nextOpen) => {
                setBuyerPackOpen(nextOpen);
                if (!nextOpen) setBuyerPackScope(null);
              }}
              tenantId={tenantId ? String(tenantId) : null}
              brandName={brandTitle}
              initialStartDate={startYmd}
              initialEndDate={endYmd}
              initialRetailer={buyerPackScope?.retailer || crossChain || ""}
              initialMarket={buyerPackScope?.market || crossState || ""}
            />
          </Suspense>
        ) : null}
        </TerritoryScopeOverrideProvider>
      </ReportsRangeContext.Provider>
  );
}

export default function SparkReports() {
  return (
    <Layout>
      <ProgramReportBody />
    </Layout>
  );
}
