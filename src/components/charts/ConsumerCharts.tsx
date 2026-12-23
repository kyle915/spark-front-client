import { Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import ChartBlock from "@/components/charts/ChartBlock";
import { RankedBarList, RankedBarModeToggle } from "@/components/charts/RankedBarList";
import type { RankedBarCardRow } from "@/shared/copyBrandedCard";
import type { RankedDisplayMode } from "@/components/charts/rankedBarListMath";
import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";
import AskAboutChart from "@/components/explain/AskAboutChart";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { extractCleanSkuFocusName } from "@/components/pages/reports/cohortAndRepeatHelpers";
import { useConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import {
  barTitle,
  productSplit,
  rankedSplit,
  type RankedSplit,
} from "@/lib/consumerBreakdown";
import {
  computePriorDateWindow,
  metricAxisTitle,
  transformSplitRowsByMetric,
  type ReportChartMetric,
  type WeeklyOverlayMetric,
  type WeeklySalesSeriesPoint,
} from "@/components/pages/reports/programReportHelpers";
import type { ChartKind } from "@/lib/dashboardExplain";
import { CanEdit } from "@/shared/ViewOnly";
import { EmptyChart } from "./EmptyChart";
import { StoreHrefLoader } from "./StoreHrefLoader";
import { WeeklyPlot, type WeeklyPlotProps } from "./WeeklyPlot";
import { stageChartCopy, type StageMetric, type StageMode } from "./weeklyStageSeries";

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

const count = (n: number) => n.toLocaleString("en-US");

export type { WeeklyOverlayMetric, WeeklySalesSeriesPoint };

type Window = {
  tenantId: string;
  startDate: string;
  endDate: string;
  metric?: ReportChartMetric;
};

/** Keeps one chart's failed or slow query from taking the page with it. */
const Guard: React.FC<Omit<Window, "metric"> & { title: string; height: number; children: ReactNode }> = ({
  title,
  height,
  children,
  tenantId,
  startDate,
  endDate,
}) => (
  <ErrorBoundary
    key={`${tenantId}|${startDate}|${endDate}`}
    fallback={<EmptyChart title={title}>This chart could not load.</EmptyChart>}
  >
    <Suspense
      fallback={
        <ChartBlock title={title} height={height} expandable={false}>
          <div
            className="flex items-center justify-center rounded-lg px-4"
            style={{
              height,
              background: "rgba(var(--spark-ink-rgb, 20, 22, 15), 0.025)",
            }}
          >
            <SparkWorkingIndicator label={title || "Loading chart"} compact />
          </div>
        </ChartBlock>
      }
    >
      {children}
    </Suspense>
  </ErrorBoundary>
);

/* ───────────────────────── weekly trend ───────────────────────── */

/** The report's three weekly measures, in the chart's own terms. */
const WEEKLY_MEASURE: Record<ReportChartMetric, { metric: StageMetric; mode: StageMode }> = {
  sampled: { metric: "sampled", mode: "total" },
  activations: { metric: "events", mode: "total" },
  avg: { metric: "sampled", mode: "perDemo" },
};

type WeeklyProps = Window &
  Pick<
    WeeklyPlotProps,
    "height" | "overlayMetric" | "weeklyUnitsSeries" | "hideAskAboutChart"
  > & { comparePrior?: boolean };

const WeeklySingle: React.FC<
  WeeklyProps & Pick<WeeklyPlotProps, "priorBreakdown" | "priorShortLabel">
> = ({ metric = "sampled", ...props }) => {
  const breakdown = useConsumerBreakdown(props.tenantId, props.startDate, props.endDate);
  return <WeeklyPlot {...props} {...WEEKLY_MEASURE[metric]} breakdown={breakdown} />;
};

const WeeklyCompared: React.FC<
  WeeklyProps & { prior: { startDate: string; endDate: string; shortLabel: string } }
> = ({ prior, ...props }) => (
  <WeeklySingle
    {...props}
    priorBreakdown={useConsumerBreakdown(props.tenantId, prior.startDate, prior.endDate)}
    priorShortLabel={prior.shortLabel}
  />
);

/** The weekly trend for a window the caller picks (the report's dates). */
export const ConsumersPerWeek: React.FC<WeeklyProps> = (props) => {
  const { metric, mode } = WEEKLY_MEASURE[props.metric ?? "sampled"];
  const prior = props.comparePrior ? computePriorDateWindow(props.startDate, props.endDate) : null;
  return (
    <Guard
      title={stageChartCopy(metric, mode).title}
      height={props.height ?? 300}
      tenantId={props.tenantId}
      startDate={props.startDate}
      endDate={props.endDate}
    >
      {prior ? <WeeklyCompared {...props} prior={prior} /> : <WeeklySingle {...props} />}
    </Guard>
  );
};

/* ───────────────────────── ranked splits ───────────────────────── */

const ROW_HEIGHT = 40;
const splitHeight = (rows: number) => Math.max(96, rows * ROW_HEIGHT + 24);

const RankedSplitChart: React.FC<{
  title: string;
  measure: string;
  split: RankedSplit;
  empty: string;
  noun: string;
  where: string;
  ask: { tenantId: string; startDate: string; endDate: string; chart: ChartKind };
  showFoldedTailNote?: boolean;
  hrefByLabel?: Record<string, string>;
  onBarSelect?: (bar: RankedSplit["bars"][number]) => void;
  renderBarAction?: (bar: RankedSplit["bars"][number]) => React.ReactNode;
}> = ({
  title,
  measure,
  split,
  empty,
  noun,
  where,
  ask,
  showFoldedTailNote = true,
  hrefByLabel,
  onBarSelect,
  renderBarAction,
}) => {
  const { bars, aside } = split;
  const [displayMode, setDisplayMode] = useState<RankedDisplayMode>("absolute");
  const nonAdditive = /avg|average|rate|%|per /i.test(measure);

  const listRows = useMemo(
    () =>
      bars.map((b, idx) => ({
        key: `${idx}-${b.label}`,
        label: b.label,
        value: b.value,
        quiet: b.context,
        venue: b.venue,
        href: !b.context && !b.venue ? (hrefByLabel?.[b.label] ?? null) : null,
      })),
    [bars, hrefByLabel],
  );

  const rankedCardRows = useMemo<RankedBarCardRow[]>(
    () =>
      bars.map((b) => ({
        label: barTitle(b),
        value: b.value,
        valueFormatted: count(b.value),
        sharePct:
          !nonAdditive && split.total > 0
            ? (b.value / split.total) * 100
            : null,
        quiet: b.context,
      })),
    [bars, nonAdditive, split.total],
  );

  if (bars.length === 0) return <EmptyChart title={title}>{empty}</EmptyChart>;
  if (bars.length === 1 && !aside) {
    const only = bars[0];
    return (
      <EmptyChart title={title}>
        <span style={{ color: "var(--spark-text)" }}>
          {only.context
            ? `${only.label} for any of the ${count(only.value)}.`
            : `All ${count(only.value)} ${where} ${only.label}.`}
        </span>
      </EmptyChart>
    );
  }
  const categoryTitle =
    noun === "store" ? "Store" : noun === "state" ? "State" : "Product";
  return (
    <div className="flex flex-col gap-2">
      <ChartBlock
        title={title}
        height={splitHeight(bars.length)}
        autoHeight
        categoryHeader={categoryTitle}
        valueHeader={measure}
        rankedRows={rankedCardRows}
        headerAction={
          !nonAdditive ? (
            <RankedBarModeToggle
              mode={displayMode}
              onChange={setDisplayMode}
              ariaLabel={`${title} display mode`}
            />
          ) : undefined
        }
        tableRows={bars.map((b) => ({
          label: barTitle(b),
          value: b.value,
        }))}
      >
        <RankedBarList
          rows={listRows}
          total={split.total}
          mode={displayMode}
          nonAdditive={nonAdditive}
          ariaLabel={`${title}: top ${bars[0]?.label ?? ""} (${count(bars[0]?.value ?? 0)})`}
          onRowSelect={
            onBarSelect
              ? (_row, idx) => {
                  const hit = bars[idx];
                  if (hit && !hit.context) onBarSelect(hit);
                }
              : undefined
          }
          renderRowAction={
            renderBarAction
              ? (_row, idx) => {
                  const hit = bars[idx];
                  if (!hit || hit.context) return null;
                  return renderBarAction(hit);
                }
              : undefined
          }
        />
      </ChartBlock>
      {aside && showFoldedTailNote ? (
        <p className="text-xs" style={META}>
          {aside.count
            ? `The other ${count(aside.count)} ${noun}${aside.count === 1 ? "" : "s"} add ${count(aside.value)}.`
            : `Other ${noun}s add ${count(aside.value)}.`}
        </p>
      ) : null}
      {split.bars.some((b) => b.context && b.label === "No store on the event") ? (
        <p className="text-xs" style={META}>
          No store on the event is approved recaps whose event has no store.
        </p>
      ) : null}
      {split.hasVenue ? (
        <p className="text-xs" style={META}>
          Festivals and event activations are shown by venue, marked (venue).
        </p>
      ) : null}
      <AskAboutChart {...ask} title={title} />
    </div>
  );
};

const PRODUCT_TITLE = "Samples handed out by product";

const StoreInner: React.FC<Window> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const axisCopy = metricAxisTitle("store", metric);
  const [linkedByLabel, setHrefByLabel] = useState<Record<string, string>>({});
  // A placed store carries its own page key; names are only a fallback.
  const hrefByLabel = useMemo(() => {
    const out = { ...linkedByLabel };
    for (const row of breakdown?.byStore ?? []) {
      if (row.storeKey) out[row.label] = `/store/${row.storeKey}`;
    }
    return out;
  }, [linkedByLabel, breakdown]);
  const { split, liftedUnlinked } = useMemo(() => {
    const rawRows = transformSplitRowsByMetric(breakdown?.byStore ?? [], metric);
    const hasNamed = rawRows.some(
      (r) => (r.kind === "named" || r.kind === "venue") && r.consumers > 0,
    );
    const missingTotal = rawRows
      .filter((r) => r.kind === "missing")
      .reduce((s, r) => s + r.consumers, 0);
    const rowsForBars =
      hasNamed && missingTotal > 0
        ? rawRows.filter((r) => r.kind !== "missing")
        : rawRows;
    return {
      split: rankedSplit(rowsForBars, {
        missingLabel: "No store on the event",
        namedCount: breakdown?.storeCount,
      }),
      liftedUnlinked:
        metric === "sampled" && hasNamed && missingTotal > 0 ? missingTotal : 0,
    };
  }, [breakdown, metric]);

  const storeLabels = useMemo(
    () => split.bars.filter((b) => !b.context && !b.venue).map((b) => b.label),
    [split.bars],
  );

  const handleLinksResolved = useCallback((next: Record<string, string>) => {
    setHrefByLabel((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  if (!breakdown) return <EmptyChart title={axisCopy.title}>This chart could not load.</EmptyChart>;
  return (
    <div className="flex flex-col gap-2">
      {tenantId && storeLabels.length > 0 ? (
        <ErrorBoundary key={tenantId} fallback={null}>
          <Suspense fallback={null}>
            <StoreHrefLoader
              tenantId={tenantId}
              labels={storeLabels}
              onResolved={handleLinksResolved}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <RankedSplitChart
        title={axisCopy.title}
        measure={axisCopy.measure}
        split={split}
        empty="No approved recaps in these dates."
        noun="store"
        ask={{ tenantId, startDate, endDate, chart: "consumers_by_store" }}
        where="at"
        showFoldedTailNote={metric !== "avg"}
        hrefByLabel={hrefByLabel}
        onBarSelect={(bar) => {
          if (bar.venue) return;
          const href = hrefByLabel[bar.label];
          const storeKey =
            href && href.startsWith("/store/")
              ? href.slice("/store/".length)
              : undefined;
          useStoreSheetStore.getState().openStoreSheet({
            ...(storeKey ? { storeKey } : {}),
            storeName: bar.label,
            fallbackTitle: bar.label,
          });
        }}
      />
      {liftedUnlinked > 0 ? (
        <p className="text-xs flex items-center gap-2 flex-wrap" style={META}>
          <span>
            +{count(liftedUnlinked)} samples from events with no linked retail store (omitted from bars so store rankings stay to scale).
          </span>
          <Link to="/recaps/list" className="underline" style={SECONDARY}>
            Review recaps →
          </Link>
        </p>
      ) : null}
    </div>
  );
};

const StateInner: React.FC<
  Window & { onCrossFilterState?: (stateLabel: string) => void }
> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
  onCrossFilterState,
}) => {
  const navigate = useNavigate();
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const axisCopy = metricAxisTitle("state", metric);
  const split = useMemo(
    () =>
      rankedSplit(transformSplitRowsByMetric(breakdown?.byState ?? [], metric), {
        missingLabel: "No state recorded",
        namedCount: breakdown?.stateCount,
      }),
    [breakdown, metric],
  );
  if (!breakdown) return <EmptyChart title={axisCopy.title}>This chart could not load.</EmptyChart>;
  return (
    <RankedSplitChart
      title={axisCopy.title}
      measure={axisCopy.measure}
      split={split}
      empty="No approved recaps in these dates."
      noun="state"
      ask={{ tenantId, startDate, endDate, chart: "consumers_by_state" }}
      where="in"
      showFoldedTailNote={metric !== "avg"}
      onBarSelect={(bar) => {
        if (bar.context || bar.venue) return;
        if (onCrossFilterState) {
          onCrossFilterState(bar.label);
        } else {
          navigate(`/account-map?state=${encodeURIComponent(bar.label)}`);
        }
      }}
      renderBarAction={(bar) => {
        if (bar.context || bar.venue) return null;
        return (
          <button
            type="button"
            onClick={() =>
              navigate(`/account-map?state=${encodeURIComponent(bar.label)}`)
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Open ${bar.label} on Account Map`}
          >
            Map ↗
          </button>
        );
      }}
    />
  );
};

const ProductInner: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantSkuPulseQueryType>(
    TenantSkuPulseQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const pulse = data.tenantSkuPulse;
  const split = useMemo(
    () => productSplit(pulse?.items ?? [], pulse?.totalSamples ?? 0),
    [pulse],
  );
  return (
    <RankedSplitChart
      title={PRODUCT_TITLE}
      measure="Samples handed out"
      split={split}
      empty="No recap in these dates logged samples by product."
      noun="product"
      ask={{ tenantId, startDate, endDate, chart: "samples_by_product" }}
      where="were"
      onBarSelect={(bar) => {
        if (bar.context) return;
        const skuName = extractCleanSkuFocusName(bar.label);
        if (!skuName) return;
        navigate(`/reports/sku-scorecard?sku=${encodeURIComponent(skuName)}`);
      }}
      renderBarAction={(bar) => {
        if (bar.context) return null;
        const skuName = extractCleanSkuFocusName(bar.label);
        if (!skuName) return null;
        return (
          <CanEdit>
          <button
            type="button"
            onClick={() =>
              useBuyerPackStore.getState().openBuyerPack({
                tenantId,
                startDate,
                endDate,
                skuFocus: [skuName],
              })
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Build a SKU-focused Buyer Pack for ${skuName}`}
          >
            Build SKU Buyer Pack
          </button>
          </CanEdit>
        );
      }}
    />
  );
};

export const ConsumersByStore: React.FC<Window> = (props) => (
  <Guard
    title={metricAxisTitle("store", props.metric ?? "sampled").title}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <StoreInner {...props} />
  </Guard>
);

const RetailerInner: React.FC<
  Window & { onCrossFilterChain?: (chain: string) => void }
> = ({ tenantId, startDate, endDate, metric = "sampled", onCrossFilterChain }) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const title =
    metric === "activations"
      ? "Approved activations by retailer"
      : metric === "avg"
        ? "Avg sampled per activation by retailer"
        : "Consumers sampled by retailer";
  const measure = metricAxisTitle("store", metric).measure;

  const split = useMemo(() => {
    // One row per chain, added up on the server: the store list is cut off at its largest stores.
    const chains = (breakdown?.byRetailer ?? []).filter(
      (row) => row.kind !== "missing" && row.kind !== "other",
    );
    return rankedSplit(transformSplitRowsByMetric(chains, metric), {
      missingLabel: "Unassigned retailer",
      namedCount: breakdown?.retailerCount,
    });
  }, [breakdown, metric]);

  if (!breakdown) {
    return <EmptyChart title={title}>This chart could not load.</EmptyChart>;
  }
  return (
    <RankedSplitChart
      title={title}
      measure={measure}
      split={split}
      empty="No approved recaps in these dates."
      noun="store"
      ask={{ tenantId, startDate, endDate, chart: "consumers_by_store" }}
      where="at"
      showFoldedTailNote={metric !== "avg"}
      onBarSelect={
        onCrossFilterChain
          ? (bar) => {
              if (!bar.context && !bar.venue) {
                onCrossFilterChain(bar.label);
              }
            }
          : undefined
      }
      renderBarAction={(bar) => {
        if (bar.venue || bar.context) return null;
        return (
          <CanEdit>
          <button
            type="button"
            onClick={() =>
              useBuyerPackStore.getState().openBuyerPack({
                retailer: bar.label,
                tenantId,
                startDate,
                endDate,
                autoGenerate: true,
              })
            }
            className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
            title={`Build a 1-click Buyer Pitch Pack for ${bar.label}`}
          >
            Build Buyer Pack
          </button>
          </CanEdit>
        );
      }}
    />
  );
};

export const ConsumersByRetailer: React.FC<
  Window & { onCrossFilterChain?: (chain: string) => void }
> = (props) => (
  <Guard
    title="Consumers sampled by retailer"
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <RetailerInner {...props} />
  </Guard>
);

export const ConsumersByState: React.FC<
  Window & { onCrossFilterState?: (stateLabel: string) => void }
> = (props) => (
  <Guard
    title={metricAxisTitle("state", props.metric ?? "sampled").title}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <StateInner {...props} />
  </Guard>
);

export const SamplesByProduct: React.FC<Window> = (props) => (
  <Guard
    title={PRODUCT_TITLE}
    height={splitHeight(6)}
    tenantId={props.tenantId}
    startDate={props.startDate}
    endDate={props.endDate}
  >
    <ProductInner {...props} />
  </Guard>
);

const AddsUpInner: React.FC<Window> = ({
  tenantId,
  startDate,
  endDate,
  metric = "sampled",
}) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  if (!breakdown || breakdown.total <= 0) return null;
  if (metric !== "sampled") {
    return (
      <p className="text-xs" style={META}>
        Calculated across {count(breakdown.recaps)} approved{" "}
        {breakdown.recaps === 1 ? "recap" : "recaps"}, dated by the event.
      </p>
    );
  }
  return (
    <p className="text-xs" style={META}>
      The week, store and state charts each add up to the {count(breakdown.total)} consumers
      sampled at the top. All of them count approved recaps, dated by the event.
    </p>
  );
};

export const ConsumersAddUpNote: React.FC<Window> = (props) => (
  <ErrorBoundary key={`${props.tenantId}|${props.startDate}|${props.endDate}`} fallback={null}>
    <Suspense fallback={null}>
      <AddsUpInner {...props} />
    </Suspense>
  </ErrorBoundary>
);
