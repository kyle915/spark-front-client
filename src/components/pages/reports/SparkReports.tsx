import type { ProgramBriefRequest } from "./ProgramBriefCard";
import { ReportSectionNav } from "./ReportSectionNav";
import useStickyState from "@/hooks/useStickyState";
import { ReportsBestPhotosQuery } from "@/api/queries/ReportsBestPhotosQuery";
import type { ReportsBestPhotosQuery as ReportsBestPhotosQueryType } from "@api/queries/__generated__/ReportsBestPhotosQuery.graphql";
import { TenantPhotoGalleryQuery } from "@/api/queries/TenantPhotoGalleryQuery";
import type { TenantPhotoGalleryQuery as TenantPhotoGalleryQueryType } from "@api/queries/__generated__/TenantPhotoGalleryQuery.graphql";
import {
  onePhotoPerStop,
  photoCount,
  reportPhoto,
  type FieldPhotoView,
  type ReportPhoto,
} from "./fieldPhotos";
import { conversionFigure } from "./conversionTile";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { EmptySection } from "@/shared/EmptySection";
import { NO_PHOTOS_LINE } from "@/shared/emptyLine";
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
  MoreHorizontal,
  Printer,
  Lock,
  Share2,
  X,
} from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { openFoldAt, useFoldNumber, useFoldsOnPhone } from "@/shared/foldOnPhone";
import { SectionFinding } from "./SectionFinding";
import { weekFinding } from "./sectionFindings";
import { PhoneFold } from "@/shared/PhoneFold";
import { chainLabel } from "@/shared/chainNames";
import { PrintNote } from "@/shared/PrintNote";
import { StillLoading } from "@/shared/StillLoading";
import { usePrintEverything } from "@/shared/usePrintEverything";
import {
  buildReportsUrlParams,
  parseReportsUrlParams,
  sectionForLens,
  type ReportPhotosMode,
} from "./reportsUrlState";
import {
  buildReportsKeyTakeawaysBullets,
  buildReportsRange,
  fmtNum,
  HERO_OVERLAY_OPTIONS,
  HERO_PRIMARY_SERIES,
  isoWeekKey,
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
import { KpiExplainTrigger, type KpiExplainPeriod } from "@/components/ai/KpiExplanation";
import { useAuthStore } from "@/store/authStore";
import {
  normalizeSharedPeriod,
  periodToScorecardRangeKey,
  useReportingPeriodStore,
  type ReportingDates,
} from "@/store/reportingPeriodStore";
import {
  TerritoryScopeOverrideProvider,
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
  formatFriendlyDateRange,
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
      <CanEdit>
      <RebookTopStoresBar
        storeNames={storeNames}
        storeKeys={storeKeysByLabel(breakdown?.byStore ?? [])}
        noun="top stores"
      />
      </CanEdit>
    </div>
  );
};
import { computeWeeklyScrubReadout } from "@/components/charts/weeklyScrubMath";
import { weekCoverage } from "@/components/charts/weekCoverage";
import { weekLabel } from "@/components/charts/weeklyStageSeries";
import { PART_WEEK_KEY } from "@/components/charts/weeklyPlotBars";
import { mergeSameLabel, rankRows, sharePercent } from "@/lib/chartRows";
import { foldToOther } from "@/lib/sparkChart";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import { SparkMark } from "@/recap/SparkMark";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { useConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import {
  KpiDeltaBadge,
  StudioKpiSkeleton,
} from "@/motion/StudioKpiCard";
import { FIELD_PHOTO_PAGE, leadLastToEnd } from "@/utils/fieldPhoto";
import { ofSampled } from "@/lib/consumerBreakdown";
import {
  changeBadge,
  hiddenChangeNote,
  percentChange,
  pointChange,
  type PeriodChange,
} from "@/lib/periodDelta";
import {
  BRAND_AWARENESS_TIP,
  CONVERSION_TIP,
  EVENTS_TIP,
  PURCHASE_INTENT_TIP,
  approvedRecapsLabel,
  countedForConversion,
  soldOfCounted,
} from "@/lib/resultLabels";
import { TenantConversionKpisQuery } from "@/api/queries/TenantConversionKpisQuery";
import type { TenantConversionKpisQuery as TenantConversionKpisQueryType } from "@api/queries/__generated__/TenantConversionKpisQuery.graphql";
import {
  buildProgramExecutiveBrief,
  buildProgramReportCsv,
  computePriorDateWindow,
  type ReportChartMetric,
} from "./programReportHelpers";
import { DashChapter } from "./DashChapter";
import { DeferredReportBand } from "./DeferredReportBand";
import { CanEdit } from "@/shared/ViewOnly";
import { useViewOnly } from "@/hooks/useViewOnly";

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
const ReportPhotoGrid = lazy(() => import("./ReportPhotoGrid"));
const OnShelfSummary = lazy(() => import("@/components/charts/OnShelfSummary"));
const MonthHighlight = lazy(() => import("@/components/explain/MonthHighlight"));
const ProgramBriefCard = lazy(() => import("./ProgramBriefCard"));
const ExecutiveInsightsStrip = lazy(
  () => import("@/components/insights/ExecutiveInsightsStrip"),
);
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

/** Section a URL hash points at. Repeat-store links share the cohort section. */
const sectionForHash = () => {
  if (typeof window === "undefined") return null;
  const id = window.location.hash.replace(/^#/, "").toLowerCase();
  const target =
    id === "report-repeat"
      ? "report-cohorts"
      : id === "report" || id === "program-report" || id === "program_report"
        ? "report-velocity"
        : id;
  return REPORT_SECTIONS.find((sec) => sec.id === target) ?? null;
};

const RankedBars: React.FC<{
  label: string;
  rows: ReadonlyArray<{ label: string; value: number }>;
}> = ({ label, rows }) => (
  <Suspense
    fallback={
      <div
        className="h-full w-full min-h-[160px] spark-skeleton-bar rounded-md"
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
  partWeeks: boolean[];
  current: number;
  hoveredIndex: number | null;
  selectedIndex?: number | null;
  onHoverIndex: (idx: number | null) => void;
  onSelectWeek?: (idx: number, label: string, value: number) => void;
  attachBarRef: (instance: ChartJS<"bar", number[], string> | null | undefined) => void;
}> = ({
  labels,
  values,
  partWeeks,
  current,
  hoveredIndex,
  selectedIndex = null,
  onHoverIndex,
  onSelectWeek,
  attachBarRef,
}) => {
  if (values.every((v) => v === 0)) {
    return <p className="spark-section-line">No requests came in during these dates.</p>;
  }
  return (
    <Suspense
      fallback={
        <div
          className="h-full w-full min-h-[200px] spark-skeleton-bar rounded-md"
          aria-hidden="true"
        />
      }
    >
      <LazyEventsPerWeekBar
        labels={labels}
        values={values}
        partWeeks={partWeeks}
        current={current}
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

  const { keys, labels, values, partWeeks, current } = useMemo(() => {
    const buckets = weekBuckets(range);
    const idxByKey = new Map(buckets.map((b, i) => [b.key, i]));

    for (const dayRow of rollup.byDay) {
      const d = parseYmd(dayRow.date);
      if (!d || dayRow.count <= 0) continue;
      const key = isoWeekKey(d);
      const idx = idxByKey.get(key);
      if (idx !== undefined) buckets[idx].count += dayRow.count;
    }
    const [from, to] = [ymdLocal(range.start), ymdLocal(range.end)];
    return {
      keys: buckets.map((b) => b.key),
      labels: buckets.map((b) => b.label),
      values: buckets.map((b) => b.count),
      partWeeks: buckets.map((b) => weekCoverage(b.key, from, to).partial),
      current: buckets.findIndex((b) => weekLabel(b.key) === "This week"),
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

  const requests = values.reduce((sum, count) => sum + count, 0);
  useFoldNumber(
    requests > 0
      ? `${requests.toLocaleString("en-US")} ${requests === 1 ? "request" : "requests"}`
      : null,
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
      subtitle="Counted on the day each request came in, not the day of its event."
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
                  Events that week →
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
      fit={!hasRequests}
      finding={weekFinding(labels, values)}
      foot={
        values.some((v, i) => v > 0 && partWeeks[i]) ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block w-3 h-3 rounded-[2px] shrink-0"
              style={PART_WEEK_KEY}
            />
            Striped bars cover part of a week.
          </>
        ) : null
      }
    >
      <EventsPerWeekChart
        labels={labels}
        values={values}
        partWeeks={partWeeks}
        current={current}
        hoveredIndex={hoveredIndex}
        selectedIndex={selectedIndex}
        onHoverIndex={setHoveredIndexSafe}
        onSelectWeek={handleSelectWeek}
        attachBarRef={attachBarRef}
      />
    </ChartCard>
  );
};

const useActivationMix = () => {
  const rollup = useReportsRequestsRollup();
  return useMemo(() => {
    const rows = rollup.byRequestType
      .filter((r) => r.count > 0)
      .map((r) => ({
        label: r.name === "Unspecified" ? "Other" : r.name,
        value: r.count,
      }));
    return rankRows(mergeSameLabel(foldToOther(rows, 7)));
  }, [rollup.byRequestType]);
};

const activationMixLine = (mix: ReadonlyArray<{ label: string; value: number }>): string | null => {
  if (mix.length < 2) return null;
  const total = mix.reduce((sum, r) => sum + r.value, 0);
  return `${mix[0].label} is ${sharePercent(mix[0].value, total)}% of ${total.toLocaleString()} requests.`;
};

const ActivationMixChart: React.FC = () => {
  const mix = useActivationMix();
  const total = mix.reduce((sum, r) => sum + r.value, 0);
  useFoldNumber(
    mix.length > 0 ? `${sharePercent(mix[0].value, total)}% ${mix[0].label}` : null,
  );

  if (mix.length === 0) {
    return <p className="spark-section-line">No requests came in during these dates.</p>;
  }
  if (mix.length === 1) {
    return (
      <div className="flex flex-col gap-1">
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
    <div className="relative h-full">
      <RankedBars label="Requests" rows={mix} />
    </div>
  );
};

const PhotosCard: React.FC<{
  tabs?: React.ReactNode;
  /** Said beside the title when there are no tabs to say it. */
  count: number;
  children: React.ReactNode;
}> = ({ tabs, count, children }) => (
  <div className="spark-card p-5 sm:p-6 spark-print-keep" id="report-photos">
    <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
      <h2 className="spark-section-title">Photos</h2>
      {tabs ?? <span className="text-xs tab-num text-spark-meta">{photoCount(count)}</span>}
    </div>
    {children}
  </div>
);

type AllPhotosArgs = {
  tenantId: string;
  startDate: string;
  endDate: string;
  territory: { states?: string[]; chains?: string[] };
};

/** The same question as the dashboard's row of recent photos, so one answer serves both. */
const useAllPhotos = (
  { tenantId, startDate, endDate, territory }: AllPhotosArgs,
  fetchPolicy: "store-or-network" | "store-only",
) =>
  useLazyLoadQuery<TenantPhotoGalleryQueryType>(
    TenantPhotoGalleryQuery,
    {
      tenantId,
      startDate,
      endDate,
      picksOnly: false,
      first: FIELD_PHOTO_PAGE,
      offset: 0,
      ...territory,
    },
    { fetchPolicy },
  );

const AllFieldPhotos: React.FC<
  AllPhotosArgs & {
    /** Picked photos, for the ones older than the newest that `photos` holds. */
    extra: ReadonlyArray<ReportPhoto>;
    tabs?: React.ReactNode;
  }
> = ({ extra, tabs, ...args }) => {
  const { photos: rows, total } = useAllPhotos(args, "store-or-network").tenantPhotoGallery;
  const photos = useMemo(() => {
    const newest = leadLastToEnd(rows).map(reportPhoto);
    if (total <= newest.length) return newest;
    const seen = new Set(newest.map((photo) => photo.id));
    return [...newest, ...extra.filter((photo) => !seen.has(photo.id))];
  }, [rows, total, extra]);
  if (photos.length === 0) {
    return (
      <EmptySection title="Photos" id="report-photos">
        {NO_PHOTOS_LINE}
      </EmptySection>
    );
  }
  return (
    <PhotosCard tabs={tabs} count={total}>
      <ReportPhotoGrid photos={photos} total={total} />
    </PhotosCard>
  );
};

/** How many photos there are in all, once something on the page has read it. Never asks for it. */
const useKnownPhotoTotal = (args: AllPhotosArgs): number | undefined => {
  const data = useAllPhotos(args, "store-only");
  return (data as Partial<typeof data> | null)?.tenantPhotoGallery?.total;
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
    const split = onePhotoPerStop(best?.tenantPhotoGallery?.photos ?? []);
    return { best: split.best.map(reportPhoto), rest: split.rest.map(reportPhoto) };
  }, [best]);
  const allPicked = useMemo(() => [...picked.best, ...picked.rest], [picked]);
  const allArgs = {
    tenantId: String(tenantId ?? ""),
    startDate: startStr,
    endDate: endStr,
    territory: territoryArgs,
  };
  const total = useKnownPhotoTotal(allArgs);
  if (!tenantId) return null;
  const hasBest = picked.best.length > 0;
  const tabs = hasBest ? (
    <LeafTabs
      size="sm"
      ariaLabel="Which photos to show"
      className="print:hidden"
      value={view}
      onChange={setView}
      options={[
        { key: "best", label: "Best photos", count: picked.best.length },
        { key: "all", label: "All photos", count: total },
      ]}
    />
  ) : null;
  if (hasBest && view !== "all") {
    return (
      <PhotosCard tabs={tabs} count={picked.best.length}>
        <ReportPhotoGrid photos={picked.best} />
      </PhotosCard>
    );
  }
  return (
    <Suspense fallback={<ReportPhotoGridSkeleton />}>
      <AllFieldPhotos {...allArgs} extra={allPicked} tabs={tabs} />
    </Suspense>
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
      <div className="skeleton-block h-[220px] sm:h-[240px] w-full rounded-md" />
    </div>
    <div className="spark-card p-5 sm:p-6 space-y-3">
      <div className="skeleton-block h-4 w-32" />
      <div className="skeleton-block h-3 w-44" />
      <div className="skeleton-block h-[220px] sm:h-[240px] w-full rounded-md" />
    </div>
  </div>
);

const ReportPhotoGridSkeleton: React.FC = () => (
  <div
    className="spark-card p-5 sm:p-6"
    aria-busy="true"
    aria-label="Loading field photos"
  >
    <div className="skeleton-block mb-4 h-7 w-44" />
    <ul className="spark-photo-grid">
      {Array.from({ length: 12 }, (_, i) => (
        <li key={i}>
          <span className="spark-photo-frame skeleton-block" />
        </li>
      ))}
    </ul>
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
        <div className="skeleton-block h-8 w-32 rounded-md" />
        <div className="skeleton-block h-8 w-28 rounded-md" />
      </div>
    </div>
    <section className="spark-card p-5 sm:p-6 space-y-5">
      <div className="space-y-1.5">
        <div className="skeleton-block h-5 w-52 rounded" />
        <div className="skeleton-block h-3 w-40 rounded" />
      </div>
      <div className="rounded-md p-4 sm:p-5 bg-spark-surface-2 border border-spark-hairline">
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
        <div className="skeleton-block h-[248px] w-full rounded-md" />
      </div>
    </section>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {[0, 1].map((idx) => (
        <div key={idx} className="spark-card p-5 sm:p-6 space-y-3.5">
          <div className="skeleton-block h-7 w-48 rounded-full" />
          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="skeleton-block h-8 w-full rounded-md" />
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
  /** As tall as what is in it, for a card that holds a figure or a line and no chart. */
  fit?: boolean;
  finding?: string | null;
  /** What the reader needs to read the bars. */
  foot?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, headline, onPlotMouseLeave, fit, finding, foot, children }) => (
  <div className="spark-card p-5 sm:p-6 spark-print-keep">
    <h2 className="spark-section-title" data-fold-title>{title}</h2>
    <SectionFinding text={finding} />
    <p className="spark-section-note mb-3">{subtitle}</p>
    {headline ? <div className="mb-3">{headline}</div> : null}
    <div
      className={fit ? "relative" : "relative h-[180px] sm:h-[240px] md:h-[260px]"}
      onMouseLeave={onPlotMouseLeave}
    >
      <Suspense
        fallback={
          <div className="grid place-items-center h-full text-xs text-spark-meta">Loading…</div>
        }
      >
        {children}
      </Suspense>
    </div>
    {foot ? (
      <p className="mt-2 mb-0 flex items-center gap-2 text-xs text-spark-secondary">{foot}</p>
    ) : null}
  </div>
);

const RequestChartsRow: React.FC = () => {
  const rollup = useReportsRequestsRollup();
  const mix = useActivationMix();
  if (rollup.totalCount <= 0) return null;
  const types = rollup.byRequestType.filter((r) => r.count > 0).length;
  return (
    <div className="phone-fold-group grid lg:grid-cols-3 gap-5 items-start">
      <PhoneFold title="Requests per week" note="Requests, week by week" eager className="lg:col-span-2">
        <RequestsPerWeekCard />
      </PhoneFold>
      <PhoneFold title="Activation mix" note="Requests by activation type" eager>
        <ChartCard
          title="Activation mix"
          subtitle="The same requests, by type."
          fit={types < 2}
          finding={activationMixLine(mix)}
        >
          <ActivationMixChart />
        </ChartCard>
      </PhoneFold>
    </div>
  );
};

/* ───────────────────────── summary ───────────────────────── */

const DeltaPill: React.FC<{ change: PeriodChange | null | undefined }> = ({
  change,
}) => {
  const badge = change ? changeBadge(change) : null;
  if (!badge) return null;
  // The comparison window is named once in the summary header.
  return (
    <div className="mt-1.5">
      <KpiDeltaBadge {...badge} />
    </div>
  );
};

const SummaryItem: React.FC<{
  label: string;
  figure: React.ReactNode;
  delta?: PeriodChange | null;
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
    <dt className="col-start-1 row-start-1 text-xs font-medium leading-tight text-spark-secondary min-h-[20px] flex items-center">
      {label}
    </dt>
    <dd
      className={
        tier === "headline"
          ? "col-span-2 row-start-2 display tab-num m-0 mt-2 text-4xl sm:text-[44px] font-semibold truncate leading-none text-spark-text tracking-[-0.035em]"
          : "col-span-2 row-start-2 display tab-num m-0 mt-1.5 text-2xl sm:text-3xl font-semibold truncate leading-none text-spark-text tracking-[-0.03em]"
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
        <DeltaPill change={delta} />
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
  conversionBase?: number | null;
  eventsRun?: number | null;
  intent?: ReturnType<typeof ofSampled>;
  awareness?: ReturnType<typeof ofSampled>;
  consumersChange?: PeriodChange | null;
  soldChange?: PeriodChange | null;
  conversionChange?: PeriodChange | null;
  eventsChange?: PeriodChange | null;
}

export const ReportsKeyTakeaways: React.FC<ReportsKeyTakeawaysProps> = ({
  rangeLabel,
  ...figures
}) => {
  const bullets = buildReportsKeyTakeawaysBullets(figures);

  if (bullets.length === 0) return null;

  return (
    <section
      data-testid="reports-key-takeaways"
      aria-label="Key takeaways"
      className="spark-card p-5 sm:p-6 spark-print-keep"
    >
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="spark-section-title">Key takeaways</h2>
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
  currentRecaps: number;
  priorStartDate: string;
  priorEndDate: string;
  priorLabel: string;
  onChange?: (change: PeriodChange) => void;
}> = ({
  tenantId,
  currentTotal,
  currentRecaps,
  priorStartDate,
  priorEndDate,
  priorLabel,
  onChange,
}) => {
  const prior = useConsumerBreakdown(tenantId, priorStartDate, priorEndDate);
  const change = useMemo(
    () =>
      percentChange({
        current: currentTotal,
        previous: prior?.total,
        currentCount: currentRecaps,
        previousCount: prior?.approvedRecaps ?? prior?.recaps ?? 0,
        priorLabel,
      }),
    [currentTotal, currentRecaps, prior, priorLabel],
  );
  useEffect(() => {
    onChange?.(change);
  }, [change, onChange]);
  return <DeltaPill change={change} />;
};

const ConsumersSummary: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  everyRecap: number | null | undefined;
  channelSplitTotalRecaps?: number | null;
  comparePrior: boolean;
  explainPeriod: KpiExplainPeriod;
  onLoaded?: (payload: { total: number; approvedRecaps: number }) => void;
  onPriorChange?: (change: PeriodChange) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  everyRecap,
  channelSplitTotalRecaps,
  comparePrior,
  explainPeriod,
  onLoaded,
  onPriorChange,
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const { isAdmin } = useSparkRole();
  const approvedRecaps = Math.max(
    breakdown?.recaps ?? 0,
    breakdown?.approvedRecaps ?? channelSplitTotalRecaps ?? 0,
  );
  useEffect(() => {
    if (!breakdown) return;
    onLoaded?.({ total: breakdown.total, approvedRecaps });
  }, [breakdown, approvedRecaps, onLoaded]);
  if (!breakdown) return <ConsumersUnavailable />;
  const waiting =
    isAdmin && typeof everyRecap === "number" && everyRecap > breakdown.total
      ? everyRecap
      : null;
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
            period={explainPeriod}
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
              currentRecaps={approvedRecaps}
              priorStartDate={priorWin.startDate}
              priorEndDate={priorWin.endDate}
              priorLabel={priorWin.longLabel}
              onChange={onPriorChange}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <dd className="m-0 mt-1.5 text-xs text-spark-meta">
        {approvedRecaps > breakdown.recaps
          ? `from ${breakdown.recaps.toLocaleString()} of ${approvedRecapsLabel(approvedRecaps)}`
          : approvedRecapsLabel(approvedRecaps)}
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

/** Units sold and conversion, each against the period before. */
const conversionChanges = (
  kpis:
    | TenantConversionKpisQueryType["response"]["tenantConversionKpis"]
    | undefined,
): { soldChange: PeriodChange | null; conversionChange: PeriodChange | null } => {
  if (!kpis) return { soldChange: null, conversionChange: null };
  const counts = {
    currentCount: kpis.recaps,
    previousCount: kpis.previousRecaps,
    priorLabel: kpis.previousLabel?.trim() || undefined,
  };
  return {
    soldChange: percentChange({
      current: kpis.sold,
      previous: kpis.previousSold,
      ...counts,
    }),
    conversionChange: pointChange({
      current: kpis.pct,
      previous: kpis.previousPct,
      currentBase: kpis.engagements,
      previousBase: kpis.previousEngagements,
      ...counts,
    }),
  };
};

const PeriodUnitsSoldHeadline: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  comparePrior: boolean;
  explainPeriod: KpiExplainPeriod;
  onLoaded?: (payload: {
    sold: number;
    soldChange: PeriodChange | null;
    conversionPct: number | null;
    conversionBase: number;
    conversionFigure: string;
    conversionChange: PeriodChange | null;
  }) => void;
}> = ({ tenantId, startDate, endDate, comparePrior, explainPeriod, onLoaded }) => {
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
  const { soldChange, conversionChange } = useMemo(
    () => conversionChanges(comparePrior ? kpis : undefined),
    [comparePrior, kpis],
  );
  const convFigure = useMemo(
    () => conversionFigure(sold, sampled, pct),
    [sold, sampled, pct],
  );
  useEffect(() => {
    onLoaded?.({
      sold,
      soldChange,
      conversionPct: pct,
      conversionBase: sampled,
      conversionFigure: convFigure,
      conversionChange,
    });
  }, [sold, soldChange, pct, sampled, convFigure, conversionChange, onLoaded]);
  return (
    <SummaryItem
      tier="headline"
      label="Units sold"
      figure={sold > 0 ? sold.toLocaleString() : "—"}
      delta={soldChange}
      note={sold > 0 ? "retail and on-premise recaps" : "No units sold recorded in approved recaps"}
      infoTip="Retail and on-premise units sold across approved recaps in this window (excludes Event Activations)."
      explainSlot={
        <KpiExplainTrigger
          tenantId={tenantId}
          metric="products_sold"
          period={explainPeriod}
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
}> = ({ tenantId, startDate, endDate, comparePrior }) => {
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
  const { conversionChange } = conversionChanges(comparePrior ? kpis : undefined);
  return (
    <SummaryItem
      tier="supporting"
      label="Conversion"
      figure={figure}
      delta={conversionChange}
      note={
        soldOfCounted(sold, sampled) ??
        "No units sold recorded in approved recaps"
      }
      infoTip={CONVERSION_TIP}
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
  preloadedBreakdown?: { approvedRecaps: number } | null;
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
    preloadedBreakdown?.approvedRecaps ?? null;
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
        const bdRecaps = res.data?.tenantConsumerBreakdown?.approvedRecaps;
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
              Only {approvedRecapsLabel(effectiveDemos)} in this window. Consider widening to 90d before sharing externally.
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
  pagePrinting: boolean;
  pageLoadAll: boolean;
  allPhotosAsked: number;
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
  fixedWindow,
  printing = false,
  loadAll = false,
  allPhotosAsked = 0,
}: {
  /** Renders the sections alone, under a page that has its own headline and dates. */
  embedded?: boolean;
  /** The parent page's dates, used as they are. */
  fixedWindow?: { label: string; startDate: string; endDate: string };
  /** Preserves the parent dashboard's selected reporting period (30d / 90d / ytd) when embedded. */
  initialRange?: SharedReportHorizon;
  /** The page above is being printed. */
  printing?: boolean;
  /** Load the sections further down now, before they are reached. */
  loadAll?: boolean;
  /** Goes up each time the page above wants every photo shown. */
  allPhotosAsked?: number;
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
  // Dates picked on the dashboard open here as they are. An address that names its own dates wins.
  const [carriedDates, setCarriedDates] = useState<ReportingDates | null>(() =>
    embedded ||
    mappedInitialRange ||
    initialUrlPatch.range ||
    initialUrlPatch.from ||
    initialUrlPatch.to
      ? null
      : useReportingPeriodStore.getState().dates,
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
    if (carriedDates) return "custom";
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
  const [savedFrom, setSavedFrom] = useStickyState<string>(
    `${stickyKey}/from`,
    initialUrlPatch.from ?? "",
    isYmd,
  );
  const [savedTo, setSavedTo] = useStickyState<string>(
    `${stickyKey}/to`,
    initialUrlPatch.to ?? "",
    isYmd,
  );
  const customFrom = carriedDates?.startDate ?? savedFrom;
  const customTo = carriedDates?.endDate ?? savedTo;
  // Changing one end keeps the other, and from then on these are the dates this page remembers.
  // A ref, because both ends are often set in one go and the second must not undo the first.
  const carriedRef = useRef(carriedDates);
  const keepCarriedDates = useCallback(() => {
    const dates = carriedRef.current;
    if (!dates) return;
    carriedRef.current = null;
    setCarriedDates(null);
    setSavedFrom(dates.startDate);
    setSavedTo(dates.endDate);
  }, [setSavedFrom, setSavedTo]);
  const setCustomFrom = useCallback(
    (next: string) => {
      keepCarriedDates();
      setSavedFrom(next);
    },
    [keepCarriedDates, setSavedFrom],
  );
  const setCustomTo = useCallback(
    (next: string) => {
      keepCarriedDates();
      setSavedTo(next);
    },
    [keepCarriedDates, setSavedTo],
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
    () =>
      fixedWindow
        ? {
            label: fixedWindow.label,
            start: new Date(`${fixedWindow.startDate}T00:00:00`),
            end: new Date(`${fixedWindow.endDate}T00:00:00`),
          }
        : buildReportsRange(rangeKey, customFrom, customTo),
    [fixedWindow, rangeKey, customFrom, customTo],
  );
  const customIncomplete =
    !fixedWindow && rangeKey === "custom" && range.label.startsWith("Last ");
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
      pagePrinting={printing}
      pageLoadAll={loadAll}
      allPhotosAsked={allPhotosAsked}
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
  pagePrinting,
  pageLoadAll,
  allPhotosAsked,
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
  const [answeredAllPhotos, setAnsweredAllPhotos] = useState(0);
  if (allPhotosAsked !== answeredAllPhotos) {
    setAnsweredAllPhotos(allPhotosAsked);
    setPhotosView("all");
  }
  const [forceMountBands, setForceMountBands] = useState(false);
  const bandResetKey = `${startYmd}|${endYmd}|${crossChain}|${crossState}`;
  const foldsOnPhone = useFoldsOnPhone();
  const reportRootRef = useRef<HTMLDivElement | null>(null);
  // Inside the dashboard, the page prints itself and says when.
  const ownPrint = usePrintEverything(reportRootRef, !embedded);
  const printing = embedded ? pagePrinting : ownPrint.printing;
  const mountBands = forceMountBands || (embedded ? pageLoadAll : ownPrint.loadAll);
  const [briefRequest, setBriefRequest] = useState<ProgramBriefRequest | null>(null);
  const [chartMetric, setChartMetric] = useState<ReportChartMetric>("sampled");
  const [velocityKpiTab, setVelocityKpiTab] = useState<VelocityKpiTab>("sampled");
  const [overlayMetric, setOverlayMetric] = useState<WeeklyOverlayMetric>("none");
  const [accountTab, setAccountTab] = useState<AccountBreakdownTab>("stores");
  const [productTab, setProductTab] = useState<ProductBreakdownTab>("skus");
  const viewOnly = useViewOnly();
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
    crossChain,
    crossState,
    searchParams,
    setSearchParams,
  ]);

  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const rangePopoverRef = useRef<HTMLDivElement | null>(null);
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
    overlayMenuOpen,
    () => setOverlayMenuOpen(false),
    overlayMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const handleJumpToSection = useCallback(
    (sec: (typeof REPORT_SECTIONS)[number]) => {
      setForceMountBands(true);
      // Sections above the target load as it scrolls past, so aim again once they settle.
      const aim = (behavior: ScrollBehavior) =>
        document.getElementById(sec.id)?.scrollIntoView({ behavior, block: "start" });
      window.setTimeout(() => aim("smooth"), 60);
      window.setTimeout(() => aim("auto"), 1200);
    },
    [],
  );

  // A link such as #report-repeat opens on its own section.
  const hashSectionRef = useRef(
    sectionForHash() ??
      REPORT_SECTIONS.find((sec) => sec.id === sectionForLens(initialUrlPatch.lens)) ??
      null,
  );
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
    window.setTimeout(() => {
      openFoldAt(briefSlotRef.current);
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
  // Inside another page there is no chip to clear a chain or state filter with, so rows do not set one.
  const crossFilterChain = embedded ? undefined : toggleCrossChain;
  const crossFilterState = embedded ? undefined : toggleCrossState;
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
  const said = headerData.eventDashboard.performanceInsights;
  const saidBefore = headerData.priorDashboard?.performanceInsights;
  const intent = ofSampled(m.purchaseIntent, m.purchaseIntentBase, said?.willingToPurchase);
  const awareness = ofSampled(m.brandAwareness, m.brandAwarenessBase, said?.knewAboutBrand);
  const priorShortLabel = priorWin?.shortLabel ?? "prior window";
  const { eventsChange, intentChange, awarenessChange } = useMemo(() => {
    if (!comparePrior || !pm) {
      return { eventsChange: null, intentChange: null, awarenessChange: null };
    }
    // An event has at least one approved recap, so the event count is a safe
    // floor for the recaps behind these figures.
    const counts = {
      currentCount: m.totalEvents,
      previousCount: pm.totalEvents,
      priorLabel: priorWin?.longLabel,
    };
    const rateChange = (
      rate: "purchaseIntent" | "brandAwareness",
      count: "willingToPurchase" | "knewAboutBrand",
    ) => {
      const currentBase = m[`${rate}Base`];
      const previousBase = pm[`${rate}Base`];
      return pointChange({
        current: normalizeDashboardRatePct(m[rate], currentBase, said?.[count]),
        previous: normalizeDashboardRatePct(pm[rate], previousBase, saidBefore?.[count]),
        currentBase,
        previousBase,
        ...counts,
      });
    };
    return {
      eventsChange: percentChange({
        current: m.totalEvents,
        previous: pm.totalEvents,
        ...counts,
      }),
      intentChange: rateChange("purchaseIntent", "willingToPurchase"),
      awarenessChange: rateChange("brandAwareness", "knewAboutBrand"),
    };
  }, [comparePrior, m, pm, said, saidBefore, priorWin]);

  const explainPeriod = useMemo(
    () => ({ startDate: startYmd, endDate: endYmd, ...territoryArgs }),
    [startYmd, endYmd, territoryArgs],
  );

  const [showSampledBreakdown, setShowSampledBreakdown] = useState(false);
  const [loadedConsumers, setLoadedConsumers] = useState<{
    total: number;
    approvedRecaps: number;
  } | null>(null);
  const [consumersChange, setConsumersChange] = useState<PeriodChange | null>(
    null,
  );
  const [loadedConversion, setLoadedConversion] = useState<{
    sold: number;
    soldChange: PeriodChange | null;
    conversionPct: number | null;
    conversionBase: number;
    conversionFigure: string;
    conversionChange: PeriodChange | null;
  } | null>(null);
  const changeNote = comparePrior
    ? hiddenChangeNote([
        consumersChange,
        loadedConversion?.soldChange,
        loadedConversion?.conversionChange,
        eventsChange,
        intentChange,
        awarenessChange,
      ])
    : null;
  const briefSlotRef = useRef<HTMLDivElement | null>(null);
  const [briefHasContent, setBriefHasContent] = useState(false);

  const kpiWindowKey = `${tenantId ?? ""}|${startYmd}|${endYmd}|${crossChain}|${crossState}`;
  useEffect(() => {
    setLoadedConsumers(null);
    setConsumersChange(null);
    setLoadedConversion(null);
    setBriefRequest(null);
  }, [kpiWindowKey]);

  useEffect(() => {
    if (!comparePrior) {
      setConsumersChange(null);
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
  }, [tenantId, startYmd, endYmd]);

  const handleConsumersLoaded = useCallback(
    (payload: { total: number; approvedRecaps: number }) => {
      setLoadedConsumers((prev) =>
        prev &&
        prev.total === payload.total &&
        prev.approvedRecaps === payload.approvedRecaps
          ? prev
          : payload,
      );
    },
    [],
  );
  const handleConversionLoaded = useCallback(
    (payload: {
      sold: number;
      soldChange: PeriodChange | null;
      conversionPct: number | null;
      conversionBase: number;
      conversionFigure: string;
      conversionChange: PeriodChange | null;
    }) => {
      setLoadedConversion((prev) =>
        prev &&
        prev.sold === payload.sold &&
        prev.conversionPct === payload.conversionPct &&
        prev.conversionBase === payload.conversionBase &&
        prev.conversionFigure === payload.conversionFigure &&
        prev.soldChange?.explanation === payload.soldChange?.explanation &&
        prev.conversionChange?.explanation ===
          payload.conversionChange?.explanation
          ? prev
          : payload,
      );
    },
    [],
  );
  // A custom range is already named by its dates.
  const rangeWithDates =
    rangeKey === "custom" && !customIncomplete && !embedded
      ? range.label
      : `${range.label}, ${formatFriendlyDateRange(startYmd, endYmd)}`;
  const brandTitle =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || "Program";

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
      approvedRecaps: Math.max(
        breakdown?.recaps ?? 0,
        channelSplit?.totalRecaps ?? 0,
      ),
      unitsSold: convKpis?.sold ?? 0,
      conversionPct: convKpis?.pct ?? null,
      conversionBase: convKpis?.engagements ?? 0,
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
            className="px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer transition border-0"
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
          <span className="max-sm:hidden">
            {viewOnly ? "Export" : <>Export &amp; share</>}
          </span>
        </SparkGhostButton>

        <div
          role="menu"
          aria-label="More report actions"
          aria-hidden={!exportMenuOpen}
          className={`${exportMenuOpen ? "block" : "hidden"} absolute max-sm:left-0 sm:right-0 mt-1.5 w-60 rounded-md p-1.5 z-40 bg-spark-surface border border-spark-border`}
          style={{
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          {briefHasContent && !briefRequest ? null : (
            <CanEdit>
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
            </CanEdit>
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
              void ownPrint.print();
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

          <CanEdit>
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
            <span>Buyer pack: share a frozen copy</span>
          </button>
          </CanEdit>

          <CanEdit>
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
          </CanEdit>

          <div
            className="my-1 border-t border-spark-hairline sm:hidden"
          />

          {tenantId ? (
            <CanEdit>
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
            </CanEdit>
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

      <CanEdit>
      <SparkPrimaryButton
        className={embedded ? "!py-1 !px-2.5 !text-xs" : ""}
        onClick={() => {
          setBuyerPackScope(null);
          setBuyerPackOpen(true);
        }}
        disabled={!tenantId}
        title="Build a buyer pack for one chain: a share link and a PDF"
      >
        Build buyer pack
      </SparkPrimaryButton>
      </CanEdit>
    </>
  );

  const trialToSaleFunnel = tenantId ? (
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
          onCrossFilterChain={crossFilterChain}
        />
      </Suspense>
    </ErrorBoundary>
  ) : null;

  return (
      <ReportsRangeContext.Provider value={range}>
        <TerritoryScopeOverrideProvider value={reportScopeOverride}>
        {/* On its own the report is set like the dashboard, which holds it otherwise. */}
        <div
          ref={reportRootRef}
          className={`${embedded ? "space-y-6 w-full" : "spark-dash"} spark-fade-in spark-scale [&_[id^=report-]]:scroll-mt-24`}
        >
          <PrintNote text={ownPrint.printNote} />
          {/* Print-only executive masthead */}
          <header
            className="hidden print:flex items-center justify-between pb-4 mb-6"
            style={{ borderBottom: "1px solid #d1d5db" }}
          >
            <div>
              <h1 className="display text-2xl font-semibold">
                {brandTitle}
              </h1>
              <p className="text-xs font-medium mt-1" style={{ color: "#6b7280" }}>
                Program performance report · {rangeWithDates}
              </p>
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

          {/* One slim sticky bar: section links on the left, dates and saved views on the right */}
          {embedded ? null : <div
            className="spark-insights-range sticky z-20 overflow-visible print:hidden !py-2 space-y-2"
            style={SOLID_STICKY_BAR}
          >
            {isPending ? (
              <div className="spark-transition-hairline" aria-hidden="true" />
            ) : null}

            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <ReportSectionNav first={{ id: "report-kpis", label: "Results" }} className="is-quiet" />

              {/* Right: Compact filter popovers (Date range, Saved views, Section jump) */}
              <div className="flex items-center gap-2 flex-wrap">
                <div ref={rangePopoverRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOverlayMenuOpen(false);
                      setRangePopoverOpen((open) => !open);
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={rangePopoverOpen}
                    aria-label="Date range and compare prior window"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition whitespace-nowrap bg-spark-surface text-spark-text border border-spark-border"
                  >
                    <Calendar
                      size={13}
                      strokeWidth={1.9}
                      className="text-spark-meta"
                      aria-hidden
                    />
                    <span className="tab-num">{range.label}</span>
                    {comparePrior ? (
                      <span className="text-xs font-medium text-spark-secondary">vs prior</span>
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
                      className={`absolute left-0 sm:left-auto sm:right-0 mt-1.5 rounded-md p-3 z-40 bg-spark-surface border border-spark-border ${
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
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition text-left border-0 ${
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
                                    borderRadius: "var(--spark-radius-control)",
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
                                {customFrom || "Start date"} to {customTo || "End date"}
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
                  <CanEdit>
                  <button
                    type="button"
                    aria-expanded={savedViewsOpen}
                    onClick={() => setSavedViewsOpen((v) => !v)}
                    className={`max-sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap border ${
                      savedViewsOpen
                        ? "bg-spark-surface-2 text-spark-text border-spark-text"
                        : "bg-spark-surface text-spark-secondary border-spark-border"
                    }`}
                  >
                    <Bookmark size={12.5} strokeWidth={1.9} aria-hidden />
                    <span>Saved views</span>
                  </button>
                  </CanEdit>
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    <span>Filtered: {chainLabel(crossChain)}</span>
                    <button
                      type="button"
                      aria-label={`Clear ${chainLabel(crossChain)} filter`}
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold"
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
          </div>}

          {tenantId && savedViewsOpen ? (
            <div className="print:hidden">
              <Suspense fallback={<PanelSkeleton label="Loading saved views" />}>
                <CanEdit>
                <SavedViewsDigestBar
                surface="program_report"
                currentFilters={{
                  range: rangeKey === "custom" ? "custom" : `${rangeKey}d`,
                  customStart: rangeKey === "custom" ? customFrom : "",
                  customEnd: rangeKey === "custom" ? customTo : "",
                  comparePrior: comparePrior ? "1" : "",
                  photos: photosView,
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
                    setCrossChain((f.chains || "").split(",")[0]?.trim() || "");
                    setCrossState((f.states || "").split(",")[0]?.trim().toUpperCase() || "");
                  });
                }}
                defaultPlaceholder="e.g. Executive Weekly Program Summary"
              />
                </CanEdit>
              </Suspense>
            </div>
          ) : null}

          <div className={`space-y-6 ${isPending ? "spark-pending-dim" : ""}`}>
          {/* 2-tier executive performance summary directly beneath the sticky toolbar */}
          <section
            id="report-kpis"
            className="spark-card p-5 sm:p-6 spark-print-keep"
            aria-label={`Summary, ${range.label}`}
            hidden={embedded}
          >
            <div className="flex items-baseline justify-between gap-2 flex-wrap mb-4">
              <div>
                <h2 className="spark-section-title">Program performance summary</h2>
                <p className="spark-section-note tab-num">
                  {rangeWithDates}
                  {comparePrior ? ` · vs ${priorShortLabel}` : ""}
                </p>
                {changeNote ? (
                  <p className="text-xs mt-0.5 m-0 tab-num text-spark-meta">
                    {changeNote}
                  </p>
                ) : null}
              </div>
              <div className="print:hidden">
                <CopyBrandedCardButton
                  variant="compact"
                  label="Slide card"
                  card={{
                    kind: "kpi-snapshot",
                    brandName: brandTitle,
                    periodLabel: rangeWithDates,
                    comparisonLabel: comparePrior ? "Compared to prior window" : null,
                    tiles: [
                      {
                        label: "Consumers sampled",
                        value: fmtNum(loadedConsumers?.total ?? m.consumersSampled),
                        delta: comparePrior ? consumersChange?.text || null : null,
                        direction: consumersChange?.direction ?? "flat",
                        sublabel:
                          loadedConsumers && loadedConsumers.approvedRecaps > 0
                            ? approvedRecapsLabel(loadedConsumers.approvedRecaps)
                            : "from approved recaps",
                      },
                      {
                        label: "Units sold",
                        value:
                          loadedConversion && loadedConversion.sold > 0
                            ? loadedConversion.sold.toLocaleString()
                            : "—",
                        delta: loadedConversion?.soldChange?.text || null,
                        direction:
                          loadedConversion?.soldChange?.direction ?? "flat",
                        sublabel: "retail and on-premise",
                      },
                      {
                        label: "Conversion %",
                        value: loadedConversion?.conversionFigure ?? "—",
                        delta: loadedConversion?.conversionChange?.text || null,
                        direction:
                          loadedConversion?.conversionChange?.direction ?? "flat",
                        sublabel:
                          countedForConversion(
                            loadedConversion?.conversionBase,
                          ) ?? "units sold ÷ counted for conversion",
                      },
                      {
                        label: "Events run",
                        value: fmtNum(m.totalEvents),
                        delta: eventsChange?.text || null,
                        direction: eventsChange?.direction ?? "flat",
                        sublabel: "with an approved recap",
                      },
                      {
                        label: "Purchase intent",
                        value: intent ? intent.rate : "—",
                        delta: intentChange?.text || null,
                        direction: intentChange?.direction ?? "flat",
                        sublabel: intent?.basis ?? "said they'd buy",
                      },
                      {
                        label: "Brand awareness",
                        value: awareness ? awareness.rate : "—",
                        delta: awarenessChange?.text || null,
                        direction: awarenessChange?.direction ?? "flat",
                        sublabel: awareness?.basis ?? "already knew the brand",
                      },
                    ],
                  }}
                />
              </div>
            </div>

            {/* Tier 1: the two headline figures, under one line */}
            <div className="border-t border-spark-border pt-4">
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
                          explainPeriod={explainPeriod}
                          onLoaded={handleConsumersLoaded}
                          onPriorChange={setConsumersChange}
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
                            explainPeriod={explainPeriod}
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
                eventsOnlyProgram ? "lg:grid-cols-3" : "lg:grid-cols-4"
              }`}
            >
              {eventsOnlyProgram ? null : (
                <div
                  className="pr-4 pb-3.5 lg:p-0 lg:pr-5 border-spark-hairline min-w-0"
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
                          infoTip={CONVERSION_TIP}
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
                        />
                      </Suspense>
                    </ErrorBoundary>
                  ) : (
                    <SummaryItem
                      tier="supporting"
                      label="Conversion"
                      figure="—"
                      note="No units sold recorded in approved recaps"
                      infoTip={CONVERSION_TIP}
                    />
                  )}
                </div>
              )}

              <div
                className="pl-4 pb-3.5 border-l lg:p-0 lg:px-5 lg:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Events run"
                  figure={fmtNum(m.totalEvents)}
                  delta={eventsChange}
                  note={
                    channelSplit && channelSplit.totalRecaps > m.totalEvents
                      ? approvedRecapsLabel(channelSplit.totalRecaps)
                      : "each with an approved recap"
                  }
                  infoTip={EVENTS_TIP}
                  explainSlot={
                    tenantId ? (
                      <KpiExplainTrigger
                        tenantId={tenantId}
                        metric="total_engagements"
                        period={explainPeriod}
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
                className="pr-4 pt-3.5 border-t lg:p-0 lg:px-5 lg:border-t-0 lg:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Purchase intent"
                  figure={intent ? intent.rate : "—"}
                  delta={intentChange}
                  note={
                    intent
                      ? (intent.basis ?? undefined)
                      : "not recorded on these recaps"
                  }
                  infoTip={PURCHASE_INTENT_TIP}
                />
              </div>
              <div
                className="pl-4 pt-3.5 border-t border-l lg:p-0 lg:pl-5 lg:border-t-0 lg:border-l border-spark-hairline min-w-0"
              >
                <SummaryItem
                  tier="supporting"
                  label="Brand awareness"
                  figure={awareness ? awareness.rate : "—"}
                  delta={awarenessChange}
                  note={
                    awareness
                      ? (awareness.basis ?? undefined)
                      : "not recorded on these recaps"
                  }
                  infoTip={BRAND_AWARENESS_TIP}
                />
              </div>
            </dl>
            {channelSplit?.hasMultipleChannels ? (
              <ChannelComparisonStrip
                split={channelSplit}
                className="mt-4 rounded-md border border-spark-hairline"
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
                          className="min-h-[48px] spark-skeleton-bar rounded-md"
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
                          setOverlayMenuOpen((open) => !open);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={overlayMenuOpen}
                        aria-label="Second weekly chart"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap border border-spark-border ${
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
                          className="absolute right-0 mt-1.5 w-48 rounded-md p-1.5 z-40 space-y-0.5 bg-spark-surface border border-spark-border"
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
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-left cursor-pointer border-0 transition hover:bg-spark-surface-2 ${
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
                          className="min-h-[240px] spark-skeleton-bar rounded-md"
                          aria-hidden="true"
                        />
                      }
                    >
                      <SalesConversionVelocityPanel
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        mode={velocityKpiTab}
                        onCrossFilterChain={crossFilterChain}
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
                          className="min-h-[300px] spark-skeleton-bar rounded-md"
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
                              height={300}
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
                          height={300}
                        />
                      )}
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>
            ) : null}
          </section>

          {tenantId ? (
            <>
              <CanEdit>
              <PhoneFold title="Program brief" note="A short write-up of these dates" eager>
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
                    <Suspense fallback={<StillLoading />}>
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
              </PhoneFold>
              </CanEdit>
              {printing && !isStaffView && !briefHasContent ? (
                <ReportsKeyTakeaways
                  rangeLabel={range.label}
                  consumersSampled={loadedConsumers?.total ?? m.consumersSampled}
                  approvedRecaps={loadedConsumers?.approvedRecaps ?? null}
                  unitsSold={loadedConversion?.sold ?? null}
                  conversionPct={loadedConversion?.conversionPct}
                  conversionBase={loadedConversion?.conversionBase}
                  eventsRun={m.totalEvents}
                  intent={intent}
                  awareness={awareness}
                  consumersChange={comparePrior ? consumersChange : null}
                  soldChange={loadedConversion?.soldChange}
                  conversionChange={loadedConversion?.conversionChange}
                  eventsChange={eventsChange}
                />
              ) : null}
            </>
          ) : null}

          {/* The dashboard shows this beside its main chart. */}
          {tenantId && !embedded ? (
            <PhoneFold title="What changed" note="These dates beside the ones before" eager>
              <ErrorBoundary
                key={`what-changed|${tenantId}|${startYmd}|${endYmd}|${crossChain}|${crossState}`}
                fallback={null}
              >
                <Suspense
                  fallback={
                    <div
                      className="min-h-[84px] spark-skeleton-bar rounded-md"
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
                    onCrossFilterChain={crossFilterChain}
                    onCrossFilterState={crossFilterState}
                  />
                </Suspense>
              </ErrorBoundary>
            </PhoneFold>
          ) : null}

          {tenantId ? <DashChapter title="Products and repeat visits" /> : null}
          {tenantId && embedded ? (
            // The page above already lists stores, retailers, states and products.
            <PhoneFold title="Sampled to sold, and how each SKU performs" note="From tasting to purchase, by product" eager>
              <div className="spark-card p-5 sm:p-6 min-w-0 empty:hidden">{trialToSaleFunnel}</div>
            </PhoneFold>
          ) : tenantId ? (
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
                        className="min-h-[240px] spark-skeleton-bar rounded-md"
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
                        onCrossFilterChain={crossFilterChain}
                      />
                    ) : (
                      <ConsumersByState
                        tenantId={tenantId}
                        startDate={startYmd}
                        endDate={endYmd}
                        metric={chartMetric}
                        onCrossFilterState={crossFilterState}
                      />
                    )}
                  </Suspense>

                  <Suspense fallback={<StillLoading />}>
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
                          ["funnel", "Trial-to-sale funnel"],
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
                          className="min-h-[240px] spark-skeleton-bar rounded-md"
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
                    trialToSaleFunnel
                  )}
                </div>
              </div>

              <Suspense fallback={<StillLoading />}>
                <ConsumersAddUpNote
                  tenantId={tenantId}
                  startDate={startYmd}
                  endDate={endYmd}
                  metric={chartMetric}
                />
              </Suspense>
            </section>
          ) : null}

          {tenantId ? (
            <PhoneFold title="Cohort comparison & repeat-visit lift" note="Retailers side by side, and return visits" id="report-cohorts" force={mountBands}>
              <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading repeat-store analysis" />}>
                  <CohortAndRepeatSection
                    tenantId={tenantId}
                    startDate={startYmd}
                    endDate={endYmd}
                    extraChains={territoryArgs.chains}
                    extraStates={territoryArgs.states}
                    onCrossFilterChain={crossFilterChain}
                    onCrossFilterState={crossFilterState}
                    onOpenProofPack={
                      viewOnly
                        ? undefined
                        : (packScope) => {
                            setBuyerPackScope(packScope);
                            setBuyerPackOpen(true);
                          }
                    }
                  />
                </Suspense>
              </DeferredReportBand>
            </PhoneFold>
          ) : null}

          {tenantId ? <DashChapter title="Where and when" /> : null}
          {tenantId ? (
            <PhoneFold title="Geographic performance" note="Results by state" id="report-markets" className="spark-print-keep" force={mountBands}>
              <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading the map" />}>
                  <TenantGeoHeatmap
                    tenantId={tenantId}
                    startDate={startYmd}
                    endDate={endYmd}
                    states={territoryArgs.states}
                    chains={territoryArgs.chains}
                    rangeLabel={range.label}
                    // Embedded, picking a state opens its own numbers on the map and filters nothing.
                    selectedState={embedded ? undefined : crossState || null}
                    onStateSelect={crossFilterState ?? (() => {})}
                    onClearState={() => startTransition(() => setCrossState(""))}
                  />
                </Suspense>
              </DeferredReportBand>
            </PhoneFold>
          ) : null}

          {tenantId ? (
            <PhoneFold title="What works best" note="Best days, times and stores" id="report-efficiency" className="spark-print-keep" force={mountBands}>
              <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                <Suspense fallback={<PanelSkeleton label="Loading field efficiency" />}>
                  <FieldEfficiencySection
                    tenantId={tenantId}
                    startDate={startYmd}
                    endDate={endYmd}
                    extraChains={territoryArgs.chains}
                    extraStates={territoryArgs.states}
                    periodLabel={range.label}
                    hideRebook
                    tablesOpen={!embedded}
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
                      onCrossFilterChain={crossFilterChain}
                    />
                  </Suspense>
                </ErrorBoundary>
              </DeferredReportBand>
            </PhoneFold>
          ) : null}

          {tenantId ? <DashChapter title="Shoppers and shelf" /> : null}
          {tenantId ? (
            <PhoneFold title="What consumers said" note="Themes in recap comments" id="report-themes" force={mountBands}>
              <section className="spark-card p-5 sm:p-6 spark-print-flow space-y-6">
                <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                  <Suspense
                    fallback={
                      <div
                        className="min-h-[180px] spark-skeleton-bar rounded-md"
                        aria-hidden="true"
                      />
                    }
                  >
                    <FeedbackThemes tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                  </Suspense>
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
                      className="pt-5 border-t border-spark-hairline"
                    />
                  </Suspense>
                </DeferredReportBand>
              </section>
            </PhoneFold>
          ) : null}

          {tenantId ? (
            <div className="phone-fold-group grid grid-cols-1 lg:grid-cols-2 gap-5 items-start spark-print-keep">
              <PhoneFold title="Other brands people mentioned" note="Brands named in recap comments" id="report-competitors" force={mountBands}>
                <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                  <section className="spark-card p-5 sm:p-6 min-w-0">
                    <Suspense fallback={<PanelSkeleton label="Loading competitor mentions" />}>
                      <CompetitorMentions tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                    </Suspense>
                  </section>
                </DeferredReportBand>
              </PhoneFold>
              <PhoneFold title="What sells where" note="Products by state" force={mountBands}>
                <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
                  <section className="spark-card p-5 sm:p-6 min-w-0">
                    <Suspense fallback={<PanelSkeleton label="Loading regional product demand" />}>
                      <ProductRegions tenantId={tenantId} startDate={startYmd} endDate={endYmd} />
                    </Suspense>
                  </section>
                </DeferredReportBand>
              </PhoneFold>
            </div>
          ) : null}

          {tenantId ? (
            <PhoneFold title="On shelf" note="What the shelf photos show" id="report-shelf" className="spark-print-keep" force={mountBands}>
              <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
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
                      onCrossFilterChain={crossFilterChain}
                    />
                  </Suspense>
                </ErrorBoundary>
              </DeferredReportBand>
            </PhoneFold>
          ) : null}

          {tenantId ? <DashChapter title="All numbers and photos" /> : null}
          <Suspense fallback={foldsOnPhone ? <StillLoading /> : <ReportChartsGridSkeleton />}>
            <RequestChartsRow />
          </Suspense>

          {tenantId ? (
            <PhoneFold title="All recap metrics" note="Every count from these recaps" id="report-totals" force={mountBands}>
              <DeferredReportBand resetKey={bandResetKey} forceMount={mountBands} minHeight={260}>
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
            </PhoneFold>
          ) : null}

          {tenantId ? (
            <PhoneFold title="Highlight of the month" note="The month in a few lines" eager>
              <Suspense fallback={<PanelSkeleton label="Loading month highlight" />}>
                <MonthHighlight
                  tenantId={tenantId}
                  month={monthOfDate(endYmd)}
                  className="spark-card p-5 sm:p-6 spark-print-keep"
                />
              </Suspense>
            </PhoneFold>
          ) : null}

          <DeferredReportBand
            resetKey={bandResetKey}
            forceMount={mountBands}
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

          <CanEdit>
          <PhoneFold title="Recap decks" note="Decks to open or download" eager className="print:hidden">
            <Suspense fallback={null}>
              <RecapDecksCard
                tenantId={tenantId ? String(tenantId) : null}
                staffView={isStaffView}
              />
            </Suspense>
          </PhoneFold>
          </CanEdit>
          </div>
        </div>

        {/* Docked Share & Schedule studio drawer */}
        {shareSheetOpen || shareSheetMounted ? (
          <Suspense fallback={null}>
            <CanEdit>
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
                    loadedConsumers?.approvedRecaps ??
                    channelSplit?.totalRecaps ??
                    null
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
            </CanEdit>
          </Suspense>
        ) : null}

        {buyerPackOpen ? (
          <Suspense fallback={null}>
            <CanEdit>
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
            </CanEdit>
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
