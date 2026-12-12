import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import FieldMarketingScorecard from "@/field/FieldMarketingScorecard";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, Navigate, useNavigate } from "react-router";
import { X } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { EventDashboardTimelineQuery } from "@/api/queries/EventDashboardTimelineQuery";
import type { EventDashboardTimelineQuery as EventDashboardTimelineQueryType } from "@api/queries/__generated__/EventDashboardTimelineQuery.graphql";
import type { DashboardFilters } from "@/components/filters/FiltersPanel";
import BelowFold from "@/components/insights/BelowFold";
import PaceToGoalHero from "@/components/insights/PaceToGoalHero";
import ExecutiveInsightsStrip from "@/components/insights/ExecutiveInsightsStrip";
import WeeklySummaryCard from "@/components/ai/WeeklySummaryCard";
import StoreInsightsCards from "@/components/ai/StoreInsightsCards";
import WhatChangedLine from "@/components/explain/WhatChangedLine";
import Callouts from "@/components/explain/Callouts";
import { LatestMonthHighlight } from "@/components/explain/MonthHighlight";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkInfoTip from "@/shared/SparkInfoTip";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { CountReel } from "@/motion/CountReel";
import { computeStackedMixSegments } from "@/components/insights/pacingAndFunnelMath";
import { ProgramPerformanceStage } from "@/components/charts/ProgramPerformanceStage";
import { formatFriendlyDateRange } from "@/components/charts/programPerformanceHelpers";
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

