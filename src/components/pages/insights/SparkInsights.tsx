import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import FieldMarketingScorecard from "@/field/FieldMarketingScorecard";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, Navigate, useNavigate } from "react-router";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  MessageCircle,
  MessageSquare,
  Target,
  X,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  normalizeSharedPeriod,
  periodToClientHorizon,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  TerritoryScopeOverrideProvider,
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { useChannelLensStore } from "@/store/channelLensStore";
import useSparkRole from "@/hooks/useSparkRole";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { monthKey } from "@/lib/storeProfile";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AdminInsightsOverviewQuery } from "@/api/queries/AdminInsightsOverviewQuery";
import type { AdminInsightsOverviewQuery as AdminInsightsOverviewQueryType } from "@api/queries/__generated__/AdminInsightsOverviewQuery.graphql";
import { EventDashboardTimelineQuery } from "@/api/queries/EventDashboardTimelineQuery";
import type { EventDashboardTimelineQuery as EventDashboardTimelineQueryType } from "@api/queries/__generated__/EventDashboardTimelineQuery.graphql";
import { TenantWhatChangedQuery } from "@/api/queries/TenantWhatChangedQuery";
import type { TenantWhatChangedQuery as TenantWhatChangedQueryType } from "@api/queries/__generated__/TenantWhatChangedQuery.graphql";
import type { DashboardFilters } from "@/components/filters/FiltersPanel";
import BelowFold from "@/components/insights/BelowFold";
import PaceToGoalHero from "@/components/insights/PaceToGoalHero";
import ExecutiveInsightsStrip, {
  WhatChangedDriversCard,
} from "@/components/insights/ExecutiveInsightsStrip";
import WeeklySummaryCard from "@/components/ai/WeeklySummaryCard";
import StoreInsightsCards from "@/components/ai/StoreInsightsCards";
import WhatChangedLine from "@/components/explain/WhatChangedLine";
import Callouts from "@/components/explain/Callouts";
import { LatestMonthHighlight } from "@/components/explain/MonthHighlight";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkInfoTip from "@/shared/SparkInfoTip";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import { CountReel } from "@/motion/CountReel";
import { LeafTabs } from "@/motion/LeafTabs";
import { computeStackedMixSegments } from "@/components/insights/pacingAndFunnelMath";
import { ProgramPerformanceStage } from "@/components/charts/ProgramPerformanceStage";
import { formatFriendlyDateRange } from "@/components/charts/programPerformanceHelpers";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import { cleanEventName, formatTimelineDay, timelineKind } from "@/utils/eventLabel";
import {
  comparisonPeriodForRange,
  filterTimelineEventsByState,
  formatInsightsSummaryCopy,
  INSIGHTS_RANGES as RANGES,
  resolveInsightsRedirectTarget,
  stageRangeForInsightsRange,
  type InsightsRangeKey as RangeKey,
} from "./insightsHelpers";
import MarketConcentrationStrip from "@/components/insights/MarketConcentrationStrip";
import { TenantActivationBreakdownQuery } from "@/api/queries/TenantActivationBreakdownQuery";
import type { TenantActivationBreakdownQuery as TenantActivationBreakdownQueryType } from "@api/queries/__generated__/TenantActivationBreakdownQuery.graphql";
import { TenantConversionKpisQuery } from "@/api/queries/TenantConversionKpisQuery";
import type { TenantConversionKpisQuery as TenantConversionKpisQueryType } from "@api/queries/__generated__/TenantConversionKpisQuery.graphql";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import { ExecutiveSummaryQuery } from "@/api/queries/ExecutiveSummaryQuery";
import type { ExecutiveSummaryQuery as ExecutiveSummaryQueryType } from "@api/queries/__generated__/ExecutiveSummaryQuery.graphql";
import { TenantGoalsQuery } from "@/api/queries/TenantGoalsQuery";
import type { TenantGoalsQuery as TenantGoalsQueryType } from "@api/queries/__generated__/TenantGoalsQuery.graphql";
import environment from "@/api/relay/environment";
import { CanEdit } from "@/shared/ViewOnly";

const TenantKpiCharts = lazy(() => import("@/components/ai/TenantKpiCharts"));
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
const MentionTrends = lazy(() => import("@/components/charts/MentionTrends"));
const OnShelfSummary = lazy(() => import("@/components/charts/OnShelfSummary"));
const TenantKpiComparison = lazy(
  () => import("@/components/ai/TenantKpiComparison"),
);
const TenantInsightsPanel = lazy(
  () => import("@/components/ai/TenantInsightsPanel"),
);
const TenantGeoHeatmap = lazy(() => import("@/components/ai/TenantGeoHeatmap"));
const MetroBreakdownCard = lazy(
  () => import("@/components/pages/dashboard-event/MetroBreakdownCard"),
);
const FieldEfficiencySection = lazy(
  () => import("@/components/pages/reports/FieldEfficiencySection"),
);

const BUCKET_COLORS: Record<string, string> = {
  retail: "var(--spark-accent-lime)",
  onprem: "var(--spark-orange)",
  event: "var(--spark-sky)",
  other: "rgba(var(--spark-ink-rgb),0.45)",
};

