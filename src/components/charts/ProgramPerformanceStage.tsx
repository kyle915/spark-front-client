import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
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
import { KpiExplainTrigger, type KpiExplainPeriod } from "@/components/ai/KpiExplanation";
import { FunnelConversionStrip } from "@/components/insights/FunnelConversionStrip";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { averagePerEvent, perEvent, weeksWindowWithCurrent } from "@/lib/consumerBreakdown";
import type { KpiMetric } from "@/lib/kpiExplain";
import { percentChange, pointChange, type PeriodChange } from "@/lib/periodDelta";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { CountReel } from "@/motion/CountReel";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import SparkInfoTip from "@/shared/SparkInfoTip";
import { useAlertStore } from "@/store/alertStore";
import {
  channelLensLabel,
  useChannelLensStore,
  type ChannelLens,
} from "@/store/channelLensStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { ProgramPerformanceStageQuery } from "@/api/queries/ProgramPerformanceStageQuery";
import type { ProgramPerformanceStageQuery as ProgramPerformanceStageQueryType } from "@api/queries/__generated__/ProgramPerformanceStageQuery.graphql";
import { StageWeeklyTrendQuery } from "@/api/queries/StageWeeklyTrendQuery";
import type { StageWeeklyTrendQuery as StageWeeklyTrendQueryType } from "@api/queries/__generated__/StageWeeklyTrendQuery.graphql";
import type { ChartTool } from "./ChartToolsMenu";
import { FusedKpiHeaderBand } from "./FusedKpiHeaderBand";
import type { FusedKpiDelta, FusedKpiTabItem } from "./fusedKpiTabs";
import {
  buildChannelLensOptions,
  buildStageBreakdownCsv,
  conversionBasePhrase,
  formatFriendlyDateRange,
  formatStageExecutiveBrief,
  PURCHASE_INTENT_BASE_NOTE,
  type PerformanceKpiTabKey,
  type StageCsvSection,
  type StageKpiTabKey,
  type TenantChannelSplitData,
} from "./programPerformanceHelpers";
import type { StageExportList } from "./stageLists";
import type { WeeklyPlotProps } from "./WeeklyPlot";
import {
  chartUnit,
  formatStageValue,
  monthRows,
  stageChartCopy,
  stageWeeks,
  supportsPerDemo,
  type StageMetric,
  type StageMode,
  type StageNoun,
} from "./weeklyStageSeries";

const WeeklyPlot = lazy(() =>
  import("./WeeklyPlot").then((m) => ({
    default: m.WeeklyPlot,
  })),
);
const StageRankedLists = lazy(() =>
  import("./StageRankedLists").then((m) => ({
    default: m.StageRankedLists,
  })),
);

/** The tile's change since the prior period. A hidden change shows no badge. */
function tileDelta(change: PeriodChange): FusedKpiDelta | null {
  if (!change.text) return null;
  return {
    direction: change.direction ?? "flat",
    label: change.text,
    explanation: change.explanation,
    previousText: change.previousText,
  };
}

/** Events with at least one approved recap: what every "Events" figure prints. */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveDistinctEventCount(
  breakdown: { readonly approvedEvents?: number | null } | null | undefined,
): number {
  return Math.max(0, breakdown?.approvedEvents ?? 0);
}