const BUCKET_COLORS: Record<string, string> = {
  retail: "var(--spark-lime)",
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
      className="spark-card p-6 lg:p-8"
      style={{
        opacity: demoted ? 0.68 : 1,
      }}
    >
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2
            className="display text-lg lg:text-xl font-bold m-0"
            style={{
              letterSpacing: "-0.02em",
              color: demoted ? "rgba(var(--spark-ink-rgb),0.65)" : undefined,
            }}
          >
            By activation type
          </h2>
          <p
            className="text-xs tab-num m-0 mt-0.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Confirmed &amp; completed · {rangeLabel}
            {demoted ? " · mostly quiet" : ""}
          </p>
        </div>
        <p
          className="display tab-num text-xl font-semibold m-0"
          style={{ color: "var(--spark-text)", letterSpacing: "-0.025em" }}
        >
          <CountReel value={total} />{" "}
          <span
            className="text-xs font-normal"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {total === 1 ? "activation" : "activations"}
          </span>
        </p>
      </div>

      {/* Single segmented 100% stacked bar */}
      <div
        className="h-3.5 w-full rounded-full overflow-hidden flex gap-[2px]"
        style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
        aria-label={`Activation mix across ${total} activations`}
      >
        {segments.map((s) => {
          const color = s.active
            ? (BUCKET_COLORS[s.key] ?? BUCKET_COLORS.other)
            : MUTED_BUCKET;
          if (!s.active || s.sharePct <= 0) return null;
          return (
            <div
              key={s.key}
              role="progressbar"
              aria-valuenow={s.sharePct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${s.label} ${s.sharePct}%`}
              title={`${s.label}: ${s.count.toLocaleString("en-US")} (${s.sharePct}%)`}
              className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
              style={{
                width: `${s.sharePct}%`,
                background: color,
              }}
            />
          );
        })}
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
              <span
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {s.label}
              </span>
              <span
                className="display tab-num text-sm font-semibold"
                style={{ color: "var(--spark-text)" }}
              >
                <CountReel value={s.count} />
              </span>
              {total > 0 ? (
                <span
                  className="text-xs font-medium tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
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
    <div className="spark-card p-6 lg:p-8">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2
            className="display text-lg lg:text-xl font-bold m-0"
            style={{ letterSpacing: "-0.02em" }}
          >
            Timeline
          </h2>
          {selectedState ? (
            <span
              data-testid="insights-active-state-pill"
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tab-num"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <span>State: {selectedState}</span>
              <button
                type="button"
                onClick={onClearState}
                aria-label={`Clear ${selectedState} filter`}
                className="inline-flex items-center justify-center rounded-full bg-transparent border-0 p-0 cursor-pointer hover:opacity-80"
                style={{ color: "inherit" }}
                title="Clear state filter"
              >
                <X size={12} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          {selectedState ? (
            <>
              <Link
                to={`/recaps/list?state=${encodeURIComponent(selectedState)}&status=approved`}
                className="text-xs font-medium no-underline hover:underline whitespace-nowrap"
                style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              >
                View {selectedState} recaps ↗
              </Link>
              <button
                type="button"
                onClick={onClearState}
                className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline"
                style={{
                  color: "var(--spark-orange)",
                }}
              >
                Clear state
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => navigate("/requests/list")}
            className="text-xs font-medium transition hover:underline"
            style={{
              color: "var(--spark-text-meta)",
            }}
          >
            All events →
          </button>
        </div>
      </div>
      <p
        className="text-xs tab-num mb-4"
        style={{
          color: "var(--spark-text-meta)",
        }}
      >
        Showing {rangeLabel}
        {selectedState ? ` · ${selectedState}` : ""}
      </p>

      {timelineRows.length === 0 ? (
        <p
          className="text-sm py-10 text-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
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
                className="flex items-center gap-4 py-3 cursor-pointer"
                style={{
                  borderBottom:
                    i < Math.min(timelineRows.length, 10) - 1
                      ? "1px solid var(--spark-border)"
                      : "none",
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
                  <p className="font-semibold text-sm truncate">
                    {cleanEventName(e.name) || "Untitled"}
                  </p>
                  <p
                    className="text-xs mt-0.5 truncate"
                    style={{
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    {e.location ?? ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className="text-sm"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {dateStr || "—"}
                  </p>
                  <p
                    className="text-xs"
                    style={{
                      color: isToday
                        ? "var(--spark-lime)"
                        : isPast
                          ? "rgba(var(--spark-ink-rgb),0.45)"
                          : "var(--spark-sky)",
                    }}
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

/** Program analytics body — embedded on Dashboard (admin + client). */
export function InsightsBody({
  embedded = false,
  omitNarration = false,
  omitStage = false,
  initialRange,
}: {
  embedded?: boolean;
  /** Client home renders the weekly summary above Performance itself. */
  omitNarration?: boolean;
  /** Client home Overview renders the top range bar and ProgramPerformanceStage itself. */
  omitStage?: boolean;
  /** Preserves the parent dashboard's selected reporting period (30d / 90d / ytd). */
  initialRange?: SharedInsightsHorizon;
}) {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [range, setRange] = useState<RangeKey>(() =>
    mapHorizonToInsightsRange(initialRange),
  );
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [copying, setCopying] = useState(false);
  const { program, choose: chooseProgram } = useDashboardProgram(torch);
  const fieldProgram = program === "field";
  const prevInitialRangeRef = useRef<SharedInsightsHorizon | undefined>(
    initialRange,
  );

  useEffect(() => {
    if (initialRange && initialRange !== prevInitialRangeRef.current) {
      prevInitialRangeRef.current = initialRange;
      setRange(mapHorizonToInsightsRange(initialRange));
      setSelectedState(null);
    }
  }, [initialRange]);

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
      <div className="pill-group">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => {
              setRange(r.key);
              setSelectedState(null);
            }}
            className={`pill-btn ${r.key === range ? "on" : ""}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onCopySummary}
        disabled={!tenantId || copying}
        className="px-3 py-1.5 rounded-[8px] text-sm font-medium"
        style={{
          background: "transparent",
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
          opacity: !tenantId || copying ? 0.5 : 1,
        }}
        title="Copy a Slack-friendly summary for this range"
      >
        {copying ? "Copying…" : "Copy summary"}
      </button>
      <button
        type="button"
        onClick={() => navigate("/reports")}
        className="px-3 py-1.5 rounded-[8px] text-sm font-medium"
        style={{
          background: "transparent",
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
        }}
      >
        Open reports
      </button>
      </>
      )}
    </div>
  );

  const showingLine =
    fieldProgram ? null : (
      <p
        className="text-xs tab-num min-w-0 whitespace-normal inline-flex items-center gap-1.5 flex-wrap"
        style={{
          color: "var(--spark-text-meta)",
        }}
      >
        <span>{formatFriendlyDateRange(startDate, endDate)}</span>
        {selectedState ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{
              background: "var(--spark-ok-bg)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border)",
            }}
          >
            <span>{selectedState}</span>
            <button
              type="button"
              onClick={() => setSelectedState(null)}
              aria-label={`Clear ${selectedState} filter`}
              className="inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer"
              style={{ color: "inherit" }}
            >
              <X size={11} strokeWidth={2.2} aria-hidden="true" />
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
    <div className="pill-group">
      {RANGES.map((r) => (
        <button
          key={r.key}
          type="button"
          onClick={() => {
            setRange(r.key);
            setSelectedState(null);
          }}
          className={`pill-btn ${r.key === range ? "on" : ""}`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );

  const stickyRangeBar = (
    <div className="spark-insights-range sticky z-20 overflow-visible">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {programSwitch}
        {rangePills}
        {showingLine}
      </div>
    </div>
  );

  return (
    <div
      id="performance"
      className="space-y-6 lg:space-y-8 w-full"
    >
      {embedded ? (
        omitStage ? null : stickyRangeBar
      ) : (
        <div className="flex flex-col gap-3">
          <SparkPageHeader
            eyebrow={fieldProgram ? "Field marketing" : "Program analytics"}
            title="Dashboard"
            support={fieldProgram ? "Monthly scorecard from logged field events." : undefined}
          />
          <div className="w-full min-w-0">{rangeControls}</div>
          {showingLine}
        </div>
      )}

      {fieldProgram ? <FieldMarketingScorecard /> : null}

      {!fieldProgram ? (
      <>
      {/* Full-width KPI header tabs fused to the active chart stage under one page range,
          followed by the narrative summary paired alongside Next Moves only when populated. */}
      {tenantId && (
        <div className="space-y-6 w-full">
          {!omitStage ? (
            <ProgramPerformanceStage
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              range={stageRange}
              rangeLabel={rangeLabel}
            />
          ) : null}

          <div
            className={
              !omitNarration
                ? "grid gap-6 grid-cols-1 items-start xl:has-[.insights-store-slot:not(:empty)]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
                : "space-y-6"
            }
          >
            <div className="spark-card p-5 lg:p-6 min-w-0">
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
                <StoreInsightsCards tenantId={tenantId} />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {tenantId && !omitNarration && <WeeklySummaryCard tenantId={tenantId} />}

      {/* Pace, markets, year-over-year, AI, geo, and the timeline. Gated on
          state rather than <details> so none of their queries fire until
          someone actually asks for the detail. */}
      {tenantId && (
        <div>
          <button
            type="button"
            aria-expanded={showDetail}
            onClick={() => setShowDetail((v) => !v)}
            className="spark-card w-full px-5 py-4 flex items-center justify-between text-left"
          >
            <span>
              <span
                className="text-xs font-medium block"
                style={{
                  color: "var(--spark-text-meta)",
                }}
              >
                More detail
              </span>
              <span className="block text-sm font-semibold mt-0.5">
                What consumers said, competitor mentions, shelf presence, pace to goal, year-over-year, and timeline
              </span>
            </span>
            <span
              className="text-xs font-medium"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {showDetail ? "Hide" : "Show"}
            </span>
          </button>
        </div>
      )}

      {tenantId && showDetail && (
        <div className="space-y-6 lg:space-y-8">

          {/* What consumers said in the same dates, grouped into themes.
              Sits behind More detail, so the grouping is only asked for
              when someone opens it. */}
          <div className="spark-card p-5 lg:p-6">
            <Suspense fallback={null}>
              <FeedbackThemes
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
              />
            </Suspense>
          </div>

          {/* Read from the same comments: the other brands people named,
              and which product leads in which state. */}
          <div className="spark-card p-5 lg:p-6">
            <Suspense fallback={null}>
              <CompetitorMentions
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
              />
            </Suspense>
          </div>
          {/* The same comments month by month: which themes and other
              brands come up, and whether they are rising or falling. Its own
              six months, not the range above. */}
          <div className="spark-card p-5 lg:p-6">
            <Suspense fallback={null}>
              <MentionTrends tenantId={tenantId} />
            </Suspense>
          </div>
          <div className="spark-card p-5 lg:p-6">
            <Suspense fallback={null}>
              <ProductRegions
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
              />
            </Suspense>
          </div>
          {/* On shelf, from shelf photos on approved retail recaps. Renders
              its own card, and nothing when there are no shelf photos. */}
          <Suspense fallback={null}>
            <OnShelfSummary tenantId={tenantId} startDate={startDate} endDate={endDate} />
          </Suspense>

          <PaceToGoalHero tenantId={tenantId} />

          <Suspense fallback={<PanelSkeleton label="Loading 12-month trend" />}>
            <TenantKpiCharts
              tenantId={tenantId}
              lockedYear={kpiYear}
              hideYearSelect
              scopeNote={`Calendar ${kpiYear} monthly rollup`}
            />
          </Suspense>

          <MarketConcentrationStrip
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            rangeLabel={rangeLabel}
            onStateSelect={(code) => setSelectedState(code)}
          />

          <Suspense fallback={<PanelSkeleton />}>
            <TenantKpiComparison
              tenantId={tenantId}
              period={comparisonPeriod}
              scopeNote={`Complete calendar ${comparisonPeriod}s · closest to ${rangeLabel}`}
            />
          </Suspense>

          <Suspense fallback={<PanelSkeleton />}>
            <TenantInsightsPanel
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
            />
          </Suspense>

          <Suspense fallback={<PanelSkeleton />}>
            <ActivationBreakdown
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              rangeLabel={rangeLabel}
            />
          </Suspense>

          <BelowFold
            fallback={
              <div
                className="spark-card p-6 text-center text-sm"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Map loads as you scroll…
              </div>
            }
          >
            <div className="space-y-6 lg:space-y-8">
              <Suspense fallback={<PanelSkeleton />}>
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
              <Suspense fallback={<PanelSkeleton />}>
                <MetroBreakdownCard tenantId={tenantId} />
              </Suspense>
            </div>
          </BelowFold>

          <Suspense
            fallback={
              <div
                className="spark-card p-6 text-center text-sm"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Loading timeline…
              </div>
            }
          >
            <InsightsTimeline
              tenantId={tenantId}
              filters={filters}
              rangeLabel={rangeLabel}
              selectedState={selectedState}
              onClearState={() => setSelectedState(null)}
            />
          </Suspense>
        </div>
      )}
      </>
      ) : null}
    </div>
  );
}

/** Legacy `/insights` bookmarks → Dashboard (admin home / client home). */
export default function SparkInsights() {
  const { isClient } = useSparkRole();
  return <Navigate to={resolveInsightsRedirectTarget(isClient)} replace />;
}