const MUTED_BUCKET = "rgba(var(--spark-ink-rgb),0.35)";

export const ActivationBreakdownView: React.FC<{
  buckets: ReadonlyArray<{ key: string; label: string; count: number }>;
  rangeLabel: string;
}> = ({ buckets, rangeLabel }) => {
  const { segments, total, demoted } = computeStackedMixSegments(buckets);

  return (
    <div
      data-activation-stacked-bar="true"
      className="spark-card p-5 sm:p-6"
      style={{
        opacity: demoted ? 0.68 : 1,
      }}
    >
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2
            className={`display text-lg lg:text-xl font-bold m-0 tracking-[-0.02em] ${
              demoted ? "text-spark-secondary" : "text-spark-text"
            }`}
          >
            By activation type
          </h2>
          <p className="text-xs tab-num m-0 mt-0.5 text-spark-meta">
            Confirmed &amp; completed · {rangeLabel}
            {demoted ? " · mostly quiet" : ""}
          </p>
        </div>
        <p className="display tab-num text-xl font-semibold m-0 text-spark-text tracking-[-0.025em]">
          <CountReel value={total} />{" "}
          <span className="text-xs font-normal text-spark-meta">
            {total === 1 ? "activation" : "activations"}
          </span>
        </p>
      </div>

      {/* Single segmented 100% stacked bar (GPU scaleX fills) */}
      <div
        className="relative h-3.5 w-full rounded-full overflow-hidden bg-spark-surface-2"
        aria-label={`Activation mix across ${total} activations`}
      >
        {(() => {
          const activeSegments = segments.filter((s) => s.active && s.sharePct > 0);
          let offsetPct = 0;
          return activeSegments.map((s, idx) => {
            const color = BUCKET_COLORS[s.key] ?? BUCKET_COLORS.other;
            const leftPct = offsetPct;
            offsetPct += s.sharePct;
            return (
              <div
                key={s.key}
                role="progressbar"
                aria-valuenow={s.sharePct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${s.label} ${s.sharePct}%`}
                title={`${s.label}: ${s.count.toLocaleString("en-US")} (${s.sharePct}%)`}
                className="absolute inset-y-0 w-full origin-left transition-transform duration-300"
                style={{
                  left: idx > 0 ? `calc(${leftPct}% + 2px)` : `${leftPct}%`,
                  transform: `scaleX(${Math.max(0, Math.min(1, s.sharePct / 100))})`,
                  background: color,
                }}
              />
            );
          });
        })()}
      </div>

      {/* Dot-keyed legend with aligned tabular counts and % share */}
      <ul className="m-0 p-0 list-none mt-4 flex flex-wrap items-center gap-x-6 gap-y-2.5">
        {segments.map((s) => {
          const color = s.active
            ? (BUCKET_COLORS[s.key] ?? BUCKET_COLORS.other)
            : MUTED_BUCKET;
          return (
            <li
              key={s.key}
              className="inline-flex items-center gap-2 min-w-0"
              style={{ opacity: s.active ? 1 : 0.55 }}
            >
              <span
                className="spark-dot shrink-0"
                style={{ background: color }}
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-spark-secondary">
                {s.label}
              </span>
              <span className="display tab-num text-sm font-semibold text-spark-text">
                <CountReel value={s.count} />
              </span>
              {total > 0 ? (
                <span className="text-xs font-medium tab-num text-spark-meta">
                  {s.sharePct}%
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const ActivationBreakdown: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}> = ({ tenantId, startDate, endDate, rangeLabel }) => {
  const data = useLazyLoadQuery<TenantActivationBreakdownQueryType>(
    TenantActivationBreakdownQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );

  return (
    <ActivationBreakdownView
      buckets={data.tenantActivationBreakdown?.buckets ?? []}
      rangeLabel={rangeLabel}
    />
  );
};

async function buildInsightsSummaryCopy(opts: {
  tenantId: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}): Promise<string> {
  const { tenantId, startDate, endDate, rangeLabel } = opts;
  const [pace, goals, conv, mix, sku] = await Promise.all([
    fetchQuery<ExecutiveSummaryQueryType>(
      environment,
      ExecutiveSummaryQuery,
      { tenantId, windowDays: 7 },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .catch(() => null),
    fetchQuery<TenantGoalsQueryType>(
      environment,
      TenantGoalsQuery,
      { tenantId, year: null },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .catch(() => null),
    fetchQuery<TenantConversionKpisQueryType>(
      environment,
      TenantConversionKpisQuery,
      { tenantId, startDate, endDate },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .catch(() => null),
    fetchQuery<TenantActivationBreakdownQueryType>(
      environment,
      TenantActivationBreakdownQuery,
      { tenantId, startDate, endDate },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .catch(() => null),
    fetchQuery<TenantSkuPulseQueryType>(
      environment,
      TenantSkuPulseQuery,
      { tenantId, startDate, endDate },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .catch(() => null),
  ]);

  return formatInsightsSummaryCopy({
    rangeLabel,
    startDate,
    endDate,
    conversion: conv?.tenantConversionKpis,
    activationBuckets: mix?.tenantActivationBreakdown?.buckets,
    skuItems: sku?.tenantSkuPulse?.items,
    totalSamples: sku?.tenantSkuPulse?.totalSamples,
    executiveSummary: pace?.executiveSummary,
    goalYear: goals?.tenantGoals?.year,
    goalItems: goals?.tenantGoals?.items,
  });
}

/** Heavy eventDashboard fetch isolated so above-fold KPIs paint first. */
function InsightsTimeline({
  tenantId,
  filters,
  rangeLabel,
  selectedState,
  onClearState,
}: {
  tenantId: string;
  filters: DashboardFilters;
  rangeLabel: string;
  selectedState: string | null;
  onClearState: () => void;
}) {
  const navigate = useNavigate();
  const data = useLazyLoadQuery<EventDashboardTimelineQueryType>(
    EventDashboardTimelineQuery,
    {
      filters: {
        tenantId,
        ...(filters ?? {}),
        sections: ["recentEvents"],
      },
    },
    { fetchPolicy: "store-or-network" },
  );
  const recent = useMemo(
    () => data.eventDashboard?.recentEvents ?? [],
    [data.eventDashboard?.recentEvents],
  );

  const timelineRows = useMemo(
    () => filterTimelineEventsByState(recent, selectedState),
    [recent, selectedState],
  );

  return (
    <div className="spark-card p-5 sm:p-6">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="display text-lg lg:text-xl font-bold m-0 tracking-[-0.02em]">
            Timeline
          </h2>
          {selectedState ? (
            <span
              data-testid="insights-active-state-pill"
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tab-num bg-[var(--spark-ok-bg)] text-[var(--spark-ok-ink)] border border-[var(--spark-ok-border)]"
            >
              <span>State: {selectedState}</span>
              <button
                type="button"
                onClick={onClearState}
                aria-label={`Clear ${selectedState} filter`}
                className="inline-flex items-center justify-center rounded-full bg-transparent border-0 p-0 cursor-pointer text-inherit hover:opacity-80"
                title="Clear state filter"
              >
                <X size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          {selectedState ? (
            <>
              <Link
                to={`/recaps/list?state=${encodeURIComponent(selectedState)}&status=approved`}
                className="text-xs font-medium no-underline hover:underline whitespace-nowrap text-[var(--spark-ok-ink,var(--spark-text))]"
              >
                View {selectedState} recaps ↗
              </Link>
              <button
                type="button"
                onClick={onClearState}
                className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline text-spark-orange"
              >
                Clear state
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => navigate("/requests/list")}
            className="text-xs font-medium transition-colors hover:underline text-spark-meta hover:text-spark-text cursor-pointer"
          >
            All events →
          </button>
        </div>
      </div>
      <p className="text-xs tab-num mb-4 text-spark-meta">
        Showing {rangeLabel}
        {selectedState ? ` · ${selectedState}` : ""}
      </p>

      {timelineRows.length === 0 ? (
        <p className="text-sm py-10 text-center text-spark-meta">
          {selectedState
            ? `No events in ${selectedState} in this range.`
            : "No events in this range. Pick a longer range to see more."}
        </p>
      ) : (
        <div>
          {timelineRows.slice(0, 10).map((e, i) => {
            // The server places each event on its ops-calendar day and says
            // where it sits (Upcoming / Today / Recapped / Recap pending).
            // Don't re-derive it from `new Date("YYYY-MM-DD")`, which is UTC
            // midnight and lands on the previous day across the US.
            const kind = timelineKind(e.status);
            const isToday = kind === "today";
            const isPast = kind === "past";
            const dateStr = formatTimelineDay(e.date);
            const dot = isToday
              ? "var(--spark-lime)"
              : isPast
                ? "rgba(var(--spark-ink-rgb),0.3)"
                : "var(--spark-sky)";
            return (
              <div
                key={i}
                onClick={() =>
                  isPast
                    ? navigate("/recaps/list")
                    : navigate("/requests/list")
                }
                className={`flex items-center gap-4 py-3 cursor-pointer transition-colors hover:bg-spark-surface-2 ${
                  i < Math.min(timelineRows.length, 10) - 1
                    ? "border-b border-spark-hairline"
                    : ""
                }`}
                style={{
                  opacity: isPast ? 0.72 : 1,
                }}
              >
                <span
                  className="spark-dot shrink-0"
                  style={{
                    background: dot,
                  }}
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm truncate text-spark-text">
                    {cleanEventName(e.name) || "Untitled"}
                  </p>
                  <p className="text-xs mt-0.5 truncate text-spark-meta">
                    {e.location ?? ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm text-spark-text">
                    {dateStr || "—"}
                  </p>
                  <p
                    className={`text-xs ${
                      isToday
                        ? "text-spark-lime"
                        : isPast
                          ? "text-spark-meta"
                          : "text-[var(--spark-sky)]"
                    }`}
                  >
                    {e.status || (isToday ? "Today" : isPast ? "Done" : "Upcoming")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type SharedInsightsHorizon = "30d" | "90d" | "ytd";

/** Maps Client Home's shared horizon (`30d` / `90d` / `ytd`) to InsightsBody's RangeKey. */
// eslint-disable-next-line react-refresh/only-export-components
export function mapHorizonToInsightsRange(
  horizon?: SharedInsightsHorizon,
): RangeKey {
  if (horizon === "90d") return "qtd";
  if (horizon === "ytd") return "ytd";
  return "30d";
}

function formatLocalCalendarYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Exact inclusive calendar-day window for Performance (`7d` = 7 dates,
 * `30d` = 30 dates, `qtd` / `90d` = 90 dates, `ytd` = Jan 1..today) so
 * Client Home Overview, Performance, and Program Report always agree.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computePerformanceDateWindow(
  range: RangeKey,
  now: Date = new Date(),
): {
  startDate: string;
  endDate: string;
  filters: DashboardFilters;
  rangeLabel: string;
  comparisonPeriod: "month" | "quarter" | "year";
  stageRange: "7d" | "30d" | "90d" | "ytd";
} {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(today);
  if (range === "ytd") {
    start.setMonth(0, 1);
  } else {
    const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
    start.setDate(today.getDate() - (days - 1));
  }
  const startDate = formatLocalCalendarYmd(start);
  const endDate = formatLocalCalendarYmd(today);
  const filters: DashboardFilters = {
    distributorIds: [],
    rmmAsignedId: null,
    quarter: null,
    startDate,
    endDate,
  };
  const rangeLabel =
    RANGES.find((r) => r.key === range)?.label ?? range;
  return {
    startDate,
    endDate,
    filters,
    rangeLabel,
    comparisonPeriod: comparisonPeriodForRange(range),
    stageRange: stageRangeForInsightsRange(range),
  };
}

export type InsightsDetailTab = "voice" | "markets" | "goals" | "timing";

const INSIGHTS_DETAIL_TABS: ReadonlyArray<{
  key: InsightsDetailTab;
  label: string;
  icon: typeof MessageCircle;
}> = [
  { key: "voice", label: "Shopper & Shelf Voice", icon: MessageCircle },
  { key: "markets", label: "Geo & Markets", icon: MapPin },
  { key: "goals", label: "Goals & Timeline", icon: Target },
  { key: "timing", label: "Timing & Velocity", icon: Clock },
];

/**
 * Clickable performance-driver chips synced to the active window without
 * duplicating WhatChangedLine's summary sentence.
 */
const MergedDriverChips: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onSelectState: (code: string) => void;
  onSelectChain: (chain: string) => void;
}> = ({ tenantId, startDate, endDate, onSelectState, onSelectChain }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantWhatChangedQueryType>(
    TenantWhatChangedQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  return (
    <WhatChangedDriversCard
      whatChanged={data.tenantWhatChanged}
      chromeless
      hideText
      onCrossFilterState={onSelectState}
      onCrossFilterChain={onSelectChain}
    />
  );
};

const GeoAndMetroSkeleton: React.FC = () => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading geo and metro analytics">
    <PanelSkeleton label="Loading geographic heatmap" />
    <PanelSkeleton label="Loading metro breakdown" />
  </div>
);

/**
 * Single composite GraphQL hydrator for Admin Insights above the fold so cold
 * loads settle in 1 HTTP POST behind 1 <DashboardSkeleton /> before rendering
 * child `store-or-network` panels synchronously from the Relay store.
 */
const AdminInsightsHydrator: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  comparisonPeriod: "month" | "quarter" | "year";
  includeNarration: boolean;
  children: ReactNode;
}> = ({
  tenantId,
  startDate,
  endDate,
  comparisonPeriod,
  includeNarration,
  children,
}) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const activeChannel = useChannelLensStore((s) => s.lens);
  const priorWin = useMemo(
    () => computePriorDateWindow(startDate, endDate),
    [startDate, endDate],
  );
  const highlightMonth = useMemo(() => monthKey(new Date()), []);

  const variables = useMemo(
    () => ({
      tenantId,
      startDate,
      endDate,
      priorStartDate: priorWin?.startDate ?? startDate,
      priorEndDate: priorWin?.endDate ?? endDate,
      hasPrior: Boolean(priorWin),
      comparisonPeriod,
      highlightMonth,
      includeNarration,
      ...territoryArgs,
      ...(activeChannel !== "all" ? { channel: activeChannel } : {}),
    }),
    [
      tenantId,
      startDate,
      endDate,
      priorWin,
      comparisonPeriod,
      highlightMonth,
      includeNarration,
      territoryArgs,
      activeChannel,
    ],
  );

  useLazyLoadQuery<AdminInsightsOverviewQueryType>(
    AdminInsightsOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );

  return <>{children}</>;
};

/** Program analytics body — embedded on Dashboard (admin + client). */
export function InsightsBody({
  embedded = false,
  omitNarration = false,
  omitStage = false,
  omitTakeawayText = false,
  initialRange,
}: {
  embedded?: boolean;
  /** Client home renders the weekly summary above Performance itself. */
  omitNarration?: boolean;
  /** Client home Overview renders the top range bar and ProgramPerformanceStage itself. */
  omitStage?: boolean;
  /** Client home Overview already displays WhatChangedLine inside Executive takeaway. */
  omitTakeawayText?: boolean;
  /** Preserves the parent dashboard's selected reporting period (30d / 90d / ytd). */
  initialRange?: SharedInsightsHorizon;
}) {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const storedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const territoryScope = useActiveTerritoryScope();
  const [range, setRange] = useState<RangeKey>(() => {
    if (initialRange) return mapHorizonToInsightsRange(initialRange);
    if (storedPeriod) {
      return mapHorizonToInsightsRange(periodToClientHorizon(storedPeriod));
    }
    return mapHorizonToInsightsRange(initialRange);
  });
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<InsightsDetailTab>("voice");
  const [copying, setCopying] = useState(false);
  const { program, choose: chooseProgram } = useDashboardProgram(torch);
  const fieldProgram = program === "field";
  const prevInitialRangeRef = useRef<SharedInsightsHorizon | undefined>(
    initialRange,
  );
  const prevStoredPeriodRef = useRef(storedPeriod);

  useEffect(() => {
    if (initialRange && initialRange !== prevInitialRangeRef.current) {
      prevInitialRangeRef.current = initialRange;
      setRange(mapHorizonToInsightsRange(initialRange));
      setSelectedState(null);
    }
  }, [initialRange]);

  useEffect(() => {
    if (initialRange) return;
    if (storedPeriod === prevStoredPeriodRef.current) return;
    prevStoredPeriodRef.current = storedPeriod;
    if (!storedPeriod) return;
    const nextRange = mapHorizonToInsightsRange(
      periodToClientHorizon(storedPeriod),
    );
    setRange((prev) => (prev === nextRange ? prev : nextRange));
    setSelectedState(null);
  }, [initialRange, storedPeriod]);

  const handleSelectRange = (next: RangeKey) => {
    setRange(next);
    setSelectedState(null);
    if (!initialRange) {
      const normalized = normalizeSharedPeriod(next);
      if (normalized) {
        prevStoredPeriodRef.current = normalized;
        setSharedPeriod(normalized);
      }
    }
  };

  const timingTerritory = useMemo(() => {
    const base = territoryFilterArgs(territoryScope);
    return {
      states: selectedState ? [selectedState] : base.states,
      chains: base.chains,
    };
  }, [territoryScope, selectedState]);

  const insightsScopeOverride = useMemo(() => {
    if (!selectedState) return null;
    const base = territoryFilterArgs(territoryScope);
    return {
      states: [selectedState],
      ...(base.chains && base.chains.length > 0 ? { chains: base.chains } : {}),
    };
  }, [selectedState, territoryScope]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#performance") return;
    const t = window.setTimeout(() => {
      document.getElementById("performance")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 80);
    return () => window.clearTimeout(t);
  }, []);

  const { startDate, endDate, filters, rangeLabel, comparisonPeriod, stageRange } =
    useMemo(() => computePerformanceDateWindow(range), [range]);
  const kpiYear = new Date().getFullYear();

  const onCopySummary = async () => {
    if (!tenantId || copying) return;
    setCopying(true);
    try {
      const text = await buildInsightsSummaryCopy({
        tenantId,
        startDate,
        endDate,
        rangeLabel,
      });
      await navigator.clipboard.writeText(text);
      showAlert("Insights summary copied.", "success");
    } catch (err) {
      showAlert(
        `Couldn't copy: ${(err as Error).message || "clipboard blocked"}`,
        "error",
      );
    } finally {
      setCopying(false);
    }
  };

  const programSwitch = torch ? (
    <DashboardProgramSwitch program={program} onChange={chooseProgram} />
  ) : null;

  const rangeControls = (
    <div className="flex items-center gap-2 flex-wrap">
      {programSwitch}
      {fieldProgram ? null : (
      <>
      <LeafTabs
        size="sm"
        ariaLabel="Reporting date range"
        value={range}
        onChange={handleSelectRange}
        options={RANGES}
      />
      <button
        type="button"
        onClick={onCopySummary}
        disabled={!tenantId || copying}
        className="px-3 py-1.5 rounded-[8px] text-xs font-medium bg-transparent text-spark-secondary border border-spark-border hover:bg-spark-surface-2 hover:text-spark-text transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        title="Copy a Slack-friendly summary for this range"
      >
        {copying ? "Copying…" : "Copy summary"}
      </button>
      <button
        type="button"
        onClick={() => navigate("/reports")}
        className="px-3 py-1.5 rounded-[8px] text-xs font-medium bg-transparent text-spark-secondary border border-spark-border hover:bg-spark-surface-2 hover:text-spark-text transition-colors cursor-pointer"
      >
        Open reports
      </button>
      </>
      )}
    </div>
  );

  const showingLine =
    fieldProgram ? null : (
      <p className="text-xs tab-num min-w-0 whitespace-normal inline-flex items-center gap-1.5 flex-wrap text-spark-meta m-0">
        <span>{formatFriendlyDateRange(startDate, endDate)}</span>
        {selectedState ? (
          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold bg-[var(--spark-ok-bg)] text-[var(--spark-ok-ink)] border border-[var(--spark-ok-border)]">
            <span>{selectedState}</span>
            <button
              type="button"
              onClick={() => setSelectedState(null)}
              aria-label={`Clear ${selectedState} filter`}
              className="inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer text-inherit"
            >
              <X size={11} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        ) : null}
        <SparkInfoTip
          note="One shared date range drives KPIs, charts, funnel, activation mix, geo map, and timeline across this page."
          label="Range scope"
        />
      </p>
    );

  const rangePills = fieldProgram ? null : (
    <LeafTabs
      size="sm"
      ariaLabel="Reporting date range"
      value={range}
      onChange={handleSelectRange}
      options={RANGES}
    />
  );

  const stickyRangeBar = (
    <div className="spark-insights-range sticky z-20 overflow-visible !py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {programSwitch}
        {rangePills}
      </div>
      {showingLine}
    </div>
  );

  const adminStageContent =
    tenantId && !omitStage ? (
      <div className="space-y-4 lg:space-y-5 w-full">
        <ProgramPerformanceStage
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          range={stageRange}
          rangeLabel={rangeLabel}
        />

        <div
          className={
            !omitNarration
              ? "grid gap-5 grid-cols-1 items-start xl:has-[.insights-store-slot:not(:empty)]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
              : "space-y-5"
          }
        >
          <div className="spark-card p-5 sm:p-6 min-w-0">
            <ExecutiveInsightsStrip
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              rangeLabel={rangeLabel}
              comparisonPeriod={comparisonPeriod}
              chromeless
              detail={showDetail}
            />
            <WhatChangedLine
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              className="mt-4"
            />
            <Callouts
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              className="mt-5"
            />
            <LatestMonthHighlight tenantId={tenantId} className="mt-5" />
          </div>

          {!omitNarration ? (
            <div className="insights-store-slot min-w-0">
              <CanEdit>
              <StoreInsightsCards tenantId={tenantId} />
              </CanEdit>
            </div>
          ) : null}
        </div>

        {!omitNarration ? <CanEdit><WeeklySummaryCard tenantId={tenantId} /></CanEdit> : null}
      </div>
    ) : null;

  return (
    <TerritoryScopeOverrideProvider value={insightsScopeOverride}>
    <div
      id="performance"
      className="space-y-4 lg:space-y-5 w-full"
    >
      {embedded ? (
        omitStage ? null : stickyRangeBar
      ) : (
        <div className="flex flex-col gap-2">
          <SparkPageHeader
            eyebrow={fieldProgram ? "Field marketing" : "Program analytics"}
            title="Dashboard"
            support={fieldProgram ? "Monthly scorecard from logged field events." : undefined}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 w-full min-w-0">
            {rangeControls}
            {showingLine}
          </div>
        </div>
      )}

      {fieldProgram ? <FieldMarketingScorecard /> : null}

      {!fieldProgram ? (
      <>
      {/* Full-width KPI header tabs fused to the active chart stage under one page range,
          followed by the narrative summary paired alongside Next Moves only when populated. */}
      {tenantId && !omitStage && adminStageContent ? (
        <ErrorBoundary
          key={`${tenantId}|${startDate}|${endDate}|${comparisonPeriod}|${omitNarration ? "0" : "1"}|${selectedState ?? ""}`}
          fallback={adminStageContent}
        >
          <Suspense fallback={<DashboardSkeleton />}>
            <AdminInsightsHydrator
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              comparisonPeriod={comparisonPeriod}
              includeNarration={!omitNarration}
            >
              {adminStageContent}
            </AdminInsightsHydrator>
          </Suspense>
        </ErrorBoundary>
      ) : null}

      {tenantId && omitStage && !omitNarration && (
        <CanEdit>
        <WeeklySummaryCard tenantId={tenantId} />
        </CanEdit>
      )}

      {/* Merged Client Home Overview bar: replaces duplicate ExecutiveInsightsStrip /
          Callouts / LatestMonthHighlight with a single Performance Drivers & Deep Dive card. */}
      {tenantId && omitStage ? (
        <section
          data-testid="insights-merged-drivers-bar"
          aria-label="Performance Drivers and Deep Dive"
          className="spark-data-card space-y-3 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="label-mini block text-spark-meta">
                Performance Drivers &amp; Deep Dive
              </span>
              <p className="text-xs tab-num m-0 mt-0.5 text-spark-meta inline-flex items-center gap-1.5 flex-wrap">
                <span>{formatFriendlyDateRange(startDate, endDate)}</span>
                {selectedState ? (
                  <span
                    data-testid="insights-drivers-active-state-pill"
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold bg-[var(--spark-ok-bg)] text-[var(--spark-ok-ink)] border border-[var(--spark-ok-border)]"
                  >
                    <span>State: {selectedState}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedState(null)}
                      aria-label={`Clear ${selectedState} filter`}
                      className="inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer text-inherit"
                    >
                      <X size={11} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="insights-ask-spark-btn"
                onClick={() =>
                  dispatchOpenAskSpark({
                    tenantId,
                    question: `What drove our sampling, conversion, and retailer performance between ${startDate} and ${endDate} (${rangeLabel})? Highlight top winners and any stores or markets needing follow-up.`,
                  })
                }
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>Ask Spark</span>
              </button>
              <button
                type="button"
                data-testid="insights-detail-toggle"
                aria-expanded={showDetail}
                aria-controls="insights-deep-dive-panel"
                onClick={() => setShowDetail((v) => !v)}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  {showDetail ? "Hide deep dive" : "Explore deeper analytics"}
                </span>
                {showDetail ? (
                  <ChevronUp size={13.5} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13.5} strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {!omitTakeawayText ? (
            <WhatChangedLine
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              className="m-0"
            />
          ) : null}
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <MergedDriverChips
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
                onSelectState={(code) => {
                  setSelectedState(code);
                  setDetailTab("markets");
                  setShowDetail(true);
                }}
                onSelectChain={(chain) =>
                  navigate(`/reports?chain=${encodeURIComponent(chain)}`)
                }
              />
            </Suspense>
          </ErrorBoundary>
        </section>
      ) : null}

      {/* Non-merged (Admin Home) deep-dive drawer toggle. Gated on state rather
          than <details> so none of the deep-dive queries fire until opened. */}
      {tenantId && !omitStage && (
        <div className="spark-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-medium block text-spark-meta">
              More detail
            </span>
            <span className="block text-sm font-semibold mt-0.5 text-spark-text">
              Shopper &amp; shelf voice, geo &amp; markets, goals &amp; timeline, timing &amp; velocity
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="insights-ask-spark-btn"
              onClick={() =>
                dispatchOpenAskSpark({
                  tenantId,
                  question: `What drove our sampling, conversion, and retailer performance between ${startDate} and ${endDate} (${rangeLabel})? Highlight top winners and any stores or markets needing follow-up.`,
                })
              }
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Ask Spark</span>
            </button>
            <button
              type="button"
              data-testid="insights-detail-toggle"
              aria-expanded={showDetail}
              aria-controls="insights-deep-dive-panel"
              onClick={() => setShowDetail((v) => !v)}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>
                {showDetail ? "Hide deep dive" : "Explore deeper analytics"}
              </span>
              {showDetail ? (
                <ChevronUp size={13.5} strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronDown size={13.5} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      )}

      {tenantId && showDetail && (
        <div id="insights-deep-dive-panel" className="space-y-6">
          <div
            data-testid="insights-detail-tabs"
            role="tablist"
            aria-label="Deep dive analytics sections"
            className="spark-hub-tabs max-w-full overflow-x-auto spark-scroll-fade"
            onKeyDown={(e) => {
              const idx = INSIGHTS_DETAIL_TABS.findIndex(
                (t) => t.key === detailTab,
              );
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setDetailTab(
                  INSIGHTS_DETAIL_TABS[(idx + 1) % INSIGHTS_DETAIL_TABS.length]
                    .key,
                );
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                setDetailTab(
                  INSIGHTS_DETAIL_TABS[
                    (idx - 1 + INSIGHTS_DETAIL_TABS.length) %
                      INSIGHTS_DETAIL_TABS.length
                  ].key,
                );
              } else if (e.key === "Home") {
                e.preventDefault();
                setDetailTab(INSIGHTS_DETAIL_TABS[0].key);
              } else if (e.key === "End") {
                e.preventDefault();
                setDetailTab(
                  INSIGHTS_DETAIL_TABS[INSIGHTS_DETAIL_TABS.length - 1].key,
                );
              }
            }}
          >
            {INSIGHTS_DETAIL_TABS.map((tab) => {
              const active = detailTab === tab.key;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  id={`insights-detail-tab-${tab.key}`}
                  data-testid={`insights-tab-${tab.key}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`insights-detail-panel-${tab.key}`}
                  onClick={() => setDetailTab(tab.key)}
                  className={`spark-hub-tab whitespace-nowrap inline-flex items-center gap-1.5 ${active ? "is-active" : ""}`}
                >
                  <Icon size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {detailTab === "voice" ? (
            <div
              id="insights-detail-panel-voice"
              role="tabpanel"
              aria-labelledby="insights-detail-tab-voice"
              className="space-y-6"
            >
              {/* What consumers said in the same dates, grouped into themes. */}
              <div className="spark-card p-5 sm:p-6">
                <Suspense
                  fallback={<PanelSkeleton label="Loading shopper feedback themes" />}
                >
                  <FeedbackThemes
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                  />
                </Suspense>
              </div>

              {/* Other brands named in shopper feedback. */}
              <div className="spark-card p-5 sm:p-6">
                <Suspense
                  fallback={<PanelSkeleton label="Loading competitor mentions" />}
                >
                  <CompetitorMentions
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                  />
                </Suspense>
              </div>

              {/* Month-by-month themes and rival mentions (its own six months). */}
              <div className="spark-card p-5 sm:p-6">
                <Suspense
                  fallback={<PanelSkeleton label="Loading mention trends" />}
                >
                  <MentionTrends tenantId={tenantId} />
                </Suspense>
              </div>

              <div className="spark-card p-5 sm:p-6">
                <Suspense
                  fallback={<PanelSkeleton label="Loading regional product demand" />}
                >
                  <ProductRegions
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                  />
                </Suspense>
              </div>

              {/* On shelf, from shelf photos on approved retail recaps. */}
              <Suspense
                fallback={<PanelSkeleton label="Loading shelf presence summary" />}
              >
                <OnShelfSummary
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                />
              </Suspense>
            </div>
          ) : null}

          {detailTab === "markets" ? (
            <div
              id="insights-detail-panel-markets"
              role="tabpanel"
              aria-labelledby="insights-detail-tab-markets"
              className="space-y-6"
            >
              <MarketConcentrationStrip
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
                rangeLabel={rangeLabel}
                onStateSelect={(code) => setSelectedState(code)}
              />

              <BelowFold fallback={<GeoAndMetroSkeleton />}>
                <div className="space-y-6">
                  <Suspense
                    fallback={<PanelSkeleton label="Loading geographic heatmap" />}
                  >
                    <TenantGeoHeatmap
                      tenantId={tenantId}
                      startDate={startDate}
                      endDate={endDate}
                      rangeLabel={rangeLabel}
                      selectedState={selectedState}
                      onStateSelect={(code) => setSelectedState(code)}
                      onClearState={() => setSelectedState(null)}
                    />
                  </Suspense>
                  <Suspense
                    fallback={<PanelSkeleton label="Loading metro breakdown" />}
                  >
                    <MetroBreakdownCard tenantId={tenantId} />
                  </Suspense>
                </div>
              </BelowFold>

              <Suspense
                fallback={<PanelSkeleton label="Loading activation breakdown" />}
              >
                <ActivationBreakdown
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                  rangeLabel={rangeLabel}
                />
              </Suspense>
            </div>
          ) : null}

          {detailTab === "goals" ? (
            <div
              id="insights-detail-panel-goals"
              role="tabpanel"
              aria-labelledby="insights-detail-tab-goals"
              className="space-y-6"
            >
              {omitStage ? (
                <div className="spark-card p-5 sm:p-6 min-w-0">
                  <ExecutiveInsightsStrip
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                    rangeLabel={rangeLabel}
                    comparisonPeriod={comparisonPeriod}
                    chromeless
                    detail={showDetail}
                  />
                  <Callouts
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                    className="mt-5"
                  />
                  <LatestMonthHighlight tenantId={tenantId} className="mt-5" />
                </div>
              ) : null}

              <PaceToGoalHero tenantId={tenantId} />

              <Suspense fallback={<PanelSkeleton label="Loading 12-month trend" />}>
                <TenantKpiCharts
                  tenantId={tenantId}
                  lockedYear={kpiYear}
                  hideYearSelect
                  scopeNote={`Calendar ${kpiYear} monthly rollup`}
                />
              </Suspense>

              <Suspense
                fallback={<PanelSkeleton label="Loading period comparison" />}
              >
                <TenantKpiComparison
                  tenantId={tenantId}
                  period={comparisonPeriod}
                  scopeNote={`Complete calendar ${comparisonPeriod}s · closest to ${rangeLabel}`}
                />
              </Suspense>

              <Suspense
                fallback={<PanelSkeleton label="Loading narrative insights" />}
              >
                <TenantInsightsPanel
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                />
              </Suspense>

              <Suspense fallback={<PanelSkeleton label="Loading timeline" />}>
                <InsightsTimeline
                  tenantId={tenantId}
                  filters={filters}
                  rangeLabel={rangeLabel}
                  selectedState={selectedState}
                  onClearState={() => setSelectedState(null)}
                />
              </Suspense>
            </div>
          ) : null}

          {detailTab === "timing" ? (
            <div
              id="insights-detail-panel-timing"
              role="tabpanel"
              aria-labelledby="insights-detail-tab-timing"
              className="spark-card p-5 sm:p-6"
            >
              <ErrorBoundary
                fallback={
                  <p className="text-sm text-spark-meta">
                    Could not load timing &amp; velocity analytics.
                  </p>
                }
              >
                <Suspense
                  fallback={<PanelSkeleton label="Loading timing and velocity" />}
                >
                  <FieldEfficiencySection
                    tenantId={tenantId}
                    startDate={startDate}
                    endDate={endDate}
                    states={timingTerritory.states}
                    chains={timingTerritory.chains}
                    periodLabel={rangeLabel}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          ) : null}
        </div>
      )}
      </>
      ) : null}
    </div>
    </TerritoryScopeOverrideProvider>
  );
}

/** Legacy `/insights` bookmarks → Dashboard (admin home / client home). */
export default function SparkInsights() {
  const { isClient } = useSparkRole();
  return <Navigate to={resolveInsightsRedirectTarget(isClient)} replace />;
}
