import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useInRouterContext, useNavigate } from "react-router";
import ErrorBoundary from "@/components/ErrorBoundary";
import { TenantActivationBreakdownQuery } from "@/api/queries/TenantActivationBreakdownQuery";
import type { TenantActivationBreakdownQuery as TenantActivationBreakdownQueryType } from "@api/queries/__generated__/TenantActivationBreakdownQuery.graphql";
import { TenantConversionKpisQuery } from "@/api/queries/TenantConversionKpisQuery";
import type { TenantConversionKpisQuery as TenantConversionKpisQueryType } from "@api/queries/__generated__/TenantConversionKpisQuery.graphql";
import { TenantFieldCadenceQuery } from "@/api/queries/TenantFieldCadenceQuery";
import type { TenantFieldCadenceQuery as TenantFieldCadenceQueryType } from "@api/queries/__generated__/TenantFieldCadenceQuery.graphql";
import { TenantKpiComparisonQuery } from "@/api/queries/TenantKpiComparisonQuery";
import type { TenantKpiComparisonQuery as TenantKpiComparisonQueryType } from "@api/queries/__generated__/TenantKpiComparisonQuery.graphql";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import { TenantWhatChangedQuery } from "@/api/queries/TenantWhatChangedQuery";
import type { TenantWhatChangedQuery as TenantWhatChangedQueryType } from "@api/queries/__generated__/TenantWhatChangedQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { collapseSamplingKpis } from "@/lib/collapseSamplingKpis";
import {
  audienceGapLabel,
  computeRateDelta,
  formatRateDeltaLabel,
  type RateDelta,
} from "@/lib/periodDelta";
import { conversionSplitNote } from "@/shared/sparkStat";
import { useAlertStore } from "@/store/alertStore";
import {
  ACTIVATION_BADGE_LABEL,
  buildProgramPulseCopy,
  buildProgramPulseOneLiner,
  type MixBucket,
  type SkuRow,
} from "@/components/insights/programPulseCopy";

/**
 * Executive Insights strip: conversion (Retail+On-Prem), trial quality,
 * this-week field cadence, activation-mix badges, top SKUs sampled, and a
 * one-liner + Slack copy built only from aggregates already on the page.
 */

const fmt = (n: number) => n.toLocaleString();

const ACTIVATION_BADGE_COLOR: Record<string, string> = {
  retail: "var(--spark-orange)",
  onprem: "rgba(var(--spark-ink-rgb),0.65)",
  event: "var(--spark-sky)",
  other: "var(--spark-text-meta)",
};

const CHANNEL_SPLIT_PULSE_QUERY = `query ProgramPulseChannelSplit($tenantId: ID!, $startDate: String, $endDate: String) {
  tenantChannelSplit(tenantId: $tenantId, startDate: $startDate, endDate: $endDate) {
    retailRecaps
    onpremRecaps
    fieldRecaps
    totalRecaps
  }
}`;

type PulseChannelCounts = {
  retailRecaps: number;
  onpremRecaps: number;
  fieldRecaps: number;
  totalRecaps: number;
};

const rateChip = (
  d: RateDelta,
): { label: string; attention: boolean } | null => {
  if (d.kind === "none") return null;
  // Orange only when the rate moved the wrong way (attention-worthy).
  const attention = d.kind === "pts" && d.pts < 0;
  return { label: formatRateDeltaLabel(d), attention };
};

const Tile: React.FC<{
  eyebrow: string;
  label: string;
  value: string;
  hint?: string;
  chip?: { label: string; attention: boolean } | null;
  accent?: "good" | "orange" | "neutral";
  banded?: boolean;
}> = ({
  eyebrow,
  label,
  value,
  hint,
  chip,
  accent = "neutral",
  banded = false,
}) => (
  <div
    className={
      banded
        ? "spark-kpi-lockup px-3.5 py-2.5 min-w-0"
        : "spark-kpi-lockup rounded-xl border border-spark-hairline px-3.5 py-2.5 min-w-0"
    }
  >
    <p className="spark-kpi-label text-[11px]">{eyebrow}</p>
    <p className="spark-kpi-label mt-0.5 text-spark-secondary">{label}</p>
    <div className="flex items-baseline gap-2 mt-1 flex-wrap">
      <p
        className={`spark-kpi-value${accent === "orange" ? " is-orange" : ""}`}
        style={{ fontSize: "1.5rem" }}
      >
        {value}
      </p>
      {chip ? (
        <span
          className={`spark-kpi-delta${chip.attention ? " is-attention" : ""}`}
        >
          {chip.label}
        </span>
      ) : null}
    </div>
    {hint ? (
      <p className="spark-stat-hint mt-1.5 text-xs tracking-[-0.005em]">
        {hint}
      </p>
    ) : null}
  </div>
);