/** What each tile counts, in words, for its (?) popover. */
// eslint-disable-next-line react-refresh/only-export-components
export const STAGE_KPI_INFO_TIPS: Record<PerformanceKpiTabKey, string> = {
  sampled:
    "People sampled, added up over the approved recaps dated in this window. Deleted requests and events kept off the dashboard are left out.",
  sold: "Units sold on approved retail and on-premise recaps dated in this window.",
  conversion:
    "Units sold ÷ people or samples counted for conversion on retail and on-premise recaps. Each recap uses the count it recorded. Field events are left out.",
  activations:
    "Events dated in this window with at least one approved recap. An event with two recaps counts once.",
  avg: "Consumers sampled ÷ the events that recorded a sampled count in this window.",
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

const StageKpiSourceTrigger: React.FC<{
  tenantId: string;
  metric: KpiMetric;
  period: KpiExplainPeriod;
  label: string;
  scopeNote?: string;
}> = ({ tenantId, metric, period, label, scopeNote }) => (
  <KpiExplainTrigger
    tenantId={tenantId}
    metric={metric}
    period={period}
    label={label}
    scopeNote={scopeNote}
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
  /** What the rate is a percent of: "of 5,653 people sampled where an answer was recorded". */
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
  /** The sales channel chosen on the results, or null for all of them. */
  readonly channelLabel?: string | null;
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
  /** Purchase intent for the same dates, in its own row under the tiles. */
  purchaseIntent?: ProgramStagePurchaseIntent | null;
  /** Purchase intent is still being read: its row keeps its place, so nothing below moves when it arrives. */
  purchaseIntentPending?: boolean;
  /** Told true while the result tiles are out of sight, above or below, and false while they show. */
  onTilesAway?: (away: boolean) => void;
  /**
   * Recent photos: beside the headline figure on a wide screen, between the
   * tiles and the chart on others. They stay when the results do not load.
   */
  photos?: React.ReactNode;
  /** Stands beside the chart where the card is wide enough, and under it where it is not. */
  aside?: React.ReactNode;
  /** When true and totalEvents === 0, collapse the empty stage behind a disclosure (new brand workspaces). */
  collapseWhenEmpty?: boolean;
  /** Client Home mode: hides header Copy brief / CSV / Ask Spark buttons and secondary funnel strip. */
  hideHeaderActions?: boolean;
  /** Publishes real approved metrics & export callbacks to Client Home for the plain sentence and Export menu. */
  onSummaryChange?: (summary: ProgramStageSummary) => void;
  /** Told true while the results could not be read, and false once they are asked for again. */
  onFailed?: (failed: boolean) => void;
}

export const ChannelComparisonStrip: React.FC<{
  split: TenantChannelSplitData;
  onSelectLens?: (lens: ChannelLens) => void;
  className?: string;
}> = ({ split, onSelectLens, className = "" }) => {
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
  const leftCount = isRetailVsOnpremOnly ? split.retailEvents : split.storeEvents;
  const rightCount = isRetailVsOnpremOnly ? split.onpremEvents : split.fieldEvents;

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
              {lane.count === 1 ? "event" : "events"})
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
          className={`group w-full text-left py-1.5 ${lane.padClass} flex flex-wrap items-center justify-between gap-x-3 gap-y-1 cursor-pointer bg-transparent border-0 rounded-md transition-colors hover:bg-[var(--spark-surface-2)] active:scale-[0.995]`}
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

/** Why the chart shows consumers sampled for a number that has no trend. */
const NO_TREND: Partial<Record<StageKpiTabKey, string>> = {
  engaged: "There is no trend for people engaged, so this shows consumers sampled.",
  samples_per_hour: "There is no trend for samples per hour, so this shows consumers sampled.",
};

const CHART_METRIC: Record<StageKpiTabKey, StageMetric> = {
  sampled: "sampled",
  sold: "sold",
  conversion: "conversion",
  activations: "events",
  avg: "sampled",
  engaged: "sampled",
  samples_per_hour: "sampled",
};

/**
 * The chart when the page covers 7 days: six full weeks and this one, so
 * there is something to compare. The tiles and lists stay on the 7 days.
 */
const RecentWeeksPlot: React.FC<
  Omit<
    WeeklyPlotProps,
    | "startDate"
    | "endDate"
    | "breakdown"
    | "priorBreakdown"
    | "priorDates"
    | "salesWeeks"
    | "priorSalesWeeks"
  > & { comparePrior: boolean; channel: ChannelLens }
> = ({ comparePrior, channel, ...props }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const { startDate, endDate, prior } = useMemo(() => {
    const window = weeksWindowWithCurrent(6);
    return { ...window, prior: computePriorDateWindow(window.startDate, window.endDate) };
  }, []);
  const data = useLazyLoadQuery<StageWeeklyTrendQueryType>(
    StageWeeklyTrendQuery,
    {
      tenantId: props.tenantId,
      startDate,
      endDate,
      priorStartDate: prior?.startDate ?? startDate,
      priorEndDate: prior?.endDate ?? endDate,
      hasPrior: Boolean(prior),
      ...territoryArgs,
      ...(channel !== "all" ? { channel } : {}),
    },
    { fetchPolicy: "store-or-network" },
  );
  return (
    <WeeklyPlot
      {...props}
      startDate={startDate}
      endDate={endDate}
      breakdown={data.currentBreakdown ?? null}
      priorBreakdown={comparePrior ? (data.priorBreakdown ?? null) : null}
      salesWeeks={data.currentConversion?.byWeek ?? []}
      priorSalesWeeks={comparePrior ? (data.priorConversion?.byWeek ?? []) : []}
      priorDates={prior}
      priorShortLabel="prior 7 weeks"
    />
  );
};

const plural = (n: number, noun: string) =>
  `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;

/** People's answer to one question, not a chart to switch to: a row of its own, under the tiles. */
const PurchaseIntentRow: React.FC<{
  intent?: ProgramStagePurchaseIntent | null;
  pending: boolean;
}> = ({ intent, pending }) => {
  if (!intent && !pending) return null;
  const line = { borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" };
  const place = "min-h-[44px] max-sm:min-h-[76px] px-4 sm:px-5 flex items-center";
  if (!intent) {
    return (
      <div aria-hidden="true" className={`${place} print:hidden`} style={line}>
        <span className="skeleton-block h-4 w-72 max-w-full rounded" />
      </div>
    );
  }
  return (
    <div
      data-testid="stage-purchase-intent-badge"
      className={`${place} justify-between gap-3 py-2 text-xs tab-num`}
      style={{ ...line, color: "var(--spark-text-meta)" }}
    >
      <p className="m-0 min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className="font-medium" style={{ color: "var(--spark-text-secondary)" }}>
          Purchase intent
        </span>{" "}
        <span
          className="display text-lg font-semibold leading-6 tracking-[-0.02em]"
          style={{ color: "var(--spark-text)" }}
        >
          {intent.rate}
        </span>
        {intent.asked ? (
          <span className="max-sm:order-1 max-sm:basis-full"> {intent.asked}</span>
        ) : null}
        {intent.priorText ? <span> {intent.priorText}</span> : null}
      </p>
      <SparkInfoTip label="How purchase intent is counted" note={PURCHASE_INTENT_BASE_NOTE} />
    </div>
  );
};

/** The chart, with what moved it at its side when there is room (see .spark-stage-split). */
const StageSplit: React.FC<{ aside?: React.ReactNode; children: React.ReactNode }> = ({
  aside,
  children,
}) => (
  <div className="spark-stage-split-frame">
    <div className="spark-stage-split">
      <div className="min-w-0 space-y-3">{children}</div>
      {aside ? <div className="spark-stage-aside">{aside}</div> : null}
    </div>
  </div>
);

const ProgramPerformanceStageInner: React.FC<
  ProgramPerformanceStageProps & { attempt: number }
> = ({
  attempt,
  tenantId,
  startDate,
  endDate,
  range,
  rangeLabel,
  sectionTitle,
  headerControls,
  purchaseIntent,
  purchaseIntentPending = false,
  onTilesAway,
  photos,
  aside,
  collapseWhenEmpty = false,
  hideHeaderActions = false,
  onSummaryChange,
}) => {
  const activeChannel = useChannelLensStore((s) => s.lens);
  const setLens = useChannelLensStore((s) => s.setLens);
  const showAlert = useAlertStore((s) => s.showAlert);
  const [activeKpi, setActiveKpi] = useState<StageKpiTabKey>("sampled");
  const [mode, setMode] = useState<StageMode>("total");
  const [showBenchmark, setShowBenchmark] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const [chartToolsSlot, setChartToolsSlot] = useState<HTMLElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // The lists on screen, in order, for the CSV and the brief.
  const listsRef = useRef(new Map<string, { order: number; list: StageExportList }>());
  const registerList = useCallback(
    (key: string, order: number, list: StageExportList | null) => {
      if (list) listsRef.current.set(key, { order, list });
      else listsRef.current.delete(key);
    },
    [],
  );
  const visibleLists = () =>
    [...listsRef.current.values()].sort((a, b) => a.order - b.order).map((entry) => entry.list);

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
  const stageData = useLazyLoadQuery<ProgramPerformanceStageQueryType>(
    ProgramPerformanceStageQuery,
    {
      tenantId,
      startDate,
      endDate,
      priorStartDate: priorWin?.startDate ?? startDate,
      priorEndDate: priorWin?.endDate ?? endDate,
      hasPrior: Boolean(priorWin),
      ...territoryArgs,
      ...(activeChannel !== "all" ? { channel: activeChannel } : {}),
    },
    attempt > 0
      ? { fetchPolicy: "network-only", fetchKey: attempt }
      : { fetchPolicy: "store-or-network" },
  );
  const breakdown = stageData.currentBreakdown ?? null;
  const priorBreakdown = stageData.priorBreakdown ?? null;
  const conv = stageData.tenantConversionKpis ?? null;
  const channelSplit: TenantChannelSplitData | null = stageData.tenantChannelSplit ?? null;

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
  const noun: StageNoun = hideSalesMetrics ? "event" : "demo";

  const totalSampled = breakdown?.total ?? 0;
  // `events` counts only events with a sampled number, so it is what averages divide by.
  const sampledEvents = breakdown?.events ?? 0;
  const sampledRecaps = breakdown?.recaps ?? 0;
  const approvedRecaps = breakdown?.approvedRecaps ?? 0;
  const totalEvents = resolveDistinctEventCount(breakdown);
  const avgPerEvent = perEvent(totalSampled, sampledEvents);

  const unit = range === "7d" ? "week" : chartUnit(startDate, endDate);
  const trend = useMemo(() => {
    if (unit === "week") {
      return {
        current: breakdown?.byWeek ?? [],
        prior: priorBreakdown?.byWeek ?? [],
        sales: conv?.byWeek ?? [],
        priorSales: conv?.previousByWeek ?? [],
      };
    }
    const rows = {
      current: monthRows(breakdown?.byMonth),
      prior: monthRows(priorBreakdown?.byMonth),
      sales: monthRows(conv?.byMonth),
      priorSales: monthRows(conv?.previousByMonth),
    };
    // A long range can start years before the program did: open on its first month.
    const first = rows.current.findIndex(
      (m, i) => m.approvedRecaps > 0 || (rows.prior[i]?.approvedRecaps ?? 0) > 0,
    );
    if (first <= 0) return rows;
    return {
      current: rows.current.slice(first),
      prior: rows.prior.slice(first),
      sales: rows.sales.slice(first),
      priorSales: rows.priorSales.slice(first),
    };
  }, [unit, breakdown, priorBreakdown, conv]);

  const priorShortLabel = priorWin?.shortLabel ?? "prior period";
  const comparisonLabel = `vs ${priorShortLabel}`;
  const friendlyDates = useMemo(
    () => formatFriendlyDateRange(startDate, endDate),
    [startDate, endDate],
  );

  const sold = conv?.sold ?? 0;
  const convBase = conv?.engagements ?? 0;
  const convPct = conv?.pct != null && sold > 0 && convBase > 0 ? conv.pct : null;
  const unitsPerDemo = sold > 0 ? perEvent(sold, conv?.events ?? 0) : null;

  const changes = useMemo(() => {
    const priorLabel = priorWin?.longLabel;
    const recapCounts = {
      currentCount: approvedRecaps,
      previousCount: priorBreakdown?.approvedRecaps ?? 0,
      priorLabel,
    };
    const salesCounts = {
      currentCount: conv?.recaps ?? 0,
      previousCount: conv?.previousRecaps ?? 0,
      priorLabel,
    };
    return {
      sampled: percentChange({
        current: totalSampled,
        previous: priorBreakdown?.total,
        ...recapCounts,
      }),
      events: percentChange({
        current: totalEvents,
        previous: priorBreakdown ? resolveDistinctEventCount(priorBreakdown) : null,
        ...recapCounts,
      }),
      avg: percentChange({
        current: averagePerEvent(totalSampled, sampledEvents),
        previous: priorBreakdown
          ? averagePerEvent(priorBreakdown.total, priorBreakdown.events)
          : null,
        ...recapCounts,
      }),
      sold: percentChange({ current: sold, previous: conv?.previousSold, ...salesCounts }),
      conversion: pointChange({
        current: convPct,
        previous: conv?.previousPct,
        currentBase: convBase,
        previousBase: conv?.previousEngagements,
        ...salesCounts,
      }),
    };
  }, [
    priorWin,
    priorBreakdown,
    approvedRecaps,
    totalSampled,
    sampledEvents,
    totalEvents,
    sold,
    convPct,
    convBase,
    conv,
  ]);

  const explainPeriod = useMemo(
    () => ({ startDate, endDate, ...territoryArgs }),
    [startDate, endDate, territoryArgs],
  );

  const lensOptions = useMemo(
    () => buildChannelLensOptions(channelSplit),
    [channelSplit],
  );
  const hasBothRetailAndOnprem =
    (channelSplit?.retailRecaps ?? 0) > 0 && (channelSplit?.onpremRecaps ?? 0) > 0;
  const hasStoreAndField =
    (channelSplit?.retailRecaps ?? 0) + (channelSplit?.onpremRecaps ?? 0) > 0 &&
    (channelSplit?.fieldRecaps ?? 0) > 0;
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

  const primaryLensOptions = useMemo<readonly LeafTabOption<ChannelLens>[]>(() => {
    const pill = (key: ChannelLens, label: string, count: number | null) => ({
      key,
      label,
      count,
      testId: `channel-lens-pill-${key}`,
    });
    if (lensOptions.length === 0) {
      return activeChannel !== "all"
        ? [
            pill("all", "All", channelSplit ? channelSplit.totalEvents : null),
            pill(activeChannel, channelLensLabel(activeChannel), null),
          ]
        : [];
    }
    // Retail and on-premise only: those two are the pills themselves.
    const shown = hasStoreAndField
      ? lensOptions.filter((opt) => !opt.isSubOption)
      : hasBothRetailAndOnprem
        ? lensOptions.filter((opt) => opt.key !== "store")
        : lensOptions;
    return shown.map((opt) => pill(opt.key, opt.label, opt.count));
  }, [lensOptions, activeChannel, channelSplit, hasStoreAndField, hasBothRetailAndOnprem]);

  const hasStorePrimaryOption = primaryLensOptions.some((opt) => opt.key === "store");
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
              count: channelSplit.storeEvents,
              testId: "channel-subpill-store",
            },
            {
              key: "retail",
              label: "In-Store",
              count: channelSplit.retailEvents,
              testId: "channel-subpill-retail",
            },
            {
              key: "onprem",
              label: "On-Premise",
              count: channelSplit.onpremEvents,
              testId: "channel-subpill-onprem",
            },
          ]
        : [],
    [channelSplit],
  );

  const kpiTabs = useMemo<FusedKpiTabItem[]>(() => {
    const source = (metric: KpiMetric, label: string) => (
      <StageKpiSourceTrigger
        tenantId={tenantId}
        metric={metric}
        period={explainPeriod}
        label={label}
        scopeNote={
          activeChannel === "all"
            ? undefined
            : `This explains every channel together, not only ${channelLensLabel(activeChannel)}.`
        }
      />
    );
    const recapNote =
      sampledRecaps < approvedRecaps
        ? `from ${sampledRecaps.toLocaleString("en-US")} of ${plural(approvedRecaps, "approved recap")}`
        : plural(approvedRecaps, "approved recap");
    const sampledTile: FusedKpiTabItem = {
      key: "sampled",
      label: "Consumers sampled",
      figure: <CountReel value={totalSampled} />,
      delta: tileDelta(changes.sampled),
      note: recapNote,
      title: `Show consumers sampled by ${unit}`,
      infoTip: STAGE_KPI_INFO_TIPS.sampled,
      explainSlot: source("consumers_reached", "Consumers sampled"),
    };
    const eventsLabel = hideSalesMetrics ? "Field events" : "Events run";
    // With sales to show, units per demo says more than samples per event.
    const showsAvgTile = hideSalesMetrics || !(sellingApplies && unitsPerDemo != null);
    const eventsNote =
      approvedRecaps > totalEvents
        ? `across ${plural(approvedRecaps, "approved recap")}`
        : "each with an approved recap";
    const eventsTile: FusedKpiTabItem = {
      key: "activations",
      label: eventsLabel,
      figure: <CountReel value={totalEvents} />,
      delta: tileDelta(changes.events),
      note:
        showsAvgTile || avgPerEvent == null ? (
          eventsNote
        ) : (
          <>
            <span className="block">{eventsNote}</span>
            <span className="block mt-0.5" data-testid="events-per-event-note">
              {`${
                avgPerEvent < 10
                  ? formatStageValue(avgPerEvent, "sampled", "perDemo")
                  : Math.round(avgPerEvent).toLocaleString("en-US")
              } consumers per event${sampledEvents < totalEvents ? " with a count" : ""}`}
            </span>
          </>
        ),
      title: `Show ${eventsLabel.toLowerCase()} by ${unit}`,
      infoTip: STAGE_KPI_INFO_TIPS.activations,
      explainSlot: source("total_engagements", eventsLabel),
    };
    const avgTile: FusedKpiTabItem = {
      key: "avg",
      label: "Avg / event",
      figure:
        avgPerEvent == null ? (
          "—"
        ) : avgPerEvent < 10 ? (
          formatStageValue(avgPerEvent, "sampled", "perDemo")
        ) : (
          <CountReel value={avgPerEvent} />
        ),
      delta: tileDelta(changes.avg),
      note:
        sampledEvents < totalEvents
          ? `sampled, across ${plural(sampledEvents, "event")} with a count`
          : "sampled per event",
      title: `Show consumers sampled per event by ${unit}`,
      infoTip: STAGE_KPI_INFO_TIPS.avg,
    };

    if (hideSalesMetrics) {
      const engaged = channelSplit?.fieldPeopleEngaged ?? 0;
      const samplesPerHr = channelSplit?.fieldSamplesPerHour ?? null;
      const hours = channelSplit?.fieldHours ?? 0;
      const venues = channelSplit?.fieldVenuesHit ?? 0;
      return [
        sampledTile,
        {
          key: "engaged",
          label: "People engaged",
          figure: engaged > 0 ? <CountReel value={engaged} /> : "—",
          note: venues > 0 ? `${plural(venues, "venue")} hit` : "field event reach",
          title: "People engaged at approved field events",
          infoTip:
            "People engaged at approved field events in this window, including those who did not take a sample.",
        },
        {
          key: "samples_per_hour",
          label: "Samples / hr",
          figure: samplesPerHr != null ? samplesPerHr.toFixed(1) : "—",
          note:
            hours > 0 ? `across ${hours.toFixed(0)} field event hours` : "No field event hours logged",
          title: "Samples handed out per field event hour",
          infoTip:
            "Field samples handed out ÷ hours logged at approved field events in this window.",
        },
        eventsTile,
        avgTile,
      ];
    }

    const onpremSpend = channelSplit?.onpremAccountSpend ?? 0;
    const onpremAccounts = channelSplit?.onpremAccountsHit ?? 0;
    const tabSpend = `$${Math.round(onpremSpend).toLocaleString("en-US")} tab spend`;
    const unitsSoldNote =
      activeChannel === "onprem" && onpremSpend > 0
        ? `${tabSpend}${onpremAccounts > 0 ? ` · ${plural(onpremAccounts, "account")}` : ""}`
        : activeChannel === "store" && onpremSpend > 0
          ? `${tabSpend} · retail & on-prem`
          : activeChannel === "retail"
            ? "in-store retail recaps"
            : activeChannel === "onprem"
              ? "on-premise recaps"
              : "retail & on-premise recaps";

    return [
      sampledTile,
      ...(sellingApplies
        ? [
            {
              key: "sold",
              label: "Units sold",
              figure: sold > 0 ? <CountReel value={sold} /> : "—",
              delta: tileDelta(changes.sold),
              note:
                sold <= 0
                  ? "No units recorded on approved recaps"
                  : unitsPerDemo != null
                    ? `${formatStageValue(unitsPerDemo, "sold", "perDemo")} per demo counted for sales · ${unitsSoldNote}`
                    : unitsSoldNote,
              title: `Show units sold by ${unit}, product and retailer`,
              infoTip: STAGE_KPI_INFO_TIPS.sold,
              explainSlot: source("products_sold", "Units sold"),
            },
            {
              key: "conversion",
              label: "Conversion %",
              figure: convPct != null ? `${convPct.toFixed(1)}%` : "—",
              delta: tileDelta(changes.conversion),
              note:
                convPct != null ? (
                  <span data-testid="conversion-eligible-base-note">
                    {conversionBasePhrase(sold, convBase)}
                  </span>
                ) : sold > 0
                  ? "No people or samples counted for conversion"
                  : "Waiting on units sold",
              title: `Show conversion by ${unit}, product and retailer`,
              infoTip: STAGE_KPI_INFO_TIPS.conversion,
            },
          ]
        : []),
      eventsTile,
      ...(showsAvgTile ? [avgTile] : []),
    ];
  }, [
    hideSalesMetrics,
    sellingApplies,
    activeChannel,
    channelSplit,
    tenantId,
    explainPeriod,
    changes,
    totalSampled,
    sampledRecaps,
    sampledEvents,
    approvedRecaps,
    totalEvents,
    avgPerEvent,
    sold,
    convPct,
    convBase,
    unitsPerDemo,
    unit,
  ]);

  // A tile can leave when the channel changes; the page then falls back to the first one.
  const activeTab = kpiTabs.find((t) => t.key === activeKpi) ?? kpiTabs[0];
  const effectiveKpi = activeTab.key as StageKpiTabKey;
  const activeKpiLabel = activeTab.label;
  const chartMetric = CHART_METRIC[effectiveKpi];
  const canSwitchMode = supportsPerDemo(chartMetric) && effectiveKpi !== "avg";
  const chartMode: StageMode =
    effectiveKpi === "avg" ? "perDemo" : canSwitchMode ? mode : "total";
  const chartCopy = stageChartCopy(chartMetric, chartMode, noun, unit);

  /** The period's own average, which the bars are read against. */
  const perDemoSummary = (() => {
    if (chartMode !== "perDemo") return null;
    const isSold = chartMetric === "sold";
    const each = isSold ? unitsPerDemo : avgPerEvent;
    const base = isSold ? (conv?.events ?? 0) : sampledEvents;
    if (each == null) return null;
    const which =
      base === totalEvents ? "" : isSold ? " counted for sales" : " with a sampled count";
    return `${formatStageValue(each, chartMetric, "perDemo")} per ${noun} ${
      range === "7d" ? "in these 7 days" : "this period"
    }, across ${plural(base, noun)}${which}`;
  })();
  const chartNote = [range === "7d" ? "Last 6 weeks and this week" : null, perDemoSummary]
    .filter(Boolean)
    .join(" · ");

  /** One line for the changes that are not shown, named only when they differ. */
  const hiddenChangeNote = (() => {
    const shown: Array<[string, PeriodChange]> = [
      ["Consumers sampled", changes.sampled],
      ...(hideSalesMetrics || !sellingApplies || sold <= 0
        ? []
        : ([["Units sold", changes.sold]] as Array<[string, PeriodChange]>)),
    ];
    const hidden = shown.find(([, change]) => change.kind === "hidden");
    if (!hidden) return null;
    return hidden[0] === "Consumers sampled" ? hidden[1].note : `${hidden[0]}: ${hidden[1].note}`;
  })();

  const trendSection = (): StageCsvSection => {
    const weeks = stageWeeks({
      metric: chartMetric,
      mode: chartMode,
      noun,
      sampledWeeks: trend.current,
      salesWeeks: trend.sales,
    });
    const starting = `${unit === "month" ? "Month" : "Week"} starting`;
    const demos = noun === "demo" ? "Demos" : "Events";
    if (chartMetric === "conversion") {
      return {
        heading: chartCopy.title,
        columns: [starting, "Sold", "Counted for conversion", demos, "Conversion %"],
        rows: weeks.map((w) => [w.weekStart, w.total, w.base, w.events, w.value]),
      };
    }
    if (chartMetric === "events") {
      return {
        heading: chartCopy.title,
        columns: [starting, chartCopy.measure],
        rows: weeks.map((w) => [w.weekStart, w.total]),
      };
    }
    return {
      heading: chartCopy.title,
      columns: [
        starting,
        chartMetric === "sold" ? "Units sold" : "Consumers sampled",
        demos,
        `Per ${noun}`,
      ],
      rows: weeks.map((w) => [w.weekStart, w.total, w.events, w.perDemo]),
    };
  };

  const headline = {
    friendlyDates,
    channelLabel: channelLensLabel(activeChannel),
    activeKpiLabel,
    totalSampled,
    sold,
    convPct,
    convBase,
    totalEvents,
    countedEvents: sampledEvents,
    avgPerEvent,
  };

  const handleCopyBrief = async () => {
    const brief = formatStageExecutiveBrief({
      sectionTitle,
      ...headline,
      changes,
      topBreakdownRows: visibleLists()[0]?.rows.slice(0, 5) ?? [],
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
    const csv = buildStageBreakdownCsv({
      ...headline,
      sections: [
        trendSection(),
        ...visibleLists().map((list) => ({
          heading: list.heading,
          columns: [
            list.categoryHeader,
            list.valueHeader,
            ...(list.secondaryHeader ? [list.secondaryHeader] : []),
          ],
          rows: list.rows.map((row) => [
            row.label,
            row.value,
            ...(list.secondaryHeader ? [row.secondary ?? null] : []),
          ]),
        })),
      ],
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `program-performance-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartTools: ChartTool[] = [
    {
      key: "compare-prior",
      label: "Compare with prior period",
      icon: <History size={13.5} strokeWidth={1.75} />,
      checked: comparePrior,
      onSelect: toggleComparePrior,
      testId: "stage-compare-prior-toggle",
    },
    {
      key: "benchmark",
      label: "Benchmark",
      icon: <Target size={13.5} strokeWidth={1.75} />,
      checked: showBenchmark,
      onSelect: () => setShowBenchmark((prev) => !prev),
      testId: "stage-benchmark-toggle",
    },
  ];
  const chartProps = {
    tenantId,
    metric: chartMetric,
    mode: chartMode,
    noun,
    note: NO_TREND[effectiveKpi] ?? null,
    hideAskAboutChart: hideHeaderActions,
    menuTools: chartTools,
    toolsSlot: chartToolsSlot,
    height: 280,
    plotClassName: "spark-stage-plot h-[240px] sm:h-[280px]",
  };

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
      (breakdown?.byState ?? []).filter((s) => s.kind === "named" && s.approvedEvents > 0).length,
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
      channelLabel: activeChannel === "all" ? null : channelLensLabel(activeChannel),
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
    activeChannel,
    friendlyDates,
    startDate,
    endDate,
  ]);

  // The tiles count as on screen while at least half of them shows below the bar that stays.
  // Held as state: an empty program is drawn in another frame, with new tiles to watch.
  const [tiles, setTiles] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!tiles || !onTilesAway || typeof IntersectionObserver === "undefined") return;
    const bar = parseInt(getComputedStyle(tiles).getPropertyValue("--spark-dash-bar-h"), 10) || 0;
    const observer = new IntersectionObserver(
      (entries) => onTilesAway(entries[entries.length - 1].intersectionRatio < 0.5),
      { root: tiles.closest(".spark-main-scroll"), rootMargin: `-${bar}px 0px 0px 0px`, threshold: 0.5 },
    );
    observer.observe(tiles);
    return () => {
      observer.disconnect();
      onTilesAway(false);
    };
  }, [tiles, onTilesAway]);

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
              <h2 className="spark-section-title">{sectionTitle}</h2>
            ) : null}
            <span
              className="text-xs font-medium tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {friendlyDates}
              {kpiTabs.some((tab) => tab.delta) ? ` · ${comparisonLabel}` : ""}
              {hiddenChangeNote ? ` · ${hiddenChangeNote}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hideHeaderActions ? null : (
              <>
                <button
                  type="button"
                  data-testid="stage-copy-brief-btn"
                  onClick={() => void handleCopyBrief()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md cursor-pointer transition hover:opacity-80 whitespace-nowrap"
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
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md cursor-pointer transition hover:opacity-80 whitespace-nowrap"
                  style={{
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                    background: "transparent",
                  }}
                  title="Download this chart and its lists as CSV"
                >
                  <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  data-testid="stage-ask-spark-btn"
                  onClick={handleAskSpark}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md cursor-pointer transition hover:opacity-80 whitespace-nowrap"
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

      <div ref={setTiles} className="spark-stage-tiles">
        <FusedKpiHeaderBand
          items={kpiTabs}
          activeKey={effectiveKpi}
          onSelect={(key) => setActiveKpi(key as StageKpiTabKey)}
          ariaLabel="Program KPI chart switcher"
          lead
        />
      </div>
      <PurchaseIntentRow intent={purchaseIntent} pending={purchaseIntentPending} />
      {photos ? (
        <div className={totalEvents > 0 ? "spark-stage-photos is-beside" : "spark-stage-photos"}>
          {photos}
        </div>
      ) : null}

      <div className="p-4 sm:px-5 space-y-3">
        <StageSplit aside={aside}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="min-w-0 max-sm:w-full sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-3">
              <h3 className="spark-section-subtitle">{chartCopy.title}</h3>
              {chartNote ? (
                <p
                  data-testid="stage-chart-period-note"
                  className="text-xs max-sm:mt-0.5 m-0 leading-relaxed tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {chartNote}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between print:hidden">
              {canSwitchMode && (totalEvents > 0 || range === "7d") ? (
                <LeafTabs
                  size="sm"
                  ariaLabel="Chart values"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { key: "total", label: "Total" },
                    { key: "perDemo", label: noun === "event" ? "Per event" : "Per demo" },
                  ]}
                />
              ) : null}
              <div ref={setChartToolsSlot} className="ml-auto" />
            </div>
          </div>

          <Suspense fallback={<PanelSkeleton label="Loading chart" />}>
            {range === "7d" ? (
              <RecentWeeksPlot
                {...chartProps}
                comparePrior={comparePrior}
                channel={activeChannel}
                showBenchmark={showBenchmark}
              />
            ) : (
              <WeeklyPlot
                {...chartProps}
                startDate={startDate}
                endDate={endDate}
                unit={unit}
                breakdown={breakdown ? { byWeek: trend.current } : null}
                priorBreakdown={comparePrior && priorBreakdown ? { byWeek: trend.prior } : null}
                priorDates={priorWin}
                salesWeeks={trend.sales}
                priorSalesWeeks={comparePrior ? trend.priorSales : []}
                priorShortLabel={priorShortLabel}
                showBenchmark={showBenchmark}
              />
            )}
          </Suspense>
        </StageSplit>

        {/* With nothing approved, the chart's one sentence says it all. */}
        {totalEvents > 0 ? (
          <div
            id="report-velocity"
            className="pt-5"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <Suspense fallback={<PanelSkeleton label="Loading ranked lists" />}>
              <StageRankedLists
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
                metric={chartMetric}
                mode={chartMode}
                noun={noun}
                channel={activeChannel}
                fieldWork={hideSalesMetrics}
                breakdown={breakdown}
                reportedSold={sold}
                onShowSampled={() => setActiveKpi("sampled")}
                register={registerList}
              />
            </Suspense>
          </div>
        ) : null}

        {!hideHeaderActions && !isFieldLens && totalEvents > 0 ? (
          <FunnelConversionStrip
            counted={convBase}
            sold={sold}
            pct={convPct}
            sampled={activeChannel === "all" ? totalSampled : null}
            rangeLabel={rangeLabel || friendlyDates}
          />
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
) => {
  const scope = useActiveTerritoryScope();
  const { onFailed, photos, aside } = props;
  const [failed, setFailed] = useState(false);
  const noteFailed = useCallback(
    (next: boolean) => {
      setFailed(next);
      onFailed?.(next);
    },
    [onFailed],
  );
  return (
    <>
      <RetryOnFailure
        key={`${props.tenantId}|${props.startDate}|${props.endDate}`}
        what="Results"
        resetKey={JSON.stringify(territoryFilterArgs(scope))}
        onFailed={noteFailed}
        className="spark-card px-5 py-4"
      >
        {(attempt) => (
          <Suspense fallback={<PanelSkeleton label="Loading program KPIs & chart" />}>
            <ProgramPerformanceStageInner {...props} attempt={attempt} />
          </Suspense>
        )}
      </RetryOnFailure>
      {/* These two ask for their own data, so they stay when the results do not load. */}
      {failed ? (
        <>
          {photos}
          {aside}
        </>
      ) : null}
    </>
  );
};

export default ProgramPerformanceStage;
