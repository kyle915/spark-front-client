import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Download,
  FileText,
  History,
  MessageSquare,
  Store,
  Target,
} from "lucide-react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { KpiExplainTrigger } from "@/components/ai/KpiExplanation";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import type { KpiMetric } from "@/lib/kpiExplain";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { CountReel } from "@/motion/CountReel";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { splitDeltaLabel } from "@/motion/sparklineMath";
import { useAlertStore } from "@/store/alertStore";
import { FusedKpiHeaderBand } from "./FusedKpiHeaderBand";
import type { FusedKpiDelta, FusedKpiTabItem } from "./fusedKpiTabs";
import ChartBlock from "./ChartBlock";
import { ChartToolsMenu, type ChartTool } from "./ChartToolsMenu";
import SparkInfoTip from "@/shared/SparkInfoTip";
import useSparkRole from "@/hooks/useSparkRole";
import { RankedBarList, RankedBarModeToggle } from "./RankedBarList";
import type { RankedDisplayMode } from "./rankedBarListMath";
import { FunnelConversionStrip } from "@/components/insights/FunnelConversionStrip";
import {
  completedWeekRows,
  perEvent,
  weeksWindowWithCurrent,
} from "@/lib/consumerBreakdown";
import {
  computePriorDateWindow,
  formatPercentDelta,
  formatPointDelta,
  type ReportChartMetric,
} from "@/components/pages/reports/programReportHelpers";
import { ProgramPerformanceStageQuery } from "@/api/queries/ProgramPerformanceStageQuery";
import type { ProgramPerformanceStageQuery as ProgramPerformanceStageQueryType } from "@api/queries/__generated__/ProgramPerformanceStageQuery.graphql";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import type { TenantSkuScorecardQuery as TenantSkuScorecardQueryType } from "@api/queries/__generated__/TenantSkuScorecardQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import {
  channelLensLabel,
  useChannelLensStore,
  type ChannelLens,
} from "@/store/channelLensStore";
import { RebookTopStoresBar } from "./RebookTopStoresBar";
import { pickTopStoresForWave, storeKeysByLabel } from "./rebookTopStores";
import {
  aggregateSkuSalesBreakdown,
  buildChannelBreakdownRows,
  buildChannelLensOptions,
  buildStageBreakdownCsv,
  DEFAULT_VISIBLE_BREAKDOWN_ROWS,
  formatFriendlyDateRange,
  formatStageExecutiveBrief,
  normalizeDeltaSublabel,
  sliceBreakdownRowsWithToggle,
  purchaseIntentBaseNote,
  stageHeaderCopy,
  unattributedConversionNoteCopy,
  unattributedSoldNoteCopy,
  type ActivityStageView,
  type PerformanceKpiTabKey,
  type SalesStageView,
  type StageKpiTabKey,
  type TenantChannelSplitData,
} from "./programPerformanceHelpers";
import { CanEdit } from "@/shared/ViewOnly";

const WeeklyPlot = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.WeeklyPlot,
  })),
);
const ConsumersPerWeek = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.ConsumersPerWeek,
  })),
);
const ConsumersByStore = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.ConsumersByStore,
  })),
);
const ConsumersByState = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.ConsumersByState,
  })),
);
const SamplesByProduct = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.SamplesByProduct,
  })),
);
const ConsumersPerEvent = lazy(() =>
  import("./ConsumerCharts").then((m) => ({
    default: m.ConsumersPerEvent,
  })),
);

const ACTIVITY_VIEWS: ReadonlyArray<{
  key: ActivityStageView;
  label: string;
  sampledOnly?: boolean;
}> = [
  { key: "velocity", label: "Weekly Trend" },
  { key: "stores", label: "Top Stores" },
  { key: "states", label: "By State" },
  { key: "products", label: "By Product", sampledOnly: true },
];

/** Short enough for the summary, KPIs and whole chart to share a 900px-tall screen. */
const STAGE_CHART_HEIGHT = 188;

const SALES_VIEWS: ReadonlyArray<{ key: SalesStageView; label: string }> = [
  { key: "products", label: "By Product" },
  { key: "retailers", label: "Top Retailers" },
];

function toUniformBandDelta(
  badge: { text: string; direction: "up" | "down" | "flat" } | null,
): FusedKpiDelta | null {
  if (!badge) return null;
  const { figure } = splitDeltaLabel(badge.text);
  return {
    direction: badge.direction,
    label: figure,
  };
}

/**
 * Resolves the distinct event count from a ConsumerBreakdown response so
 * multi-recap events never inflate `Events run` or skew `Avg / event`.
 * Falls back to `recaps` only when `events` is null/undefined (e.g. legacy mocks).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveDistinctEventCount(
  breakdown:
    | { readonly events?: number | null; readonly recaps?: number | null }
    | null
    | undefined,
): number {
  if (!breakdown) return 0;
  if (typeof breakdown.events === "number" && Number.isFinite(breakdown.events)) {
    return Math.max(0, breakdown.events);
  }
  return typeof breakdown.recaps === "number" && Number.isFinite(breakdown.recaps)
    ? Math.max(0, breakdown.recaps)
    : 0;
}

export interface ConversionBaseNote {
  /** Compact sub-note shown beneath Conversion % inside the KPI tile. */
  tileNote: string;
  /** Optional exclusion note explaining why eligible tastings differ from total sampled. */
  exclusionNote: string | null;
}

/**
 * What conversion is measured against. The base is samples handed out at
 * retail and on-premise demos (people sampled when a recap has no sample
 * count), so it can be higher or lower than the people sampled total.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatConversionBaseNote(args: {
  sold: number;
  convEngagements: number;
  totalSampled: number;
}): ConversionBaseNote {
  const { sold, convEngagements, totalSampled } = args;
  if (sold <= 0 || convEngagements <= 0) {
    return { tileNote: "retail & on-premise", exclusionNote: null };
  }
  if (totalSampled > 0 && convEngagements !== totalSampled) {
    return {
      tileNote: `${sold.toLocaleString("en-US")} sold / ${convEngagements.toLocaleString("en-US")} samples`,
      exclusionNote:
        convEngagements > totalSampled
          ? "Counts samples, and one person can take several"
          : "Retail & on-premise demos only",
    };
  }
  return {
    tileNote: `${sold.toLocaleString("en-US")} ÷ ${convEngagements.toLocaleString("en-US")}`,
    exclusionNote: null,
  };
}

/**
 * Plain-English formula descriptions shown in each KPI header tab's (?) popover.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const STAGE_KPI_INFO_TIPS: Record<PerformanceKpiTabKey, string> = {
  sampled:
    "Total consumers sampled across approved recaps dated within this window, excluding deleted requests and off-dashboard events.",
  sold: "Total retail and on-premise units reported sold on approved recaps dated within this window.",
  conversion:
    "Units sold ÷ consumers sampled on selling demos. Dry sampling events and festivals (where product is not sold at retail) are excluded from the denominator so conversion reflects true retail and on-premise sell-through.",
  activations:
    "Count of distinct completed events with approved recaps whose event date falls inside this window.",
  avg: "Consumers sampled ÷ distinct events run in this window, rounded to the nearest whole consumer per event.",
};

/**
 * Builds a tailored Ask Spark prompt for the active KPI tab, date window,
 * and optional territory scope so one click launches a context-rich query.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildStageAskSparkQuestion(args: {
  activeKpi: StageKpiTabKey;
  startDate: string;
  endDate: string;
  territoryLabel?: string | null;
  channel?: ChannelLens;
}): string {
  const { activeKpi, startDate, endDate, territoryLabel, channel } = args;
  const cleanScope = territoryLabel?.trim() ?? "";
  const scopeSuffix = cleanScope ? ` in ${cleanScope}` : "";
  const channelSuffix =
    channel && channel !== "all" ? ` for ${channelLensLabel(channel)}` : "";
  switch (activeKpi) {
    case "sold":
      return `What drove units sold${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which SKUs and retailers led sell-through?`;
    case "conversion":
      return `Why did sample-to-sale conversion perform the way it did${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which stores or SKUs drove it?`;
    case "engaged":
      return `How did people engaged and booth reach perform${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which venues led turnout?`;
    case "samples_per_hour":
      return `What drove samples per hour efficiency${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which field events had the strongest throughput?`;
    case "activations":
      return `How did our events run pace compare${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and where should we focus upcoming activations?`;
    case "avg":
      return `What drove average consumers sampled per event${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which ${channel === "field" ? "venues" : "stores"} outperformed?`;
    case "sampled":
    default:
      return `Why did consumers sampled trend the way it did${channelSuffix} from ${startDate} to ${endDate}${scopeSuffix}, and which ${channel === "field" ? "venues or states" : "stores or states"} drove the biggest shifts?`;
  }
}

export interface WeeklyBenchmarkSummary {
  avg: number;
  peak: number;
  aboveAvgCount: number;
  totalWeeks: number;
  priorAvg: number | null;
  unitLabel: string;
  noteText: string;
}

/**
 * Computes period weekly average & peak benchmark stats for the active
 * velocity metric directly from already-fetched `byWeek` rows.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computeWeeklyBenchmarkSummary(
  byWeek:
    | ReadonlyArray<{
        readonly weekStart?: string;
        readonly consumers: number;
        readonly recaps: number;
      }>
    | null
    | undefined,
  metric: ReportChartMetric,
  priorByWeek?:
    | ReadonlyArray<{
        readonly weekStart?: string;
        readonly consumers: number;
        readonly recaps: number;
      }>
    | null,
  today: Date = new Date(),
): WeeklyBenchmarkSummary | null {
  const extract = (
    rows:
      | ReadonlyArray<{
          readonly weekStart?: string;
          readonly consumers: number;
          readonly recaps: number;
        }>
      | null
      | undefined,
  ): number[] => {
    const completed = completedWeekRows(rows ?? [], today);
    if (completed.length === 0) return [];
    if (metric === "activations") return completed.map((w) => w.recaps);
    if (metric === "avg") {
      return completed.map((w) =>
        w.recaps > 0 ? Math.round(w.consumers / w.recaps) : 0,
      );
    }
    return completed.map((w) => w.consumers);
  };

  const values = extract(byWeek);
  if (values.length === 0 || !values.some((v) => v > 0)) return null;

  const avg = Math.round(
    values.reduce((sum, v) => sum + v, 0) / values.length,
  );
  const peak = Math.max(...values);
  const aboveAvgCount = values.filter((v) => v >= avg).length;

  const priorValues = extract(priorByWeek);
  const priorAvg =
    priorValues.length > 0 && priorValues.some((v) => v > 0)
      ? Math.round(
          priorValues.reduce((sum, v) => sum + v, 0) / priorValues.length,
        )
      : null;

  const unitLabel =
    metric === "activations"
      ? "recaps / wk"
      : metric === "avg"
        ? "sampled / event"
        : "sampled / wk";

  const priorPart =
    priorAvg !== null
      ? ` · Prior window avg: ${priorAvg.toLocaleString("en-US")}`
      : "";

  return {
    avg,
    peak,
    aboveAvgCount,
    totalWeeks: values.length,
    priorAvg,
    unitLabel,
    noteText: `Period benchmark: ${avg.toLocaleString("en-US")} ${unitLabel} (${aboveAvgCount} of ${values.length} ${values.length === 1 ? "week" : "weeks"} at or above avg · Peak ${peak.toLocaleString("en-US")}${priorPart}).`,
  };
}

/**
 * Builds the drill-down route when a user clicks a Product or Retailer bar row
 * inside ProgramPerformanceStage's sales/conversion breakdown.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildSalesRowDrilldownHref(
  view: SalesStageView,
  label: string,
  startDate: string,
  endDate: string,
): string | null {
  if (view === "retailers") {
    const name = extractRetailerBannerName(label) || label.trim();
    if (!name) return null;
    return `/reports?chain=${encodeURIComponent(name)}&from=${encodeURIComponent(startDate)}&to=${encodeURIComponent(endDate)}`;
  }
  const name = label.trim();
  if (!name) return null;
  return `/reports/sku-scorecard?sku=${encodeURIComponent(name)}`;
}

const StageKpiSourceTrigger: React.FC<{
  tenantId: string;
  metric: KpiMetric;
  year: number | null;
  label: string;
}> = ({ tenantId, metric, year, label }) => (
  <KpiExplainTrigger
    tenantId={tenantId}
    metric={metric}
    year={year}
    label={label}
    className="!w-5 h-5 inline-flex items-center justify-center !rounded-full bg-transparent border-0 p-0 transition-colors hover:bg-[var(--spark-surface-2)] focus-visible:outline focus-visible:outline-2"
  >
    <span
      className="inline-flex items-center justify-center"
      style={{ color: "var(--spark-text-meta)" }}
    >
      <FileText size={12.5} strokeWidth={1.75} aria-hidden="true" />
    </span>
  </KpiExplainTrigger>
);

export interface ProgramStagePurchaseIntent {
  rate: string;
  asked?: string | null;
  priorText?: string | null;
}

export interface ProgramStageSummary {
  readonly totalEvents: number;
  readonly stateCount: number;
  readonly totalSampled: number;
  readonly sold: number;
  readonly convPct: number | null;
  readonly avgPerEvent: number | null;
  readonly eventsOnly: boolean;
  readonly sellingApplies: boolean;
  readonly friendlyDates: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly copyBrief: () => Promise<void>;
  readonly exportCsv: () => void;
}

export interface ProgramPerformanceStageProps {
  tenantId: string;
  startDate: string;
  endDate: string;
  range?: "7d" | "30d" | "90d" | "ytd";
  rangeLabel: string;
  /** Optional header strip title when mounted as a standalone dashboard section (e.g. Client Home). */
  sectionTitle?: string;
  /** Optional right-aligned controls in the top header strip (e.g. synced horizon pills + deep-dive link). */
  headerControls?: React.ReactNode;
  /** Optional Purchase Intent summary surfaced cleanly beside the top KPI header strip. */
  purchaseIntent?: ProgramStagePurchaseIntent | null;
  /** When true and totalEvents === 0, collapse the empty stage behind a disclosure (new brand workspaces). */
  collapseWhenEmpty?: boolean;
  /** Client Home mode: hides header Copy brief / CSV / Ask Spark buttons and secondary funnel strip. */
  hideHeaderActions?: boolean;
  /** Publishes real approved metrics & export callbacks to Client Home for the plain sentence and Export menu. */
  onSummaryChange?: (summary: ProgramStageSummary) => void;
}