/** Isolated so a missing/pre-deploy `tenantSkuPulse` field cannot blank the strip. */
const SkuPulseLoader: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onData: (data: { topSkus: SkuRow[]; totalSamples: number }) => void;
}> = ({ tenantId, startDate, endDate, onData }) => {
  const skuData = useLazyLoadQuery<TenantSkuPulseQueryType>(
    TenantSkuPulseQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );
  const sku = skuData.tenantSkuPulse;
  useEffect(() => {
    onData({
      topSkus: (sku?.items ?? []).map((i) => ({
        product: i.product,
        samples: i.samples,
      })),
      totalSamples: sku?.totalSamples ?? 0,
    });
  }, [sku?.items, sku?.totalSamples, onData]);
  return null;
};

type ConvValue = TenantConversionKpisQueryType["response"]["tenantConversionKpis"];
type CadenceValue = TenantFieldCadenceQueryType["response"]["tenantFieldCadence"];
type CompareValue = TenantKpiComparisonQueryType["response"]["tenantKpiComparison"];
type MixValue = TenantActivationBreakdownQueryType["response"]["tenantActivationBreakdown"];
type WhatChangedValue = TenantWhatChangedQueryType["response"]["tenantWhatChanged"];

export type ChangeDriverItem = {
  readonly dimension: string;
  readonly key: string;
  readonly label: string;
  readonly metric: string;
  readonly delta: number;
  readonly priorValue: number;
  readonly currentValue: number;
  readonly direction: string;
  readonly shareOfChangePct?: number | null;
};

export type WhatChangedPayload = {
  readonly text: string;
  readonly source?: string;
  readonly previousStartDate?: string | null;
  readonly previousEndDate?: string | null;
  readonly conversionDeltaPts?: number | null;
  readonly drivers: ReadonlyArray<ChangeDriverItem>;
};

function formatDriverDelta(driver: ChangeDriverItem): string {
  if (driver.metric === "conversion") {
    const sign = driver.delta > 0 ? "+" : "";
    return `${sign}${driver.delta.toFixed(1)} pts`;
  }
  const rounded = Math.round(driver.delta);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("en-US")} sampled`;
}

function driverDimensionTag(dimension: string): string {
  if (dimension === "state") return "State";
  if (dimension === "chain") return "Retailer";
  if (dimension === "sku") return "Product";
  return dimension;
}

function driverChipTooltip(driver: ChangeDriverItem): string {
  const unit = driver.metric === "conversion" ? "%" : "";
  const prior =
    driver.metric === "conversion"
      ? `${driver.priorValue.toFixed(1)}${unit}`
      : Math.round(driver.priorValue).toLocaleString("en-US");
  const curr =
    driver.metric === "conversion"
      ? `${driver.currentValue.toFixed(1)}${unit}`
      : Math.round(driver.currentValue).toLocaleString("en-US");
  const action =
    driver.dimension === "chain"
      ? `Click to filter report by ${driver.label}`
      : driver.dimension === "state"
        ? `Click to filter report by ${driver.label}`
        : `Click to inspect ${driver.label} on SKU Scorecard`;
  const share =
    typeof driver.shareOfChangePct === "number" && Number.isFinite(driver.shareOfChangePct)
      ? ` · ${Math.round(driver.shareOfChangePct)}% of change`
      : "";
  return `${prior} → ${curr}${share} · ${action}`;
}

function skuDriverHref(key: string): string {
  return `/reports/sku-scorecard?sku=${encodeURIComponent(key)}`;
}

const DriverLedgerRowContent: React.FC<{
  driver: ChangeDriverItem;
  isDown: boolean;
  barPct: number;
}> = ({ driver, isDown, barPct }) => (
  <>
    <span className="flex items-center gap-2 min-w-0">
      <span
        className="text-[11px] font-medium uppercase tracking-wider shrink-0"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {driverDimensionTag(driver.dimension)}
      </span>
      {" "}
      <span
        className="text-xs font-medium truncate min-w-0"
        style={{ color: "var(--spark-text)" }}
      >
        {driver.label}
      </span>
    </span>
    {" "}
    <span className="flex items-center gap-2.5 shrink-0 tab-num">
      <span
        aria-hidden="true"
        className="hidden sm:inline-block w-12 h-1.5 rounded-full overflow-hidden shrink-0"
        style={{ background: "var(--spark-surface-2)" }}
      >
        <span
          className="block h-full rounded-full"
          style={{
            width: `${barPct}%`,
            background: isDown ? "var(--spark-orange)" : "var(--spark-ok-ink)",
            opacity: 0.78,
          }}
        />
      </span>
      <span
        className="text-xs font-semibold whitespace-nowrap"
        style={{
          color: isDown ? "var(--spark-orange)" : "var(--spark-ok-ink)",
        }}
      >
        {formatDriverDelta(driver)}
      </span>
    </span>
  </>
);

const RouterDriverChipButton: React.FC<{
  driver: ChangeDriverItem;
  barPct: number;
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
}> = ({ driver, barPct, onCrossFilterChain, onCrossFilterState }) => {
  const navigate = useNavigate();
  const isDown = driver.direction === "down" || driver.delta < 0;
  const handleClick = () => {
    if (driver.dimension === "chain") {
      onCrossFilterChain?.(driver.key);
    } else if (driver.dimension === "state") {
      onCrossFilterState?.(driver.key);
    } else if (driver.dimension === "sku") {
      navigate(skuDriverHref(driver.key));
    }
  };
  return (
    <button
      type="button"
      data-testid="what-changed-driver-chip"
      data-driver-dimension={driver.dimension}
      data-driver-key={driver.key}
      onClick={handleClick}
      title={driverChipTooltip(driver)}
      className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[8px] text-left cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)] active:scale-[0.995]"
      style={{
        background: "transparent",
        color: isDown ? "var(--spark-orange)" : "var(--spark-ok-ink)",
        border: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      <DriverLedgerRowContent driver={driver} isDown={isDown} barPct={barPct} />
    </button>
  );
};

const StaticDriverChipButton: React.FC<{
  driver: ChangeDriverItem;
  barPct: number;
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
}> = ({ driver, barPct, onCrossFilterChain, onCrossFilterState }) => {
  const isDown = driver.direction === "down" || driver.delta < 0;
  const handleClick = () => {
    if (driver.dimension === "chain") {
      onCrossFilterChain?.(driver.key);
    } else if (driver.dimension === "state") {
      onCrossFilterState?.(driver.key);
    } else if (driver.dimension === "sku" && typeof window !== "undefined") {
      window.location.assign(skuDriverHref(driver.key));
    }
  };
  return (
    <button
      type="button"
      data-testid="what-changed-driver-chip"
      data-driver-dimension={driver.dimension}
      data-driver-key={driver.key}
      onClick={handleClick}
      title={driverChipTooltip(driver)}
      className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-[8px] text-left cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)] active:scale-[0.995]"
      style={{
        background: "transparent",
        color: isDown ? "var(--spark-orange)" : "var(--spark-ok-ink)",
        border: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      <DriverLedgerRowContent driver={driver} isDown={isDown} barPct={barPct} />
    </button>
  );
};

export const ExecutiveInsightsSkeleton: React.FC<{ chromeless?: boolean }> = ({
  chromeless = false,
}) => (
  <div
    data-testid="executive-insights-skeleton"
    aria-busy="true"
    aria-label="Loading program pulse"
    className={
      chromeless
        ? "min-h-[84px] rounded-xl p-4 spark-skeleton-bar border border-spark-hairline"
        : "spark-card spark-data-card rounded-xl min-h-[84px] spark-skeleton-bar"
    }
  >
    <div
      className="h-3 w-28 rounded"
      style={{ background: "rgba(var(--spark-ink-rgb),0.08)" }}
    />
    <div
      className="h-4 w-3/4 max-w-md rounded mt-3"
      style={{ background: "rgba(var(--spark-ink-rgb),0.06)" }}
    />
  </div>
);

export const WhatChangedDriversCard: React.FC<{
  whatChanged: WhatChangedPayload | null | undefined;
  chromeless?: boolean;
  hideText?: boolean;
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
}> = ({
  whatChanged,
  chromeless = false,
  hideText = false,
  onCrossFilterChain,
  onCrossFilterState,
}) => {
  const inRouter = useInRouterContext();
  const text = whatChanged?.text?.trim() ?? "";
  const drivers = whatChanged?.drivers ?? [];
  const convPts = whatChanged?.conversionDeltaPts;
  const hasConvPts =
    typeof convPts === "number" &&
    Number.isFinite(convPts) &&
    Math.abs(convPts) >= 0.1;

  if ((!text || hideText) && drivers.length === 0) return null;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p
          className="label-mini m-0"
          style={{ color: "var(--spark-text-meta)" }}
        >
          What changed
        </p>
        {hasConvPts ? (
          <span
            className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tab-num"
            style={
              convPts < 0
                ? {
                    background: "rgba(var(--spark-orange-rgb, 239, 90, 42), 0.10)",
                    color: "var(--spark-orange)",
                    border: "1px solid rgba(var(--spark-orange-rgb, 239, 90, 42), 0.28)",
                  }
                : {
                    background: "var(--spark-ok-bg)",
                    color: "var(--spark-ok-ink)",
                    border: "1px solid var(--spark-ok-border)",
                  }
            }
          >
            Conversion {convPts > 0 ? "+" : ""}
            {convPts.toFixed(1)} pts
          </span>
        ) : null}
      </div>
      {text && !hideText ? (
        <p
          className="text-sm leading-relaxed m-0 mt-1.5 max-w-3xl"
          style={{ color: "var(--spark-text)" }}
        >
          {text}
        </p>
      ) : null}
      {drivers.length > 0 ? (
        (() => {
          const maxAbsDelta = Math.max(
            1,
            ...drivers.map((d) => Math.abs(d.delta || 0)),
          );
          return (
            <div
              data-testid="what-changed-driver-ledger"
              className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5 mt-2.5 print:hidden"
              role="group"
              aria-label="What changed drivers"
            >
              {drivers.map((driver) => {
                const barPct = Math.max(
                  10,
                  Math.round((Math.abs(driver.delta || 0) / maxAbsDelta) * 100),
                );
                return inRouter ? (
                  <RouterDriverChipButton
                    key={`${driver.dimension}|${driver.key}|${driver.metric}`}
                    driver={driver}
                    barPct={barPct}
                    onCrossFilterChain={onCrossFilterChain}
                    onCrossFilterState={onCrossFilterState}
                  />
                ) : (
                  <StaticDriverChipButton
                    key={`${driver.dimension}|${driver.key}|${driver.metric}`}
                    driver={driver}
                    barPct={barPct}
                    onCrossFilterChain={onCrossFilterChain}
                    onCrossFilterState={onCrossFilterState}
                  />
                );
              })}
            </div>
          );
        })()
      ) : null}
    </>
  );

  if (chromeless) {
    return (
      <div
        className="mt-4 pt-3.5"
        style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
        aria-label="What changed"
      >
        {content}
      </div>
    );
  }

  return (
    <section
      className="spark-card p-5 sm:p-6 spark-print-keep"
      aria-label="What changed"
      data-testid="what-changed-card"
    >
      {content}
    </section>
  );
};

const WhatChangedPulseQuery: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onData: (value: WhatChangedValue) => void;
}> = ({ tenantId, startDate, endDate, onData }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantWhatChangedQueryType>(
    TenantWhatChangedQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const value = data.tenantWhatChanged;
  useEffect(() => {
    onData(value);
  }, [value, onData]);
  return null;
};

const WhatChangedOnlyCard: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  chromeless?: boolean;
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  chromeless = false,
  onCrossFilterChain,
  onCrossFilterState,
}) => {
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
      chromeless={chromeless}
      onCrossFilterChain={onCrossFilterChain}
      onCrossFilterState={onCrossFilterState}
    />
  );
};

/** One query per sibling so the four pulse reads start together. */
const ConversionPulseQuery: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onData: (value: ConvValue) => void;
}> = ({ tenantId, startDate, endDate, onData }) => {
  const data = useLazyLoadQuery<TenantConversionKpisQueryType>(
    TenantConversionKpisQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );
  const value = data.tenantConversionKpis;
  useEffect(() => {
    onData(value);
  }, [value, onData]);
  return null;
};

const CadencePulseQuery: React.FC<{
  tenantId: string;
  onData: (value: CadenceValue) => void;
}> = ({ tenantId, onData }) => {
  const data = useLazyLoadQuery<TenantFieldCadenceQueryType>(
    TenantFieldCadenceQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const value = data.tenantFieldCadence;
  useEffect(() => {
    onData(value);
  }, [value, onData]);
  return null;
};

const ComparePulseQuery: React.FC<{
  tenantId: string;
  period: "month" | "quarter" | "year";
  onData: (value: CompareValue) => void;
}> = ({ tenantId, period, onData }) => {
  const data = useLazyLoadQuery<TenantKpiComparisonQueryType>(
    TenantKpiComparisonQuery,
    { tenantId, period },
    { fetchPolicy: "store-or-network" },
  );
  const value = data.tenantKpiComparison;
  useEffect(() => {
    onData(value);
  }, [value, onData]);
  return null;
};

const MixPulseQuery: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onData: (value: MixValue) => void;
}> = ({ tenantId, startDate, endDate, onData }) => {
  const data = useLazyLoadQuery<TenantActivationBreakdownQueryType>(
    TenantActivationBreakdownQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );
  const value = data.tenantActivationBreakdown;
  useEffect(() => {
    onData(value);
  }, [value, onData]);
  return null;
};

const PulseCard: React.FC<{
  startDate: string;
  endDate: string;
  rangeLabel: string;
  comparisonPeriod: "month" | "quarter" | "year";
  chromeless?: boolean;
  detail?: boolean;
  conv: ConvValue;
  cadence: CadenceValue;
  compare: CompareValue;
  mixData: MixValue;
  channelCounts?: PulseChannelCounts | null;
  skuState: { topSkus: SkuRow[]; totalSamples: number };
  whatChanged?: WhatChangedValue;
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
}> = ({
  startDate,
  endDate,
  rangeLabel,
  comparisonPeriod,
  chromeless = false,
  detail = true,
  conv,
  cadence,
  compare,
  mixData,
  channelCounts,
  skuState,
  whatChanged,
  onCrossFilterChain,
  onCrossFilterState,
}) => {
  const { showAlert } = useAlertStore();
  const [copying, setCopying] = useState(false);
  const topSkus = skuState.topSkus;

  // Match Program performance's approved-recap scope/window when available so
  // Program pulse never reads 0 · 0 · 0 beneath non-zero approved recaps (e.g.
  // walk-ups or custom request statuses excluded from tenantActivationBreakdown).
  const mix = useMemo((): MixBucket[] => {
    if (channelCounts && channelCounts.totalRecaps > 0) {
      return [
        { key: "retail", label: ACTIVATION_BADGE_LABEL.retail, count: channelCounts.retailRecaps },
        { key: "onprem", label: ACTIVATION_BADGE_LABEL.onprem, count: channelCounts.onpremRecaps },
        { key: "event", label: ACTIVATION_BADGE_LABEL.event, count: channelCounts.fieldRecaps },
      ];
    }
    const buckets = mixData?.buckets ?? [];
    const base: MixBucket[] = (["retail", "onprem", "event"] as const).map((key) => {
      const row = buckets.find((b) => b.key === key);
      return {
        key,
        label: ACTIVATION_BADGE_LABEL[key] ?? key,
        count: row?.count ?? 0,
      };
    });
    const otherRow = buckets.find((b) => b.key === "other");
    if (otherRow && otherRow.count > 0) {
      base.push({
        key: "other",
        label: ACTIVATION_BADGE_LABEL.other,
        count: otherRow.count,
      });
    }
    return base;
  }, [channelCounts, mixData]);

  const convDelta = useMemo(
    () =>
      conv?.pct == null
        ? null
        : computeRateDelta(conv.pct, conv.previousPct, conv.sparseNote),
    [conv?.pct, conv?.previousPct, conv?.sparseNote],
  );

  const trial = useMemo(() => {
    if (!compare) return null;
    const audience = (
      side: typeof compare.current,
    ): { consumers: number; firstTime: number } =>
      side.program
        ? {
            // Only recaps whose template asked first-time.
            consumers: side.program.firstTimeBase,
            firstTime: side.program.firstTimeConsumers,
          }
        : {
            consumers:
              collapseSamplingKpis({
                consumersReached: side.consumersReached,
                samplesDistributed: side.samplesDistributed,
                totalEngagements: side.totalEngagements,
              })[0]?.value ?? 0,
            firstTime: side.firstTimeConsumers,
          };
    const cur = audience(compare.current);
    const prev = audience(compare.previous);
    if (cur.consumers <= 0 || cur.firstTime <= 0) return null;
    const pct = Math.round((cur.firstTime / cur.consumers) * 1000) / 10;
    const prevPct =
      prev.consumers > 0 && prev.firstTime > 0
        ? Math.round((prev.firstTime / prev.consumers) * 1000) / 10
        : null;
    const gap = audienceGapLabel(
      compare.current.program,
      compare.previous.program,
      compare.currentLabel,
      compare.previousLabel,
    );
    return {
      pct,
      prevPct,
      firstTime: cur.firstTime,
      consumers: cur.consumers,
      delta: computeRateDelta(
        pct,
        prevPct,
        compare.sparseNote ||
          (gap ? `${gap} recaps didn't all ask first-time — change hidden.` : null),
      ),
      label: compare.currentLabel,
      previousLabel: compare.previousLabel,
    };
  }, [compare]);

  const sold = conv?.sold ?? 0;
  const sampled = conv?.engagements ?? 0;
  const convPctValue =
    conv?.pct != null && sampled > 0 && sold > 0 ? conv.pct : null;
  const convPct = convPctValue != null ? `${Math.round(convPctValue)}%` : "—";
  const convAccent =
    convPctValue != null && convPctValue > 0 && convPctValue < 20
      ? ("orange" as const)
      : ("neutral" as const);

  const oneLiner = useMemo(
    () =>
      buildProgramPulseOneLiner({
        rangeLabel,
        convPct: convPctValue,
        sold,
        sampled,
        mix,
        topSkus,
        totalSamples: skuState.totalSamples,
      }),
    [
      rangeLabel,
      convPctValue,
      sold,
      sampled,
      mix,
      topSkus,
      skuState.totalSamples,
    ],
  );

  const onCopyPulse = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const text = buildProgramPulseCopy({
        rangeLabel,
        startDate,
        endDate,
        convPct: convPctValue,
        sold,
        sampled,
        mix,
        topSkus,
        totalSamples: skuState.totalSamples,
        oneLiner,
      });
      await navigator.clipboard.writeText(text);
      showAlert("Program pulse copied.", "success");
    } catch (err) {
      showAlert(
        `Couldn't copy: ${(err as Error).message || "clipboard blocked"}`,
        "error",
      );
    } finally {
      setCopying(false);
    }
  };

  return (
    <div
      className={chromeless ? undefined : "spark-card spark-data-card rounded-xl"}
    >
      <div className="flex items-end justify-between mb-4 flex-wrap gap-3">
        <div className="min-w-0">
          <p
            className="display text-[12px]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Executive · {rangeLabel}
          </p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <h2
              className="display text-lg font-bold"
              style={{ letterSpacing: "-0.02em" }}
            >
              Program pulse
            </h2>
            {mix.map((b) => {
              const active = b.count > 0;
              const color = active
                ? (ACTIVATION_BADGE_COLOR[b.key] ?? "var(--spark-text-secondary)")
                : "var(--spark-text-secondary)";
              return (
                <span
                  key={b.key}
                  className="display text-[11px] px-2 py-0.5 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  style={{
                    color,
                    background: "rgba(var(--spark-ink-rgb),0.04)",
                    border: `1px solid ${active ? `${color}55` : "var(--spark-border)"}`,
                    opacity: active ? 1 : 0.78,
                  }}
                  title={`${b.label} in ${rangeLabel}`}
                >
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full"
                    style={{ background: active ? color : "var(--spark-text-meta)" }}
                  />
                  {fmt(b.count)} {b.label}
                </span>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={onCopyPulse}
          disabled={copying}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold"
          style={{
            background: "transparent",
            color: "var(--spark-text-secondary)",
            border: "1px solid var(--spark-border)",
            opacity: copying ? 0.5 : 1,
          }}
          title="Copy a Slack-ready Program pulse summary"
        >
          {copying ? "Copying…" : "Copy pulse"}
        </button>
      </div>

      <p
        className="text-sm mb-4"
        style={{ color: "var(--spark-text-secondary)", lineHeight: 1.45 }}
      >
        {oneLiner}
      </p>

      {detail && (
      <div
        className={
          chromeless
            ? "grid grid-cols-1 sm:grid-cols-3 rounded-xl border border-spark-hairline overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-spark-hairline"
            : "grid grid-cols-1 sm:grid-cols-3 gap-3"
        }
      >
        <Tile
          banded={chromeless}
          eyebrow="Retail + on-prem"
          label="Conversion"
          value={convPct}
          hint={
            convPctValue != null
              ? `${fmt(sold)} sold ÷ ${fmt(sampled)} ${
                  conv.dryRecaps ? "sampled + engaged" : "sampled"
                }${
                  conv.previousLabel &&
                  !(
                    convDelta?.kind === "sparse" &&
                    convDelta.note.startsWith(conv.previousLabel)
                  )
                    ? ` · vs ${conv.previousLabel}${
                        convDelta?.kind === "pts"
                          ? ` (${conv.previousPct?.toFixed(1)}%)`
                          : ""
                      }`
                    : ""
                }${
                  convDelta?.kind === "sparse" ? ` · ${convDelta.note}` : ""
                }${conversionSplitNote(conv)}`.trim()
              : "No Retail / On-Prem sold ÷ sampled in this range"
          }
          chip={convDelta ? rateChip(convDelta) : null}
          accent={convAccent}
        />
        <Tile
          banded={chromeless}
          eyebrow={trial ? trial.label : comparisonPeriod}
          label="Trial quality"
          value={trial ? `${trial.pct}%` : "—"}
          hint={
            trial
              ? `${fmt(trial.firstTime)} first-time ÷ ${fmt(trial.consumers)} consumers${
                  trial.delta.kind === "pts"
                    ? ` · vs ${trial.previousLabel} (${trial.prevPct?.toFixed(1)}%)`
                    : trial.delta.kind === "sparse"
                      ? ` · ${trial.delta.note}`
                      : ""
                }`
              : "Hidden until first-time and consumers both exist"
          }
          chip={trial ? rateChip(trial.delta) : null}
          accent="neutral"
        />
        <Tile
          banded={chromeless}
          eyebrow="This week in field"
          label="Scheduled → approved"
          value={`${fmt(cadence?.scheduledNext7 ?? 0)} · ${fmt(cadence?.approvedRecapsLast7 ?? 0)}`}
          hint={`Next 7d scheduled · last 7d approved recaps`}
          accent="neutral"
        />
      </div>
      )}

      {detail && topSkus.length > 0 && (
        <div
          className="mt-4 pt-4"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <div className="flex items-baseline justify-between flex-wrap gap-2 mb-2">
            <p
              className="display text-[12px]"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Top SKUs sampled · approved · structured
            </p>
            {sold > 0 && (
              <p
                className="text-[11px]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Products purchased (Retail + On-Prem aggregate): {fmt(sold)}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            {topSkus.slice(0, 6).map((row) => {
              const max = topSkus[0]?.samples || 1;
              const pct = Math.min(100, Math.round((row.samples / max) * 100));
              return (
                <div key={row.product} className="flex items-center gap-3">
                  <p
                    className="text-sm truncate flex-1 min-w-0"
                    style={{ color: "var(--spark-text)" }}
                    title={row.product}
                  >
                    {row.product}
                  </p>
                  <div
                    className="hidden sm:block h-1.5 rounded-full overflow-hidden"
                    style={{
                      width: 96,
                      background: "rgba(var(--spark-ink-rgb),0.06)",
                    }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        background: "rgba(var(--spark-accent-rgb),0.55)",
                      }}
                    />
                  </div>
                  <p
                    className="tab-num mono text-sm font-semibold tabular-nums"
                    style={{
                      color: "var(--spark-text)",
                      minWidth: 48,
                      textAlign: "right",
                    }}
                  >
                    {fmt(row.samples)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <WhatChangedDriversCard
        whatChanged={whatChanged}
        chromeless
        hideText={chromeless}
        onCrossFilterChain={onCrossFilterChain}
        onCrossFilterState={onCrossFilterState}
      />
    </div>
  );
};

type PulseProps = {
  tenantId: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  comparisonPeriod: "month" | "quarter" | "year";
  /** Skip outer spark-card when nested in a connected bento. */
  chromeless?: boolean;
  /** False keeps just the one-liner; tiles and Top SKUs stay collapsed. */
  detail?: boolean;
  /** "what-changed" loads only TenantWhatChangedQuery (used on Reports Hub). */
  mode?: "full" | "what-changed";
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
};

function useReported<T>(onSame: (prev: T, next: T) => boolean) {
  const [slot, setSlot] = useState<{ seen: true; value: T } | { seen: false }>(
    { seen: false },
  );
  const onData = useCallback(
    (value: T) => {
      setSlot((prev) =>
        prev.seen && onSame(prev.value, value) ? prev : { seen: true, value },
      );
    },
    [onSame],
  );
  return { slot, onData };
}

const sameRef = <T,>(prev: T, next: T) => prev === next;

function PulseQueries(props: PulseProps) {
  const { tenantId, startDate, endDate, comparisonPeriod } = props;
  const conv = useReported<ConvValue>(sameRef);
  const cadence = useReported<CadenceValue>(sameRef);
  const compare = useReported<CompareValue>(sameRef);
  const mix = useReported<MixValue>(sameRef);
  const [channelCounts, setChannelCounts] = useState<PulseChannelCounts | null>(null);
  const [whatChanged, setWhatChanged] = useState<WhatChangedValue>(null);

  useEffect(() => {
    if (props.mode === "what-changed" || !tenantId) return;
    let cancelled = false;
    void executeAuthenticatedGraphQL<{
      tenantChannelSplit?: PulseChannelCounts | null;
    }>(
      CHANNEL_SPLIT_PULSE_QUERY,
      { tenantId, startDate, endDate },
      { operationName: "ProgramPulseChannelSplit" },
    )
      .then((res) => {
        if (cancelled) return;
        const split = res?.data?.tenantChannelSplit ?? null;
        if (split && typeof split.totalRecaps === "number") {
          setChannelCounts(split);
        }
      })
      .catch(() => {
        // Non-blocking fallback: keep tenantActivationBreakdown counts on error.
      });
    return () => {
      cancelled = true;
    };
  }, [props.mode, tenantId, startDate, endDate]);
  const onWhatChanged = useCallback((next: WhatChangedValue) => {
    setWhatChanged((prev) => (prev === next ? prev : next));
  }, []);
  const [skuState, setSkuState] = useState<{
    topSkus: SkuRow[];
    totalSamples: number;
  }>({ topSkus: [], totalSamples: 0 });
  const onSku = useCallback(
    (next: { topSkus: SkuRow[]; totalSamples: number }) => {
      setSkuState((prev) =>
        prev.totalSamples === next.totalSamples &&
        prev.topSkus.length === next.topSkus.length &&
        prev.topSkus.every(
          (row, i) =>
            row.product === next.topSkus[i]?.product &&
            row.samples === next.topSkus[i]?.samples,
        )
          ? prev
          : next,
      );
    },
    [],
  );

  if (props.mode === "what-changed") {
    return (
      <ErrorBoundary fallback={null}>
        <Suspense fallback={<ExecutiveInsightsSkeleton chromeless={props.chromeless} />}>
          <WhatChangedOnlyCard
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            chromeless={props.chromeless}
            onCrossFilterChain={props.onCrossFilterChain}
            onCrossFilterState={props.onCrossFilterState}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SkuPulseLoader
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onData={onSku}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <WhatChangedPulseQuery
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onData={onWhatChanged}
          />
        </Suspense>
      </ErrorBoundary>
      <Suspense fallback={<ExecutiveInsightsSkeleton chromeless={props.chromeless} />}>
        <ConversionPulseQuery
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          onData={conv.onData}
        />
        <CadencePulseQuery tenantId={tenantId} onData={cadence.onData} />
        <ComparePulseQuery
          tenantId={tenantId}
          period={comparisonPeriod}
          onData={compare.onData}
        />
        <MixPulseQuery
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          onData={mix.onData}
        />
        {conv.slot.seen &&
        cadence.slot.seen &&
        compare.slot.seen &&
        mix.slot.seen ? (
          <PulseCard
            startDate={startDate}
            endDate={endDate}
            rangeLabel={props.rangeLabel}
            comparisonPeriod={comparisonPeriod}
            chromeless={props.chromeless}
            detail={props.detail}
            conv={conv.slot.value}
            cadence={cadence.slot.value}
            compare={compare.slot.value}
            mixData={mix.slot.value}
            channelCounts={channelCounts}
            skuState={skuState}
            whatChanged={whatChanged}
            onCrossFilterChain={props.onCrossFilterChain}
            onCrossFilterState={props.onCrossFilterState}
          />
        ) : (
          <ExecutiveInsightsSkeleton chromeless={props.chromeless} />
        )}
      </Suspense>
    </>
  );
}

export default function ExecutiveInsightsStrip(props: PulseProps) {
  return (
    <PulseQueries
      key={`${props.tenantId}|${props.startDate}|${props.endDate}|${props.comparisonPeriod}`}
      {...props}
    />
  );
}