interface SalesExportSnapshot {
  mode: "sold" | "conversion";
  view: SalesStageView;
  breakdownHeader: string;
  rows: ReadonlyArray<{
    label: string;
    value: number;
    secondary?: string | number | null;
  }>;
  sampledProducts: ReadonlyArray<{
    label: string;
    value: number;
    secondary?: string | number | null;
  }>;
}

const SalesAndConversionStageBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  mode: "sold" | "conversion";
  view: SalesStageView;
  reportedSold?: number;
  onSwitchToSampledProducts?: () => void;
  onExportSnapshot?: (snapshot: SalesExportSnapshot) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  mode,
  view,
  reportedSold,
  onSwitchToSampledProducts,
  onExportSnapshot,
}) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [barMode, setBarMode] = useState<RankedDisplayMode>("absolute");
  const [expandedListKey, setExpandedListKey] = useState<string | null>(null);
  const [sampledPanelOverride, setSampledPanelOverride] = useState<
    boolean | null
  >(null);
  const [showAllSampledSkus, setShowAllSampledSkus] = useState(false);

  const data = useLazyLoadQuery<TenantSkuScorecardQueryType>(
    TenantSkuScorecardQuery,
    {
      tenantId,
      startDate,
      endDate,
      limit: 200,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const scorecard = data.tenantSkuScorecard;
  const aggregated = useMemo(
    () =>
      aggregateSkuSalesBreakdown(scorecard?.items ?? [], {
        unattributedUnitsSold: scorecard?.unattributedUnitsSold ?? 0,
        totalReportedSold: reportedSold,
        retailers: scorecard?.retailers ?? undefined,
      }),
    [
      scorecard?.items,
      scorecard?.unattributedUnitsSold,
      scorecard?.retailers,
      reportedSold,
    ],
  );

  const rows =
    mode === "sold"
      ? view === "retailers"
        ? aggregated.byRetailerSold
        : aggregated.byProductSold
      : view === "retailers"
        ? aggregated.byRetailerConversion
        : aggregated.byProductConversion;

  useEffect(() => {
    onExportSnapshot?.({
      mode,
      view,
      breakdownHeader: view === "retailers" ? "Retailer" : "Product",
      rows: rows.map((r) => ({
        label: r.label,
        value: r.value,
        secondary: r.secondary ?? null,
      })),
      sampledProducts: aggregated.byProductSampled.map((r) => ({
        label: r.label,
        value: r.value,
        secondary: r.secondary ?? null,
      })),
    });
  }, [mode, view, rows, aggregated.byProductSampled, onExportSnapshot]);

  if (rows.length === 0) {
    return (
      <Suspense fallback={<PanelSkeleton label="Loading breakdown" />}>
        {mode === "sold" ? (
          <SamplesByProduct
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
          />
        ) : (
          <ConsumersByStore
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            metric="sampled"
          />
        )}
      </Suspense>
    );
  }

  const isConversion = mode === "conversion";
  const listKey = `${mode}:${view}`;
  const showAllRows = expandedListKey === listKey;
  const sliced = sliceBreakdownRowsWithToggle(rows, showAllRows);
  const nounPlural = view === "retailers" ? "retailers" : "SKUs";
  const fullTotal = isConversion
    ? undefined
    : view === "products"
      ? aggregated.productSoldTotal
      : aggregated.retailerSoldTotal;

  const categoryHeader = view === "retailers" ? "Retailer" : "Product";
  const valueHeader = isConversion ? "Conversion %" : "Units sold";
  const secondaryHeader =
    isConversion && view === "products" && aggregated.attributedSold === 0
      ? "Samples"
      : isConversion
        ? "Units sold"
        : "Samples";
  const blockTitle = isConversion
    ? view === "retailers"
      ? "Conversion rate by retailer"
      : "Conversion rate by product"
    : view === "retailers"
      ? "Units sold by retailer"
      : "Units sold by product";

  const tableRows = rows.map((r) => ({
    label: r.label,
    value: isConversion ? `${r.value.toFixed(1)}%` : r.value,
    secondary: r.secondary,
  }));

  const unattributedNote =
    mode === "sold" && view === "products"
      ? unattributedSoldNoteCopy({
          attributedSold: aggregated.attributedSold,
          unattributedSold: aggregated.unattributedSold,
          productSoldTotal: aggregated.productSoldTotal,
        })
      : null;

  const conversionNote =
    mode === "conversion" && view === "products"
      ? unattributedConversionNoteCopy({
          attributedSold: aggregated.attributedSold,
          unattributedSold: aggregated.unattributedSold,
          productSoldTotal: aggregated.productSoldTotal,
        })
      : null;

  const showSampledCompanion =
    Boolean(unattributedNote) &&
    aggregated.byProductSampled.length > 0 &&
    (sampledPanelOverride ?? aggregated.mostlyUnattributed);
  const sampledSlice = sliceBreakdownRowsWithToggle(
    aggregated.byProductSampled,
    showAllSampledSkus,
  );

  return (
    <div className="space-y-3">
      <ChartBlock
        title={blockTitle}
        height={240}
        autoHeight
        categoryHeader={categoryHeader}
        valueHeader={valueHeader}
        secondaryHeader={secondaryHeader}
        tableRows={tableRows}
        headerAction={
          !isConversion ? (
            <RankedBarModeToggle
              mode={barMode}
              onChange={setBarMode}
              ariaLabel={`${blockTitle} display mode`}
            />
          ) : null
        }
      >
        <div className="space-y-2.5">
          <RankedBarList
            rows={sliced.visibleRows}
            total={fullTotal}
            mode={isConversion ? "absolute" : barMode}
            nonAdditive={isConversion}
            ariaLabel={blockTitle}
            formatValue={
              isConversion
                ? (n) => `${n.toFixed(1)}%`
                : (n) => n.toLocaleString("en-US")
            }
            onRowSelect={(row) => {
              if (row.quiet) return;
              const href = buildSalesRowDrilldownHref(
                view,
                row.label,
                startDate,
                endDate,
              );
              if (href) navigate(href);
            }}
            renderRowAction={
              view === "retailers"
                ? (row) => {
                    if (row.quiet) return null;
                    const banner =
                      extractRetailerBannerName(row.label) || row.label.trim();
                    if (!banner) return null;
                    return (
                      <CanEdit>
                      <button
                        type="button"
                        onClick={() =>
                          useBuyerPackStore.getState().openBuyerPack({
                            retailer: banner,
                            tenantId,
                            startDate,
                            endDate,
                            autoGenerate: true,
                          })
                        }
                        className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
                        title={`Build a 1-click Buyer Pitch Pack for ${banner}`}
                      >
                        Build Buyer Pack
                      </button>
                      </CanEdit>
                    );
                  }
                : undefined
            }
          />

          {sliced.totalNamedCount > DEFAULT_VISIBLE_BREAKDOWN_ROWS ? (
            <div className="flex items-center justify-between pt-1">
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {showAllRows
                  ? `Showing all ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`
                  : `Showing top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS} of ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`}
              </span>
              <button
                type="button"
                onClick={() =>
                  setExpandedListKey(showAllRows ? null : listKey)
                }
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer"
              >
                {showAllRows
                  ? `Show top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS}`
                  : `Show all ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`}
              </button>
            </div>
          ) : null}
        </div>
      </ChartBlock>

      {conversionNote ? (
        <div
          data-unattributed-conversion-note="true"
          className="rounded-lg px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb), 0.025)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-secondary)",
          }}
        >
          <p className="m-0 leading-relaxed min-w-0 flex-1">{conversionNote}</p>
        </div>
      ) : null}

      {unattributedNote ? (
        <div
          data-unattributed-sold-note="true"
          className="rounded-lg px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb), 0.025)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-secondary)",
          }}
        >
          <p className="m-0 leading-relaxed min-w-0 flex-1">
            {unattributedNote}
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {aggregated.byProductSampled.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setSampledPanelOverride(!showSampledCompanion)
                }
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {showSampledCompanion
                  ? "Hide sampled SKUs"
                  : `Show all ${aggregated.byProductSampled.length.toLocaleString("en-US")} sampled SKUs`}
              </button>
            ) : null}
            {onSwitchToSampledProducts ? (
              <button
                type="button"
                onClick={onSwitchToSampledProducts}
                className="inline-flex items-center gap-1 text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline underline-offset-4 whitespace-nowrap"
                style={{ color: "var(--spark-text)" }}
              >
                <span>View Samples by Product</span>
                <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {showSampledCompanion ? (
        <div
          data-sampled-skus-companion="true"
          className="rounded-xl p-4 space-y-2.5"
          style={{
            background: "var(--spark-surface, transparent)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h4
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                All sampled SKUs ({aggregated.byProductSampled.length.toLocaleString("en-US")})
              </h4>
              <p
                className="text-xs m-0 mt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Samples distributed per SKU in this window, including demos logged as a combined sales total
              </p>
            </div>
            <span
              className="text-xs font-medium tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {aggregated.productSampledTotal.toLocaleString("en-US")} total samples
            </span>
          </div>

          <RankedBarList
            rows={sampledSlice.visibleRows}
            total={aggregated.productSampledTotal}
            mode="absolute"
            ariaLabel="All sampled SKUs in this window"
            formatValue={(n) => n.toLocaleString("en-US")}
            onRowSelect={(row) => {
              if (row.quiet) return;
              const href = buildSalesRowDrilldownHref(
                "products",
                row.label,
                startDate,
                endDate,
              );
              if (href) navigate(href);
            }}
          />

          {sampledSlice.totalNamedCount > DEFAULT_VISIBLE_BREAKDOWN_ROWS ? (
            <div className="flex items-center justify-between pt-1">
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {showAllSampledSkus
                  ? `Showing all ${sampledSlice.totalNamedCount.toLocaleString("en-US")} SKUs`
                  : `Showing top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS} of ${sampledSlice.totalNamedCount.toLocaleString("en-US")} SKUs`}
              </span>
              <button
                type="button"
                onClick={() => setShowAllSampledSkus((v) => !v)}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer"
              >
                {showAllSampledSkus
                  ? `Show top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS}`
                  : `Show all ${sampledSlice.totalNamedCount.toLocaleString("en-US")} SKUs`}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "retailers" ? (
        <CanEdit>
        <RebookTopStoresBar
          storeNames={pickTopStoresForWave(
            rows
              .filter((r) => !r.quiet)
              .map((r) => ({
                label: r.label,
                sold: isConversion ? null : r.value,
                unitsPerHour: isConversion ? r.value : null,
              })),
          )}
          noun="top-converting retailers"
          compact
        />
        </CanEdit>
      ) : null}

      <div className="flex items-center justify-end">
        <Link
          to="/reports/sku-scorecard"
          className="inline-flex items-center gap-1 text-xs font-medium no-underline hover:underline underline-offset-4"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <span>Open full SKU scorecard</span>
          <ArrowRight size={12.5} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
};

export const ChannelComparisonStrip: React.FC<{
  split: TenantChannelSplitData;
  onSelectLens?: (lens: ChannelLens) => void;
  className?: string;
}> = ({ split, onSelectLens, className = "" }) => {
  const storeRecaps = split.retailRecaps + split.onpremRecaps;
  const isRetailVsOnpremOnly =
    split.fieldRecaps === 0 && split.retailRecaps > 0 && split.onpremRecaps > 0;

  const leftLens: ChannelLens = isRetailVsOnpremOnly ? "retail" : "store";
  const rightLens: ChannelLens = isRetailVsOnpremOnly ? "onprem" : "field";
  const leftTestId = isRetailVsOnpremOnly
    ? "channel-lane-retail"
    : "channel-lane-store";
  const rightTestId = isRetailVsOnpremOnly
    ? "channel-lane-onprem"
    : "channel-lane-field";
  const leftTitle = isRetailVsOnpremOnly
    ? "In-Store Retail"
    : "In-Store & On-Premise";
  const rightTitle = isRetailVsOnpremOnly ? "On-Premise" : "Field Events";
  const leftCount = isRetailVsOnpremOnly ? split.retailRecaps : storeRecaps;
  const rightCount = isRetailVsOnpremOnly
    ? split.onpremRecaps
    : split.fieldRecaps;

  const leftMetrics: ReadonlyArray<{ label: string; value: string }> =
    isRetailVsOnpremOnly
      ? [
          {
            label: "Sampled",
            value: split.retailSampled.toLocaleString("en-US"),
          },
          {
            label: "Units sold",
            value:
              split.retailUnitsSold > 0
                ? split.retailUnitsSold.toLocaleString("en-US")
                : "—",
          },
          {
            label: "Conversion %",
            value:
              split.retailConversionPct != null
                ? `${split.retailConversionPct.toFixed(1)}%`
                : "—",
          },
          {
            label: "Doors hit",
            value: split.retailDoorsHit.toLocaleString("en-US"),
          },
        ]
      : [
          {
            label: "Sampled",
            value: split.storeSampled.toLocaleString("en-US"),
          },
          {
            label: "Units sold",
            value:
              split.storeUnitsSold > 0
                ? split.storeUnitsSold.toLocaleString("en-US")
                : "—",
          },
          {
            label: "Conversion %",
            value:
              split.storeConversionPct != null
                ? `${split.storeConversionPct.toFixed(1)}%`
                : "—",
          },
          {
            label: "Doors hit",
            value: split.storeDoorsHit.toLocaleString("en-US"),
          },
          ...(split.onpremAccountSpend > 0
            ? [
                {
                  label: "Tab spend",
                  value: `$${Math.round(split.onpremAccountSpend).toLocaleString("en-US")}`,
                },
              ]
            : []),
        ];

  const rightMetrics: ReadonlyArray<{ label: string; value: string }> =
    isRetailVsOnpremOnly
      ? [
          {
            label: "Sampled",
            value: split.onpremSampled.toLocaleString("en-US"),
          },
          {
            label: "Units sold",
            value:
              split.onpremUnitsSold > 0
                ? split.onpremUnitsSold.toLocaleString("en-US")
                : "—",
          },
          {
            label: "Conversion %",
            value:
              split.onpremConversionPct != null
                ? `${split.onpremConversionPct.toFixed(1)}%`
                : "—",
          },
          {
            label: "Accounts hit",
            value: split.onpremAccountsHit.toLocaleString("en-US"),
          },
          ...(split.onpremAccountSpend > 0
            ? [
                {
                  label: "Tab spend",
                  value: `$${Math.round(split.onpremAccountSpend).toLocaleString("en-US")}`,
                },
              ]
            : []),
        ]
      : [
          {
            label: "Sampled",
            value: split.fieldSampled.toLocaleString("en-US"),
          },
          {
            label: "People engaged",
            value: split.fieldPeopleEngaged.toLocaleString("en-US"),
          },
          {
            label: "Samples / hr",
            value:
              split.fieldSamplesPerHour != null
                ? split.fieldSamplesPerHour.toFixed(1)
                : "—",
          },
          {
            label: "Avg / event",
            value:
              split.fieldAvgPerEvent != null
                ? Math.round(split.fieldAvgPerEvent).toLocaleString("en-US")
                : "—",
          },
          {
            label: "Events run",
            value: split.fieldEvents.toLocaleString("en-US"),
          },
        ];

  const renderLane = (lane: {
    testId: string;
    lens: ChannelLens;
    title: string;
    count: number;
    metrics: ReadonlyArray<{ label: string; value: string }>;
    icon: React.ReactNode;
    padClass: string;
  }) => {
    const inner = (
      <>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 shrink-0">
            {lane.icon}
            <span
              className="text-xs font-semibold whitespace-nowrap"
              style={{ color: "var(--spark-text)" }}
            >
              {lane.title}
            </span>
            <span
              className="text-xs tab-num whitespace-nowrap"
              style={{ color: "var(--spark-text-meta)" }}
            >
              ({lane.count.toLocaleString("en-US")}{" "}
              {lane.count === 1 ? "recap" : "recaps"})
            </span>
          </span>
          <dl className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tab-num">
            {lane.metrics.map((m) => (
              <div
                key={m.label}
                className="inline-flex items-baseline gap-1 min-w-0"
              >
                <dt style={{ color: "var(--spark-text-meta)" }}>{m.label}</dt>
                <dd
                  className="m-0 font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {onSelectLens ? (
          <span
            className="inline-flex items-center gap-1 text-xs font-medium shrink-0 opacity-70 group-hover:opacity-100 transition-opacity"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <span>Focus</span>
            <ArrowRight size={11.5} strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : null}
      </>
    );

    if (onSelectLens) {
      return (
        <button
          type="button"
          data-testid={lane.testId}
          onClick={() => onSelectLens(lane.lens)}
          className={`group w-full text-left py-1.5 ${lane.padClass} flex flex-wrap items-center justify-between gap-x-3 gap-y-1 cursor-pointer bg-transparent border-0 rounded-[6px] transition-colors hover:bg-[var(--spark-surface-2)] active:scale-[0.995]`}
          title={`Focus on ${lane.title} metrics`}
        >
          {inner}
        </button>
      );
    }

    return (
      <div
        data-testid={lane.testId}
        className={`w-full text-left py-1.5 ${lane.padClass} flex flex-wrap items-center justify-between gap-x-3 gap-y-1`}
      >
        {inner}
      </div>
    );
  };

  return (
    <div
      data-testid="channel-comparison-strip"
      aria-label="Channel performance comparison"
      className={`px-4 py-2 sm:px-5 ${className}`.trim()}
      style={{
        borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        background: "rgba(var(--spark-ink-rgb), 0.015)",
      }}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--spark-hairline,var(--spark-border))]">
        {renderLane({
          testId: leftTestId,
          lens: leftLens,
          title: leftTitle,
          count: leftCount,
          metrics: leftMetrics,
          icon: (
            <Store
              size={13}
              strokeWidth={1.75}
              className="shrink-0"
              style={{ color: "var(--spark-text-secondary)" }}
              aria-hidden="true"
            />
          ),
          padClass: "md:pr-4",
        })}
        {renderLane({
          testId: rightTestId,
          lens: rightLens,
          title: rightTitle,
          count: rightCount,
          metrics: rightMetrics,
          icon: (
            <Compass
              size={13}
              strokeWidth={1.75}
              className="shrink-0"
              style={{ color: "var(--spark-text-secondary)" }}
              aria-hidden="true"
            />
          ),
          padClass: "md:pl-4",
        })}
      </div>
    </div>
  );
};

const ChannelFilteredBreakdownBlock: React.FC<{
  title: string;
  categoryHeader: string;
  valueHeader: string;
  secondaryHeader: string;
  emptyMessage: string;
  nounPlural: string;
  rows: ReadonlyArray<{
    readonly label: string;
    readonly kind: string;
    readonly consumers: number;
    readonly recaps: number;
  }>;
  metric: ReportChartMetric;
  missingLabel: string;
}> = ({
  title,
  categoryHeader,
  valueHeader,
  secondaryHeader,
  emptyMessage,
  nounPlural,
  rows,
  metric,
  missingLabel,
}) => {
  const [barMode, setBarMode] = useState<RankedDisplayMode>("absolute");
  const [showAll, setShowAll] = useState(false);
  const built = useMemo(
    () => buildChannelBreakdownRows(rows, metric, missingLabel),
    [rows, metric, missingLabel],
  );
  const sliced = sliceBreakdownRowsWithToggle(built.rows, showAll);
  const nonAdditive = metric === "avg";

  if (built.rows.length === 0) {
    return (
      <div
        className="rounded-xl px-4 py-8 text-center text-xs"
        style={{
          background: "rgba(var(--spark-ink-rgb), 0.02)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
          color: "var(--spark-text-meta)",
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <ChartBlock
      title={title}
      height={240}
      autoHeight
      categoryHeader={categoryHeader}
      valueHeader={valueHeader}
      secondaryHeader={secondaryHeader}
      tableRows={built.rows.map((r) => ({
        label: r.label,
        value: r.value,
        secondary: r.secondary,
      }))}
      headerAction={
        !nonAdditive ? (
          <RankedBarModeToggle
            mode={barMode}
            onChange={setBarMode}
            ariaLabel={`${title} display mode`}
          />
        ) : null
      }
    >
      <div className="space-y-2.5">
        <RankedBarList
          rows={sliced.visibleRows}
          total={nonAdditive ? undefined : built.total}
          mode={nonAdditive ? "absolute" : barMode}
          nonAdditive={nonAdditive}
          ariaLabel={title}
          formatValue={(n) => n.toLocaleString("en-US")}
        />
        {sliced.totalNamedCount > DEFAULT_VISIBLE_BREAKDOWN_ROWS ? (
          <div className="flex items-center justify-between pt-1">
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {showAll
                ? `Showing all ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`
                : `Showing top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS} of ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`}
            </span>
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer"
            >
              {showAll
                ? `Show top ${DEFAULT_VISIBLE_BREAKDOWN_ROWS}`
                : `Show all ${sliced.totalNamedCount.toLocaleString("en-US")} ${nounPlural}`}
            </button>
          </div>
        ) : null}
      </div>
    </ChartBlock>
  );
};

const ProgramPerformanceStageInner: React.FC<ProgramPerformanceStageProps> = ({
  tenantId,
  startDate,
  endDate,
  range,
  rangeLabel,
  sectionTitle,
  headerControls,
  purchaseIntent,
  collapseWhenEmpty = false,
  hideHeaderActions = false,
  onSummaryChange,
}) => {
  const { isAdmin: isStaffView } = useSparkRole();
  const activeChannel = useChannelLensStore((s) => s.lens);
  const setLens = useChannelLensStore((s) => s.setLens);
  const showAlert = useAlertStore((s) => s.showAlert);
  const [activeKpi, setActiveKpi] = useState<StageKpiTabKey>("sampled");
  const [activityView, setActivityView] =
    useState<ActivityStageView>("velocity");
  const [salesView, setSalesView] = useState<SalesStageView>("products");
  const [showBenchmark, setShowBenchmark] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const salesExportRef = useRef<SalesExportSnapshot | null>(null);
  const handleSalesExportSnapshot = useCallback(
    (snapshot: SalesExportSnapshot) => {
      salesExportRef.current = snapshot;
    },
    [],
  );

  useEffect(
    () => () => {
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    [],
  );
  const defaultComparePrior = range !== "7d";
  const [comparePriorOverride, setComparePriorOverride] = useState<{
    range: ProgramPerformanceStageProps["range"];
    value: boolean;
  } | null>(null);
  const comparePrior =
    comparePriorOverride && comparePriorOverride.range === range
      ? comparePriorOverride.value
      : defaultComparePrior;
  const toggleComparePrior = () => {
    setComparePriorOverride({ range, value: !comparePrior });
  };
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const priorWin = useMemo(
    () => computePriorDateWindow(startDate, endDate),
    [startDate, endDate],
  );
  const stageVariables = {
    tenantId,
    startDate,
    endDate,
    priorStartDate: priorWin?.startDate ?? startDate,
    priorEndDate: priorWin?.endDate ?? endDate,
    hasPrior: Boolean(priorWin),
    ...territoryArgs,
    ...(activeChannel !== "all" ? { channel: activeChannel } : {}),
  } as ProgramPerformanceStageQueryType["variables"];
  const stageData = useLazyLoadQuery<ProgramPerformanceStageQueryType>(
    ProgramPerformanceStageQuery,
    stageVariables,
    { fetchPolicy: "store-or-network" },
  );
  const breakdown = stageData.currentBreakdown ?? null;
  const priorBreakdown = stageData.priorBreakdown ?? null;
  const conv = stageData.tenantConversionKpis;
  const channelSplit: TenantChannelSplitData | null =
    (
      stageData as {
        readonly tenantChannelSplit?: TenantChannelSplitData | null;
      }
    ).tenantChannelSplit ?? null;

  const isFieldLens = activeChannel === "field";
  const eventsOnly = Boolean(
    channelSplit &&
      channelSplit.fieldRecaps > 0 &&
      channelSplit.retailRecaps === 0 &&
      channelSplit.onpremRecaps === 0,
  );
  const sellingApplies = !eventsOnly && (
    channelSplit == null ||
    channelSplit.retailRecaps + channelSplit.onpremRecaps > 0 ||
    (conv?.sold ?? 0) > 0
  );
  const hideSalesMetrics = isFieldLens || eventsOnly;
  const effectiveKpi: StageKpiTabKey = hideSalesMetrics
    ? activeKpi === "sold" || activeKpi === "conversion"
      ? "sampled"
      : activeKpi
    : activeKpi === "engaged" || activeKpi === "samples_per_hour"
      ? "sampled"
      : activeKpi;

  const totalSampled = breakdown?.total ?? 0;
  const totalRecaps = breakdown?.recaps ?? 0;
  const totalEvents = resolveDistinctEventCount(breakdown);
  const avgPerEvent = perEvent(totalSampled, totalEvents);

  const priorSampled = priorWin ? (priorBreakdown?.total ?? null) : null;
  const priorEvents =
    priorWin && priorBreakdown ? resolveDistinctEventCount(priorBreakdown) : null;
  const priorAvg =
    priorWin && priorBreakdown
      ? perEvent(priorBreakdown.total, resolveDistinctEventCount(priorBreakdown))
      : null;
  const priorLabel = priorWin?.shortLabel ?? "prior period";
  const comparisonLabel = normalizeDeltaSublabel(range, priorLabel);
  const friendlyDates = useMemo(
    () => formatFriendlyDateRange(startDate, endDate),
    [startDate, endDate],
  );

  const sold = conv?.sold ?? 0;
  const convEngagements = conv?.engagements ?? 0;
  const convPct =
    conv?.pct != null && sold > 0 && convEngagements > 0 ? conv.pct : null;
  const conversionBase = useMemo(
    () =>
      formatConversionBaseNote({
        sold,
        convEngagements,
        totalSampled,
      }),
    [sold, convEngagements, totalSampled],
  );
  const engagedCount = Math.max(
    totalSampled + (conv?.dryEngagements ?? 0),
    convEngagements,
    totalSampled,
  );

  const explainYear = useMemo(() => {
    const parsed = Number(endDate.slice(0, 4));
    return Number.isFinite(parsed) && parsed >= 2020 ? parsed : null;
  }, [endDate]);

  const lensOptions = useMemo(
    () => buildChannelLensOptions(channelSplit),
    [channelSplit],
  );
  const storeRecapsCount =
    (channelSplit?.retailRecaps ?? 0) + (channelSplit?.onpremRecaps ?? 0);
  const hasBothRetailAndOnprem =
    (channelSplit?.retailRecaps ?? 0) > 0 &&
    (channelSplit?.onpremRecaps ?? 0) > 0;
  const hasStoreAndField =
    storeRecapsCount > 0 && (channelSplit?.fieldRecaps ?? 0) > 0;
  const showChannelLensBar =
    channelSplit?.hasMultipleChannels ??
    // The split did not load: keep a way out of a filter that is already on.
    activeChannel !== "all";
  const singleChannelFiltered =
    activeChannel !== "all" && channelSplit != null && !channelSplit.hasMultipleChannels;
  useEffect(() => {
    if (singleChannelFiltered) setLens("all");
  }, [singleChannelFiltered, setLens]);
  const showStoreSubPills =
    hasBothRetailAndOnprem &&
    hasStoreAndField &&
    (activeChannel === "store" ||
      activeChannel === "retail" ||
      activeChannel === "onprem");

  const primaryLensButtons = useMemo<
    ReadonlyArray<{ key: ChannelLens; label: string; count: number | null }>
  >(() => {
    if (lensOptions.length === 0) {
      return activeChannel !== "all"
        ? [
            {
              key: "all",
              label: "All",
              count: channelSplit ? channelSplit.totalRecaps : null,
            },
            {
              key: activeChannel,
              label: channelLensLabel(activeChannel),
              count: null,
            },
          ]
        : [];
    }
    if (!hasStoreAndField && hasBothRetailAndOnprem) {
      return [
        {
          key: "all",
          label: "All",
          count: channelSplit?.totalRecaps ?? storeRecapsCount,
        },
        {
          key: "retail",
          label: "In-Store",
          count: channelSplit?.retailRecaps ?? 0,
        },
        {
          key: "onprem",
          label: "On-Premise",
          count: channelSplit?.onpremRecaps ?? 0,
        },
      ];
    }
    return lensOptions
      .filter((opt) => !opt.isSubOption)
      .map((opt) => ({
        key: opt.key,
        label: opt.label,
        count: opt.count,
      }));
  }, [
    lensOptions,
    activeChannel,
    channelSplit,
    hasStoreAndField,
    hasBothRetailAndOnprem,
    storeRecapsCount,
  ]);

  const primaryLensOptions = useMemo<readonly LeafTabOption<ChannelLens>[]>(
    () =>
      primaryLensButtons.map((opt) => ({
        key: opt.key,
        label: opt.label,
        count: opt.count,
        testId: `channel-lens-pill-${opt.key}`,
      })),
    [primaryLensButtons],
  );

  const hasStorePrimaryOption = primaryLensButtons.some(
    (opt) => opt.key === "store",
  );
  const selectedPrimaryLens: ChannelLens =
    hasStorePrimaryOption &&
    (activeChannel === "store" ||
      activeChannel === "retail" ||
      activeChannel === "onprem")
      ? "store"
      : !hasStoreAndField && activeChannel === "store"
        ? "all"
        : activeChannel;

  const storeSubPillOptions = useMemo<
    readonly LeafTabOption<"store" | "retail" | "onprem">[]
  >(
    () =>
      channelSplit
        ? [
            {
              key: "store",
              label: "All store",
              count: storeRecapsCount,
              testId: "channel-subpill-store",
            },
            {
              key: "retail",
              label: "In-Store",
              count: channelSplit.retailRecaps,
              testId: "channel-subpill-retail",
            },
            {
              key: "onprem",
              label: "On-Premise",
              count: channelSplit.onpremRecaps,
              testId: "channel-subpill-onprem",
            },
          ]
        : [],
    [channelSplit, storeRecapsCount],
  );

  const kpiTabs = useMemo<FusedKpiTabItem[]>(() => {
    if (hideSalesMetrics) {
      const fieldPeopleEngaged =
        channelSplit?.fieldPeopleEngaged ?? totalSampled;
      const samplesPerHr = channelSplit?.fieldSamplesPerHour ?? null;
      const fieldHours = channelSplit?.fieldHours ?? 0;
      const fieldIntentPct = channelSplit?.fieldPurchaseIntentPct ?? null;
      const fieldVenuesHit = channelSplit?.fieldVenuesHit ?? 0;
      const throughputNoteParts: string[] = [];
      if (fieldHours > 0) {
        throughputNoteParts.push(`${fieldHours.toFixed(0)} hrs`);
      }
      if (fieldIntentPct != null) {
        throughputNoteParts.push(`${Math.round(fieldIntentPct)}% intent`);
      }
      const throughputNote =
        throughputNoteParts.length > 0
          ? throughputNoteParts.join(" · ")
          : "field event throughput";

      return [
        {
          key: "sampled",
          label: "Consumers sampled",
          figure: <CountReel value={totalSampled} />,
          delta: toUniformBandDelta(
            formatPercentDelta(totalSampled, priorSampled, priorLabel),
          ),
          note: `${totalRecaps.toLocaleString("en-US")} approved ${totalRecaps === 1 ? "recap" : "recaps"}`,
          title: "Plot field consumers sampled over time and top venues",
          infoTip: STAGE_KPI_INFO_TIPS.sampled,
          explainSlot: (
            <StageKpiSourceTrigger
              tenantId={tenantId}
              metric="consumers_reached"
              year={explainYear}
              label="Consumers sampled"
            />
          ),
        },
        {
          key: "engaged",
          label: "People engaged",
          figure:
            fieldPeopleEngaged > 0 ? (
              <CountReel value={fieldPeopleEngaged} />
            ) : (
              "—"
            ),
          note:
            fieldVenuesHit > 0
              ? `${fieldVenuesHit.toLocaleString("en-US")} ${fieldVenuesHit === 1 ? "venue" : "venues"} hit`
              : "field event reach",
          title: "Total people engaged across approved field events",
          infoTip:
            "Total people engaged across approved field events and festivals in this window, including booth interactions alongside samples poured.",
        },
        {
          key: "samples_per_hour",
          label: "Samples / hr",
          figure: samplesPerHr != null ? samplesPerHr.toFixed(1) : "—",
          note: throughputNote,
          title: "Average samples distributed per active field event hour",
          infoTip:
            "Field samples distributed divided by total logged shift hours across approved field events in this window.",
        },
        {
          key: "activations",
          label: "Field events",
          figure: <CountReel value={totalEvents} />,
          delta: toUniformBandDelta(
            formatPercentDelta(totalEvents, priorEvents, priorLabel),
          ),
          note:
            totalRecaps > totalEvents
              ? `across ${totalRecaps.toLocaleString("en-US")} recaps`
              : "approved field activations",
          title: "Plot approved field events run per week and top venues",
          infoTip: STAGE_KPI_INFO_TIPS.activations,
          explainSlot: (
            <StageKpiSourceTrigger
              tenantId={tenantId}
              metric="total_engagements"
              year={explainYear}
              label="Field events"
            />
          ),
        },
        {
          key: "avg",
          label: "Avg / event",
          figure: avgPerEvent != null ? <CountReel value={avgPerEvent} /> : "—",
          delta: toUniformBandDelta(
            formatPercentDelta(avgPerEvent, priorAvg, priorLabel),
          ),
          note: "sampled per field event",
          title: "Plot average sampled per field event",
          infoTip: STAGE_KPI_INFO_TIPS.avg,
        },
      ];
    }

    const onpremSpend = channelSplit?.onpremAccountSpend ?? 0;
    const onpremAccounts = channelSplit?.onpremAccountsHit ?? 0;
    const unitsSoldNote =
      sold <= 0
        ? "No units sold recorded in approved recaps"
        : activeChannel === "onprem" && onpremSpend > 0
          ? `$${Math.round(onpremSpend).toLocaleString("en-US")} tab spend${onpremAccounts > 0 ? ` · ${onpremAccounts.toLocaleString("en-US")} ${onpremAccounts === 1 ? "account" : "accounts"}` : ""}`
          : activeChannel === "store" && onpremSpend > 0
            ? `$${Math.round(onpremSpend).toLocaleString("en-US")} tab spend · retail & on-prem`
            : activeChannel === "retail"
              ? "in-store retail recaps"
              : activeChannel === "onprem"
                ? "on-premise recaps"
                : "retail & on-premise recaps";

    // Same recaps as units sold, so the two always belong together.
    const demosWithSales = conv?.recaps ?? 0;
    const unitsPerDemo =
      sold > 0 && demosWithSales > 0 ? (sold / demosWithSales).toFixed(1) : null;

    return [
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: <CountReel value={totalSampled} />,
        delta: toUniformBandDelta(
          formatPercentDelta(totalSampled, priorSampled, priorLabel),
        ),
        note: `${totalRecaps.toLocaleString("en-US")} approved ${totalRecaps === 1 ? "recap" : "recaps"}`,
        title: "Plot consumers sampled over time and top splits",
        infoTip: STAGE_KPI_INFO_TIPS.sampled,
        explainSlot: (
          <StageKpiSourceTrigger
            tenantId={tenantId}
            metric="consumers_reached"
            year={explainYear}
            label="Consumers sampled"
          />
        ),
      },
      ...(sellingApplies
        ? [
            {
              key: "sold" as const,
              label: "Units sold",
              figure: sold > 0 ? <CountReel value={sold} /> : "—",
              delta: toUniformBandDelta(
                formatPercentDelta(sold, conv?.previousSold, priorLabel),
              ),
              note: unitsPerDemo
                ? `${unitsPerDemo} per demo · ${unitsSoldNote}`
                : unitsSoldNote,
              title: "Inspect units sold by product and retailer",
              infoTip: STAGE_KPI_INFO_TIPS.sold,
              explainSlot: (
                <StageKpiSourceTrigger
                  tenantId={tenantId}
                  metric="products_sold"
                  year={explainYear}
                  label="Units sold"
                />
              ),
            },
            {
              key: "conversion" as const,
              label: "Conversion %",
              figure: convPct != null ? `${convPct.toFixed(1)}%` : "—",
              delta: toUniformBandDelta(
                formatPointDelta(convPct, conv?.previousPct, priorLabel),
              ),
              note:
                sold <= 0
                  ? "Waiting on units sold"
                  : conversionBase.exclusionNote ? (
                    <span
                      data-testid="conversion-eligible-base-note"
                      title={`${conversionBase.tileNote} · ${conversionBase.exclusionNote}`}
                      className="block leading-tight space-y-0.5"
                    >
                      <span className="block">{conversionBase.tileNote}</span>
                      <span className="block opacity-85">{conversionBase.exclusionNote}</span>
                    </span>
                  ) : (
                    conversionBase.tileNote
                  ),
              title: conversionBase.exclusionNote
                ? `Inspect sample-to-sale conversion (${conversionBase.exclusionNote})`
                : "Inspect sample-to-sale conversion by product and retailer",
              infoTip: STAGE_KPI_INFO_TIPS.conversion,
            },
          ]
        : []),
      {
        key: "activations",
        label: "Events run",
        figure: <CountReel value={totalEvents} />,
        delta: toUniformBandDelta(
          formatPercentDelta(totalEvents, priorEvents, priorLabel),
        ),
        note:
          totalRecaps > totalEvents
            ? `across ${totalRecaps.toLocaleString("en-US")} recaps`
            : "approved activations",
        title: "Plot approved events run per week and top stores",
        infoTip: STAGE_KPI_INFO_TIPS.activations,
        explainSlot: (
          <StageKpiSourceTrigger
            tenantId={tenantId}
            metric="total_engagements"
            year={explainYear}
            label="Events run"
          />
        ),
      },
      // With sales to show, units per demo says more than samples per event.
      ...(sellingApplies && unitsPerDemo
        ? []
        : [
            {
              key: "avg" as const,
              label: "Avg / event",
              figure: avgPerEvent != null ? <CountReel value={avgPerEvent} /> : "—",
              delta: toUniformBandDelta(
                formatPercentDelta(avgPerEvent, priorAvg, priorLabel),
              ),
              note: "sampled per event",
              title: "Plot average sampled per event",
              infoTip: STAGE_KPI_INFO_TIPS.avg,
            },
          ]),
    ];
  }, [
    hideSalesMetrics,
    sellingApplies,
    activeChannel,
    channelSplit,
    tenantId,
    explainYear,
    totalSampled,
    totalRecaps,
    priorSampled,
    priorLabel,
    conv?.recaps,
    totalEvents,
    sold,
    conv?.previousSold,
    conv?.previousPct,
    convPct,
    conversionBase,
    priorEvents,
    avgPerEvent,
    priorAvg,
  ]);

  // When 7d is selected, keep KPIs strictly 7d while giving the weekly line chart 6 weeks of context.
  const trendWindow = useMemo(
    () =>
      range === "7d"
        ? weeksWindowWithCurrent(6)
        : { startDate, endDate },
    [range, startDate, endDate],
  );

  const reportMetric: ReportChartMetric =
    effectiveKpi === "activations"
      ? "activations"
      : effectiveKpi === "avg"
        ? "avg"
        : "sampled";

  const isActivityKpi =
    isFieldLens ||
    effectiveKpi === "sampled" ||
    effectiveKpi === "activations" ||
    effectiveKpi === "avg";

  const effectiveActivityView: ActivityStageView =
    effectiveKpi !== "sampled" && activityView === "products"
      ? "velocity"
      : activityView;

  const visibleActivityViews = useMemo<
    readonly LeafTabOption<ActivityStageView>[]
  >(
    () =>
      ACTIVITY_VIEWS.filter(
        (v) => !v.sampledOnly || effectiveKpi === "sampled",
      ).map((v) => ({
        key: v.key,
        label:
          v.key === "stores" && isFieldLens ? "Top Venues & Metros" : v.label,
      })),
    [effectiveKpi, isFieldLens],
  );

  const activeKpiLabel =
    kpiTabs.find((t) => t.key === effectiveKpi)?.label ?? "Consumers sampled";

  const getActiveBreakdownSnapshot = (): {
    breakdownHeader: string;
    rows: ReadonlyArray<{
      label: string;
      value: number;
      secondary?: string | number | null;
    }>;
  } => {
    const weeklyFallback = (): {
      breakdownHeader: string;
      rows: ReadonlyArray<{
        label: string;
        value: number;
        secondary?: string | number | null;
      }>;
    } => ({
      breakdownHeader: "Week",
      rows: (breakdown?.byWeek ?? []).map((w) => ({
        label: w.weekStart,
        value:
          reportMetric === "activations"
            ? w.recaps
            : reportMetric === "avg"
              ? w.recaps > 0
                ? Math.round(w.consumers / w.recaps)
                : 0
              : w.consumers,
        secondary: reportMetric === "activations" ? w.consumers : w.recaps,
      })),
    });

    if (!isActivityKpi) {
      const expectedMode = effectiveKpi === "conversion" ? "conversion" : "sold";
      const snap = salesExportRef.current;
      if (snap && snap.mode === expectedMode && snap.view === salesView) {
        return {
          breakdownHeader: snap.breakdownHeader,
          rows: snap.rows,
        };
      }
      return {
        breakdownHeader: salesView === "retailers" ? "Retailer" : "Product",
        rows: [],
      };
    }

    if (effectiveActivityView === "stores") {
      const built = buildChannelBreakdownRows(
        breakdown?.byStore,
        reportMetric,
        isFieldLens ? "Unassigned venue" : "Unassigned store",
      );
      return {
        breakdownHeader: isFieldLens ? "Venue / Metro" : "Store",
        rows: built.rows.map((r) => ({
          label: r.label,
          value: r.value,
          secondary: r.secondary ?? null,
        })),
      };
    }

    if (effectiveActivityView === "states") {
      const built = buildChannelBreakdownRows(
        breakdown?.byState,
        reportMetric,
        "Unassigned state",
      );
      return {
        breakdownHeader: "State",
        rows: built.rows.map((r) => ({
          label: r.label,
          value: r.value,
          secondary: r.secondary ?? null,
        })),
      };
    }

    if (effectiveActivityView === "products") {
      const byProduct = (
        breakdown as {
          readonly byProduct?: ReadonlyArray<{
            readonly label: string;
            readonly consumers?: number;
            readonly samples?: number;
            readonly recaps?: number;
          }>;
        } | null
      )?.byProduct;
      if (byProduct && byProduct.length > 0) {
        return {
          breakdownHeader: "Product",
          rows: byProduct.map((p) => ({
            label: p.label,
            value: p.consumers ?? p.samples ?? 0,
            secondary: p.recaps ?? null,
          })),
        };
      }
      if (salesExportRef.current?.sampledProducts?.length) {
        return {
          breakdownHeader: "Product",
          rows: salesExportRef.current.sampledProducts,
        };
      }
      const byStoreFallback = buildChannelBreakdownRows(
        breakdown?.byStore,
        reportMetric,
        "Unassigned store",
      );
      if (byStoreFallback.rows.length > 0) {
        return {
          breakdownHeader: "Store",
          rows: byStoreFallback.rows.map((r) => ({
            label: r.label,
            value: r.value,
            secondary: r.secondary ?? null,
          })),
        };
      }
    }

    return weeklyFallback();
  };

  const handleCopyBrief = async () => {
    const activeBreakdown = getActiveBreakdownSnapshot();
    const brief = formatStageExecutiveBrief({
      sectionTitle,
      friendlyDates,
      channelLabel: channelLensLabel(activeChannel),
      activeKpiLabel,
      totalSampled,
      sold,
      convPct,
      totalEvents,
      avgPerEvent,
      topBreakdownRows: activeBreakdown.rows.slice(0, 5),
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setBriefCopied(false);
        copyTimerRef.current = null;
      }, 2000);
      showAlert("Executive brief copied.", "success");
    } catch {
      showAlert("Could not copy brief.", "warning");
    }
  };

  const handleExportCsv = () => {
    if (typeof document === "undefined") return;
    const activeBreakdown = getActiveBreakdownSnapshot();
    const csv = buildStageBreakdownCsv({
      friendlyDates,
      channelLabel: channelLensLabel(activeChannel),
      activeKpiLabel,
      totalSampled,
      sold,
      convPct,
      totalEvents,
      avgPerEvent,
      breakdownHeader: activeBreakdown.breakdownHeader,
      rows: activeBreakdown.rows,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `program-performance-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const [chartToolsSlot, setChartToolsSlot] = useState<HTMLElement | null>(null);
  const showWeeklyView = isActivityKpi && effectiveActivityView === "velocity";
  // Phones hide the row of chart switches; the same choices live in the More menu.
  const viewIcon = <BarChart3 size={13.5} strokeWidth={1.75} />;
  const stagePhoneTools: ChartTool[] = isActivityKpi
    ? visibleActivityViews.map((v) => ({
        key: `view-${v.key}`,
        label: v.label,
        icon: viewIcon,
        checked: v.key === effectiveActivityView,
        onSelect: () => setActivityView(v.key),
      }))
    : SALES_VIEWS.map((v) => ({
        key: `view-${v.key}`,
        label: v.label,
        icon: viewIcon,
        checked: v.key === salesView,
        onSelect: () => setSalesView(v.key),
      }));
  if (showWeeklyView) {
    stagePhoneTools.push(
      {
        key: "compare-prior",
        label: "Compare with prior period",
        icon: <History size={13.5} strokeWidth={1.75} />,
        checked: comparePrior,
        onSelect: toggleComparePrior,
      },
      {
        key: "benchmark",
        label: "Benchmark",
        icon: <Target size={13.5} strokeWidth={1.75} />,
        checked: showBenchmark,
        onSelect: () => setShowBenchmark((prev) => !prev),
      },
    );
  }

  const stageCopy = useMemo(
    () =>
      stageHeaderCopy(
        effectiveKpi,
        effectiveActivityView,
        salesView,
        effectiveActivityView === "velocity" &&
          isActivityKpi &&
          range === "7d" &&
          activeChannel === "all"
          ? `${friendlyDates} (showing 6-week trend)`
          : friendlyDates,
        activeChannel,
      ),
    [
      effectiveKpi,
      effectiveActivityView,
      salesView,
      isActivityKpi,
      range,
      activeChannel,
      friendlyDates,
    ],
  );
  // The dates already sit in the header above.
  const chartNote = stageCopy.subtitle.replace(friendlyDates, "").replace(/^\s*·?\s*/, "");

  const benchmarkSummary = useMemo(
    () =>
      computeWeeklyBenchmarkSummary(
        breakdown?.byWeek,
        reportMetric,
        priorBreakdown?.byWeek,
      ),
    [breakdown?.byWeek, reportMetric, priorBreakdown?.byWeek],
  );

  const territoryScopeLabel = scope.active
    ? scope.summaryLabel?.trim() ||
      [...scope.states, ...scope.chains].filter(Boolean).join(", ")
    : null;

  const handleAskSpark = () => {
    dispatchOpenAskSpark({
      tenantId,
      question: buildStageAskSparkQuestion({
        activeKpi: effectiveKpi,
        startDate,
        endDate,
        territoryLabel: territoryScopeLabel,
        channel: activeChannel,
      }),
    });
  };

  const copyBriefRef = useRef(handleCopyBrief);
  const exportCsvRef = useRef(handleExportCsv);
  useEffect(() => {
    copyBriefRef.current = handleCopyBrief;
    exportCsvRef.current = handleExportCsv;
  });
  const stateCount = useMemo(
    () =>
      (breakdown?.byState ?? []).filter((s) => (s.consumers ?? 0) > 0 || (s.recaps ?? 0) > 0)
        .length,
    [breakdown?.byState],
  );
  useEffect(() => {
    if (!onSummaryChange) return;
    onSummaryChange({
      totalEvents,
      stateCount,
      totalSampled,
      sold,
      convPct,
      avgPerEvent,
      eventsOnly,
      sellingApplies,
      friendlyDates,
      startDate,
      endDate,
      copyBrief: () => copyBriefRef.current(),
      exportCsv: () => exportCsvRef.current(),
    });
  }, [
    onSummaryChange,
    totalEvents,
    stateCount,
    totalSampled,
    sold,
    convPct,
    avgPerEvent,
    eventsOnly,
    sellingApplies,
    friendlyDates,
    startDate,
    endDate,
  ]);

  const shouldCollapseEmpty = collapseWhenEmpty && totalEvents === 0;

  const stageSection = (
    <section
      data-program-performance-stage="true"
      aria-label={sectionTitle || "Program performance"}
      className={shouldCollapseEmpty ? "w-full overflow-hidden" : "spark-card w-full overflow-hidden"}
    >
      <div
        className="px-4 py-2.5 sm:px-5"
        style={{
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
            {sectionTitle ? (
              <h2
                className="display text-base sm:text-lg font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                {sectionTitle}
              </h2>
            ) : null}
            <span
              className="text-xs font-medium tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {friendlyDates}
              {kpiTabs.some((tab) => tab.delta) ? ` · ${comparisonLabel}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {purchaseIntent ? (
              <div
                data-testid="stage-purchase-intent-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs tab-num"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
                title={
                  purchaseIntent.asked
                    ? `Purchase intent: ${purchaseIntent.rate} (${/\basked\b/i.test(purchaseIntent.asked) ? purchaseIntent.asked.trim() : `${purchaseIntent.asked.trim()} asked`})${purchaseIntent.priorText ? ` · ${purchaseIntent.priorText}` : ""}`
                    : `Purchase intent: ${purchaseIntent.rate}`
                }
              >
                <span style={{ color: "var(--spark-text-secondary)" }}>
                  Purchase intent
                </span>
                <span
                  className="font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {purchaseIntent.rate}
                </span>
                {purchaseIntent.asked ? (
                  <span
                    className="hidden sm:inline text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    ·{" "}
                    {/\basked\b/i.test(purchaseIntent.asked)
                      ? purchaseIntent.asked.trim()
                      : `${purchaseIntent.asked.trim()} asked`}
                  </span>
                ) : null}
                <SparkInfoTip
                  label="How purchase intent is counted"
                  note={purchaseIntentBaseNote(isStaffView)}
                />
              </div>
            ) : null}
            {hideHeaderActions ? null : (
              <>
                <button
                  type="button"
                  data-testid="stage-copy-brief-btn"
                  onClick={() => void handleCopyBrief()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 whitespace-nowrap"
                  style={{
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                    background: "transparent",
                  }}
                  title="Copy a plain-text executive brief for this date window"
                >
                  {briefCopied ? (
                    <>
                      <Check size={12.5} strokeWidth={1.75} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12.5} strokeWidth={1.75} aria-hidden="true" />
                      <span>Copy brief</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="stage-export-csv-btn"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 whitespace-nowrap"
                  style={{
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                    background: "transparent",
                  }}
                  title="Download active breakdown as CSV"
                >
                  <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  data-testid="stage-ask-spark-btn"
                  onClick={handleAskSpark}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 whitespace-nowrap"
                  style={{
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                    background: "transparent",
                  }}
                  title="Ask Spark about the active KPI and date window"
                >
                  <MessageSquare size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  <span>Ask Spark</span>
                </button>
              </>
            )}
            {headerControls}
          </div>
        </div>

        {showChannelLensBar ? (
          <div
            data-testid="program-channel-lens-bar"
            className="flex flex-wrap items-center justify-between gap-2 pt-2 mt-2 max-w-full overflow-x-auto spark-scroll-fade"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <LeafTabs
                size="sm"
                ariaLabel="Program channel lens"
                value={selectedPrimaryLens}
                onChange={setLens}
                options={primaryLensOptions}
                className="max-w-full overflow-x-auto spark-scroll-fade"
              />

              {showStoreSubPills && channelSplit ? (
                <div
                  data-testid="program-channel-store-subpills"
                  className="max-w-full overflow-x-auto spark-scroll-fade"
                >
                  <LeafTabs
                    size="sm"
                    ariaLabel="In-Store and On-Premise split"
                    value={
                      activeChannel === "retail" || activeChannel === "onprem"
                        ? activeChannel
                        : "store"
                    }
                    onChange={setLens}
                    options={storeSubPillOptions}
                  />
                </div>
              ) : null}
            </div>

            {activeChannel !== "all" ? (
              <button
                type="button"
                data-testid="channel-lens-reset-btn"
                onClick={() => setLens("all")}
                className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                All channels
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <FusedKpiHeaderBand
        items={kpiTabs}
        activeKey={effectiveKpi}
        onSelect={(key) => setActiveKpi(key as StageKpiTabKey)}
        ariaLabel="Program KPI chart switcher"
      />

      <div className="p-4 lg:px-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 max-sm:flex-1 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-3">
            <h3
              className="display text-base sm:text-lg font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {stageCopy.title}
            </h3>
            <p
              className="text-xs max-sm:mt-0.5 m-0 leading-relaxed"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {chartNote ? <span>{chartNote}</span> : null}
              {showWeeklyView ? (
                <>
                  {chartNote ? " · " : null}
                  <span className="[@media(hover:none)]:hidden">Hover any week to compare</span>
                  <span className="hidden [@media(hover:none)]:inline">Tap a week</span>
                </>
              ) : null}
            </p>
          </div>

          {!showWeeklyView ? (
            <ChartToolsMenu
              title={stageCopy.title}
              tools={stagePhoneTools}
              className="sm:hidden"
            />
          ) : null}
          {isActivityKpi ? (
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {effectiveActivityView === "velocity" ? (
                <>
                  <button
                    type="button"
                    data-testid="stage-compare-prior-toggle"
                    aria-pressed={comparePrior}
                    onClick={toggleComparePrior}
                    className={`max-sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs whitespace-nowrap cursor-pointer transition-colors ${
                      comparePrior ? "font-semibold" : "font-medium"
                    }`}
                    style={
                      comparePrior
                        ? {
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text)",
                            border: "1px solid var(--spark-border)",
                          }
                        : {
                            background: "transparent",
                            color: "var(--spark-text-meta)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }
                    }
                    title={
                      comparePrior
                        ? `Hide ${priorLabel} comparison line`
                        : `Compare weekly trend against ${priorLabel}`
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block w-2 h-2 rounded-full"
                      style={{
                        background: comparePrior
                          ? "var(--spark-ok-ink, var(--spark-lime))"
                          : "rgba(var(--spark-ink-rgb), 0.25)",
                      }}
                    />
                    vs prior
                  </button>
                  <button
                    type="button"
                    data-testid="stage-benchmark-toggle"
                    aria-pressed={showBenchmark}
                    onClick={() => setShowBenchmark((prev) => !prev)}
                    className={`max-sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs whitespace-nowrap cursor-pointer transition-colors ${
                      showBenchmark ? "font-semibold" : "font-medium"
                    }`}
                    style={
                      showBenchmark
                        ? {
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text)",
                            border: "1px solid var(--spark-border)",
                          }
                        : {
                            background: "transparent",
                            color: "var(--spark-text-meta)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }
                    }
                    title={
                      showBenchmark
                        ? "Hide period weekly average benchmark"
                        : "Show period weekly average benchmark"
                    }
                  >
                    <Target size={12.5} strokeWidth={1.75} aria-hidden="true" />
                    Benchmark
                  </button>
                </>
              ) : null}
              <LeafTabs
                size="sm"
                ariaLabel="Chart breakdown view"
                value={effectiveActivityView}
                onChange={setActivityView}
                options={visibleActivityViews}
                className="max-w-full overflow-x-auto max-sm:!hidden"
              />
              {showWeeklyView ? <div ref={setChartToolsSlot} /> : null}
            </div>
          ) : (
            <LeafTabs
              size="sm"
              ariaLabel="Sales breakdown view"
              value={salesView}
              onChange={setSalesView}
              options={SALES_VIEWS}
              className="max-w-full overflow-x-auto max-sm:!hidden"
            />
          )}
        </div>

        {isActivityKpi &&
        effectiveActivityView === "velocity" &&
        showBenchmark &&
        benchmarkSummary ? (
          <div
            data-testid="stage-benchmark-summary"
            className="text-xs flex flex-wrap items-center justify-between gap-x-4 gap-y-1 tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block w-3 border-t border-dashed"
                  style={{ borderColor: "var(--spark-text-meta)" }}
                />
                <span>
                  Period avg:{" "}
                  <strong style={{ color: "var(--spark-text)" }}>
                    {benchmarkSummary.avg.toLocaleString("en-US")}
                  </strong>{" "}
                  {benchmarkSummary.unitLabel}
                </span>
              </span>
              <span>
                Peak:{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {benchmarkSummary.peak.toLocaleString("en-US")}
                </strong>
              </span>
              {benchmarkSummary.priorAvg !== null ? (
                <span>
                  Prior avg:{" "}
                  <strong style={{ color: "var(--spark-text)" }}>
                    {benchmarkSummary.priorAvg.toLocaleString("en-US")}
                  </strong>
                </span>
              ) : null}
            </div>
            <span style={{ color: "var(--spark-text-meta)" }}>
              {benchmarkSummary.aboveAvgCount} of {benchmarkSummary.totalWeeks}{" "}
              {benchmarkSummary.totalWeeks === 1 ? "week" : "weeks"} at/above avg
            </span>
          </div>
        ) : null}

        {isActivityKpi ? (
          <Suspense fallback={<PanelSkeleton label="Loading chart" />}>
            {effectiveActivityView === "velocity" ? (
              range !== "7d" || activeChannel !== "all" ? (
                <WeeklyPlot
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                  breakdown={breakdown}
                  priorBreakdown={comparePrior ? priorBreakdown : null}
                  priorShortLabel={priorLabel}
                  metric={reportMetric}
                  showBenchmark={showBenchmark}
                  hideRestingHeadline
                  hideAskAboutChart={hideHeaderActions}
                  height={STAGE_CHART_HEIGHT}
                  phoneTools={stagePhoneTools}
                  toolsSlot={chartToolsSlot}
                />
              ) : (
                <ConsumersPerWeek
                  tenantId={tenantId}
                  startDate={trendWindow.startDate}
                  endDate={trendWindow.endDate}
                  metric={reportMetric}
                  comparePrior={comparePrior}
                  showBenchmark={showBenchmark}
                  hideRestingHeadline
                  hideAskAboutChart={hideHeaderActions}
                  height={STAGE_CHART_HEIGHT}
                  phoneTools={stagePhoneTools}
                  toolsSlot={chartToolsSlot}
                />
              )
            ) : effectiveActivityView === "stores" ? (
              <div className="space-y-5">
                {!isFieldLens ? (
                  <CanEdit>
                  <RebookTopStoresBar
                    storeNames={pickTopStoresForWave(
                      (breakdown?.byStore ?? []).map((s) => ({
                        label: s.label,
                        sampled: s.consumers,
                        kind: s.kind,
                      })),
                    )}
                    storeKeys={storeKeysByLabel(breakdown?.byStore ?? [])}
                    noun="top-performing stores"
                  />
                  </CanEdit>
                ) : null}
                {activeChannel === "all" ? (
                  <>
                    <ConsumersByStore
                      tenantId={tenantId}
                      startDate={startDate}
                      endDate={endDate}
                      metric={reportMetric}
                    />
                    <ConsumersPerEvent
                      tenantId={tenantId}
                      startDate={startDate}
                      endDate={endDate}
                    />
                  </>
                ) : (
                  <ChannelFilteredBreakdownBlock
                    title={
                      isFieldLens
                        ? reportMetric === "activations"
                          ? "Field events by venue & metro"
                          : reportMetric === "avg"
                            ? "Avg sampled per event by venue & metro"
                            : "Consumers sampled by venue & metro"
                        : reportMetric === "activations"
                          ? "Events run by store"
                          : reportMetric === "avg"
                            ? "Avg sampled per event by store"
                            : "Consumers sampled by store"
                    }
                    categoryHeader={isFieldLens ? "Venue / Metro" : "Store"}
                    valueHeader={
                      reportMetric === "activations"
                        ? "Recaps"
                        : reportMetric === "avg"
                          ? "Avg / event"
                          : "Sampled"
                    }
                    secondaryHeader={
                      reportMetric === "activations" ? "Sampled" : "Recaps"
                    }
                    emptyMessage={
                      isFieldLens
                        ? "No approved field events with venue or metro locations in these dates."
                        : `No approved ${channelLensLabel(activeChannel).toLowerCase()} recaps in these dates.`
                    }
                    nounPlural={isFieldLens ? "venues & metros" : "stores"}
                    rows={breakdown?.byStore ?? []}
                    metric={reportMetric}
                    missingLabel={
                      isFieldLens ? "Unassigned venue" : "Unassigned store"
                    }
                  />
                )}
              </div>
            ) : effectiveActivityView === "states" ? (
              activeChannel === "all" ? (
                <ConsumersByState
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                  metric={reportMetric}
                />
              ) : (
                <ChannelFilteredBreakdownBlock
                  title={
                    isFieldLens
                      ? "Field events by state"
                      : `${channelLensLabel(activeChannel)} by state`
                  }
                  categoryHeader="State"
                  valueHeader={
                    reportMetric === "activations"
                      ? "Recaps"
                      : reportMetric === "avg"
                        ? "Avg / event"
                        : "Sampled"
                  }
                  secondaryHeader={
                    reportMetric === "activations" ? "Sampled" : "Recaps"
                  }
                  emptyMessage={`No approved ${channelLensLabel(activeChannel).toLowerCase()} recaps with states in these dates.`}
                  nounPlural="states"
                  rows={breakdown?.byState ?? []}
                  metric={reportMetric}
                  missingLabel="Unassigned state"
                />
              )
            ) : (
              <SamplesByProduct
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
              />
            )}
          </Suspense>
        ) : (
          <div className="space-y-3">
            {effectiveKpi === "conversion" && conversionBase.exclusionNote ? (
              <div
                data-testid="conversion-eligible-population-banner"
                className="rounded-lg px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 tab-num"
                style={{
                  background: "rgba(var(--spark-ink-rgb), 0.025)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                  color: "var(--spark-text-secondary)",
                }}
              >
                <span>
                  Conversion base:{" "}
                  <strong style={{ color: "var(--spark-text)" }}>
                    {conversionBase.tileNote}
                  </strong>
                </span>
                <span style={{ color: "var(--spark-text-meta)" }}>
                  {conversionBase.exclusionNote} (out of{" "}
                  {totalSampled.toLocaleString("en-US")} total sampled)
                </span>
              </div>
            ) : null}
            <ErrorBoundary
              key={`sales|${tenantId}|${startDate}|${endDate}|${effectiveKpi}|${activeChannel}`}
              fallback={null}
            >
              <Suspense fallback={<PanelSkeleton label="Loading sales breakdown" />}>
                <SalesAndConversionStageBody
                  tenantId={tenantId}
                  startDate={startDate}
                  endDate={endDate}
                  mode={effectiveKpi === "conversion" ? "conversion" : "sold"}
                  view={salesView}
                  reportedSold={sold}
                  onSwitchToSampledProducts={() => {
                    setActiveKpi("sampled");
                    setActivityView("products");
                  }}
                  onExportSnapshot={handleSalesExportSnapshot}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {!hideHeaderActions && !isFieldLens && sold > 0 ? (
          <div
            className="pt-4"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <FunnelConversionStrip
              engaged={engagedCount}
              sampled={totalSampled}
              sold={sold}
              explicitConvPct={convPct}
              rangeLabel={rangeLabel || friendlyDates}
              collapseEqualEngaged
              compact={isActivityKpi}
            />
          </div>
        ) : null}
      </div>
    </section>
  );

  if (shouldCollapseEmpty) {
    return (
      <details
        data-testid="empty-program-stage-disclosure"
        className="group spark-card w-full overflow-hidden"
      >
        <summary className="px-4 py-3 sm:px-5 list-none cursor-pointer flex flex-wrap items-center justify-between gap-2.5 [&::-webkit-details-marker]:hidden">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
            <span
              className="text-sm font-semibold"
              style={{ color: "var(--spark-text)" }}
            >
              {sectionTitle || "Program performance"}
            </span>
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              0 approved events in {friendlyDates}
            </span>
          </div>
          <span
            className="inline-flex items-center gap-1 text-xs font-medium shrink-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <span>Preview empty metrics</span>
            <ChevronDown
              size={13}
              strokeWidth={1.75}
              className="transition-transform duration-150 group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>
        <div
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {stageSection}
        </div>
      </details>
    );
  }

  return stageSection;
};

export const ProgramPerformanceStage: React.FC<ProgramPerformanceStageProps> = (
  props,
) => (
  <ErrorBoundary
    key={`${props.tenantId}|${props.startDate}|${props.endDate}`}
    fallback={null}
  >
    <Suspense fallback={<PanelSkeleton label="Loading program KPIs & chart" />}>
      <ProgramPerformanceStageInner {...props} />
    </Suspense>
  </ErrorBoundary>
);

export default ProgramPerformanceStage;
