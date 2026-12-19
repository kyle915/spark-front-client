import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useSearchParams } from "react-router";
import {
  ArrowDownUp,
  Award,
  Bookmark,
  Check,
  Copy,
  Download,
  MessageSquare,
  MessageSquareQuote,
  Palette,
  Presentation,
  Search,
  Store,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkThumb from "@/shared/SparkThumb";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { CountReel } from "@/motion/CountReel";
import { KpiDeltaBadge, StudioKpiSkeleton } from "@/motion/StudioKpiCard";
import { SavedViewsDigestBar } from "@/pilot/SavedViewsDigestBar";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import type { TenantSkuScorecardQuery as TenantSkuScorecardQueryType } from "@api/queries/__generated__/TenantSkuScorecardQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { togglePinnedProofInsight } from "./pinnedProofInsights";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import {
  normalizeSharedPeriod,
  periodToScorecardRangeKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { directThumbUrl } from "@/utils/thumb";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { useAppearance } from "@/theme/appearance";
import {
  buildScorecardRange,
  buildSkuScorecardCsv,
  computeDeckWinners,
  filterSkuScorecardItems,
  formatSkuLineReviewBrief,
  pickDefaultComparisonIds,
  sortSkuScorecardItems,
  toggleComparisonSku,
  type DeckWinners,
  type SkuScorecardItemLike,
  type SkuScorecardRangeKey,
  type SkuSortDir,
  type SkuSortKey,
} from "./skuScorecardHelpers";
import {
  computeMicroBarPct,
  computeNumericRange,
  computeRateTintAlpha,
  computeSkuTableFooter,
  rateCellTintStyle,
} from "./tableMagnitudeMath";
import { LeafTabs } from "@/motion/LeafTabs";
import { TableHairlineMeter } from "./TableHairlineMeter";

export type SkuScorecardItemWithBases = SkuScorecardItemLike & {
  readonly conversionSampledBase?: number | null | undefined;
  readonly firstTimeBase?: number | null | undefined;
};

// eslint-disable-next-line react-refresh/only-export-components
export function isLowSampleDemoCount(demosCount: number): boolean {
  return demosCount > 0 && demosCount < 3;
}

const RANGE_OPTIONS: ReadonlyArray<{
  key: SkuScorecardRangeKey;
  label: string;
}> = [
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "180", label: "6 months" },
  { key: "ytd", label: "Year to date" },
  { key: "custom", label: "Custom" },
];

function sentimentChipClass(sentiment: string): string {
  const s = sentiment.trim().toLowerCase();
  if (s === "positive") return "chip chip-sm chip-lime";
  if (s === "mixed") return "chip chip-sm chip-gold";
  if (s === "negative") return "chip chip-sm chip-orange";
  return "chip chip-sm chip-muted";
}

function downloadCsvFile(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ScorecardSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Loading SKU Scorecard" className="space-y-6">
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <StudioKpiSkeleton />
      <StudioKpiSkeleton />
      <StudioKpiSkeleton />
      <StudioKpiSkeleton />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="spark-card p-6 h-72 skeleton-block" />
      <div className="spark-card p-6 h-72 skeleton-block" />
      <div className="spark-card p-6 h-72 skeleton-block" />
    </div>
  </div>
);

const LeaderPill: React.FC = () => (
  <span
    className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] sm:text-xs font-semibold shrink-0"
    style={{
      background: "var(--spark-ok-bg)",
      color: "var(--spark-ok-ink)",
      border: "1px solid var(--spark-ok-border)",
    }}
  >
    <Award size={11} strokeWidth={2.2} aria-hidden="true" />
    <span>Leader</span>
  </span>
);

const SkuWeeklyTrendSvg: React.FC<{
  points?: readonly { readonly weekStart: string; readonly unitsSold: number }[] | null;
  width?: number;
  height?: number;
}> = ({ points, width = 76, height = 22 }) => {
  if (!points || points.length < 2) return null;
  const vals = points.map((p) => p.unitsSold);
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const span = Math.max(max - min, 1);
  const stepX = (width - 4) / (vals.length - 1);
  const coords = vals.map((v, idx) => {
    const x = 2 + idx * stepX;
    const y = height - 3 - ((v - min) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const trendUp = vals[vals.length - 1] >= vals[0];
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block shrink-0"
      aria-label={`Weekly units trend: ${vals.join(", ")}`}
    >
      <polyline
        fill="none"
        stroke={trendUp ? "var(--spark-ok-ink)" : "var(--spark-text-meta)"}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(" ")}
      />
    </svg>
  );
};

/**
 * Shared-row SKU comparison matrix: aligns Units / Demo, Conversion %,
 * First-Time Buyer %, Units Sold, Samples, Top Retailers, and Shopper Feedback
 * across horizontal rows instead of nesting each stat inside separate boxes.
 */
export const SkuComparisonMatrix: React.FC<{
  items: readonly SkuScorecardItemWithBases[];
  winners: DeckWinners;
  showRateColors?: boolean;
}> = ({ items, winners, showRateColors = true }) => {
  const convRange = useMemo(
    () => computeNumericRange(items.map((i) => i.conversionPct)),
    [items],
  );
  const firstTimeRange = useMemo(
    () => computeNumericRange(items.map((i) => i.firstTimePct)),
    [items],
  );
  const maxSold = useMemo(
    () => items.reduce((m, i) => Math.max(m, i.unitsSold), 0),
    [items],
  );
  const maxSamples = useMemo(
    () => items.reduce((m, i) => Math.max(m, i.samplesCount), 0),
    [items],
  );

  if (items.length === 0) return null;

  return (
    <div
      data-sku-comparison-matrix="true"
      className="spark-card overflow-x-auto"
    >
      <table className="w-full text-sm border-collapse min-w-[540px]">
        <thead>
          <tr
            style={{
              borderBottom: "1px solid var(--spark-border)",
              background: "var(--spark-surface-2)",
            }}
          >
            <th
              scope="col"
              className="text-left text-xs font-semibold px-4 py-3.5 w-40 align-bottom whitespace-nowrap sticky left-0 z-[2]"
              style={{
                color: "var(--spark-text-meta)",
                background: "var(--spark-surface-2)",
              }}
            >
              Metric
            </th>
            {items.map((sku) => {
              const initials = sku.productName
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w.charAt(0).toUpperCase())
                .join("");
              return (
                <th
                  key={sku.productId}
                  scope="col"
                  className="text-left px-4 py-3.5 align-top min-w-[180px]"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      {sku.imageUrl ? (
                        <SparkThumb
                          sources={[
                            directThumbUrl(sku.imageUrl, 400),
                            sku.imageUrl,
                          ]}
                          alt={sku.productName}
                          unavailableLabel={initials || "SKU"}
                        />
                      ) : (
                        <span>{initials || "SKU"}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                        title={sku.productName}
                      >
                        {sku.productName}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {sku.category ? (
                          <span className="chip chip-sm chip-muted">
                            {sku.category}
                          </span>
                        ) : null}
                        <span
                          className="text-xs font-normal tab-num"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {sku.demosCount} demos
                        </span>
                      </div>
                    </div>
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {/* Row 1: Units / Demo */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              Units / Demo
            </th>
            {items.map((sku) => {
              const isLeader = winners.unitsPerDemoMaxId === sku.productId;
              return (
                <td
                  key={sku.productId}
                  className="px-4 py-3 tab-num"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                    ...(isLeader ? { background: "var(--spark-ok-bg)" } : {}),
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-base font-bold"
                      style={{
                        color: isLeader
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                      }}
                    >
                      {sku.unitsPerDemo != null ? (
                        <CountReel value={Number(sku.unitsPerDemo.toFixed(1))} />
                      ) : (
                        "—"
                      )}
                    </span>
                    {isLeader ? <LeaderPill /> : null}
                  </div>
                </td>
              );
            })}
          </tr>

          {/* Row 2: Conversion % */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              Conversion %
            </th>
            {items.map((sku) => {
              const isLeader = winners.conversionMaxId === sku.productId;
              const lowSample = isLowSampleDemoCount(sku.demosCount);
              const tint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(sku.conversionPct, convRange),
                    showRateColors,
                  );
              const sampledBase = sku.conversionSampledBase ?? 0;
              return (
                <td
                  key={sku.productId}
                  className="px-4 py-3 tab-num"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`text-base font-bold ${tint ? "inline-flex items-center px-1.5 py-0.5 rounded-md" : ""}`.trim()}
                      style={{
                        color: isLeader
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                        ...(tint ?? {}),
                      }}
                    >
                      {sku.conversionPct != null
                        ? `${sku.conversionPct.toFixed(1)}%`
                        : "—"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {sku.conversionDeltaPp != null ? (
                        <KpiDeltaBadge
                          direction={
                            sku.conversionDeltaPp > 0.2
                              ? "up"
                              : sku.conversionDeltaPp < -0.2
                                ? "down"
                                : "flat"
                          }
                          label={`${sku.conversionDeltaPp > 0 ? "+" : ""}${sku.conversionDeltaPp.toFixed(1)}pp`}
                        />
                      ) : null}
                      {isLeader ? <LeaderPill /> : null}
                    </div>
                  </div>
                  {sku.conversionPct != null ? (
                    <TableHairlineMeter
                      pct={sku.conversionPct}
                      name="conversion"
                      tone={showRateColors && !lowSample ? "ok" : "default"}
                      align="left"
                      className="mt-1.5"
                    />
                  ) : null}
                  {sampledBase > 0 ? (
                    <div
                      className="text-xs font-normal mt-0.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      of {sampledBase.toLocaleString("en-US")} sampled
                    </div>
                  ) : null}
                  {lowSample ? (
                    <div className="mt-1">
                      <span
                        data-testid="sku-low-sample-badge"
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        }}
                        title="Low sample (fewer than 3 demos)"
                      >
                        Low sample · n={sku.demosCount}
                      </span>
                    </div>
                  ) : null}
                </td>
              );
            })}
          </tr>

          {/* Row 3: First-Time Buyer % */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              First-Time Buyer %
            </th>
            {items.map((sku) => {
              const isLeader = winners.firstTimeMaxId === sku.productId;
              const lowSample = isLowSampleDemoCount(sku.demosCount);
              const tint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(sku.firstTimePct, firstTimeRange),
                    showRateColors,
                  );
              const firstTimeBase = sku.firstTimeBase ?? 0;
              return (
                <td
                  key={sku.productId}
                  className="px-4 py-3 tab-num"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-base font-bold ${tint ? "inline-flex items-center px-1.5 py-0.5 rounded-md" : ""}`.trim()}
                      style={{
                        color: isLeader
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                        ...(tint ?? {}),
                      }}
                    >
                      {sku.firstTimePct != null
                        ? `${sku.firstTimePct.toFixed(1)}%`
                        : "—"}
                    </span>
                    {isLeader ? <LeaderPill /> : null}
                  </div>
                  {sku.firstTimePct != null ? (
                    <TableHairlineMeter
                      pct={sku.firstTimePct}
                      name="first-time"
                      tone={showRateColors && !lowSample ? "ok" : "default"}
                      align="left"
                      className="mt-1.5"
                    />
                  ) : null}
                  {firstTimeBase > 0 ? (
                    <div
                      className="text-xs font-normal mt-0.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      n={firstTimeBase.toLocaleString("en-US")}
                    </div>
                  ) : null}
                  {lowSample ? (
                    <div className="mt-1">
                      <span
                        data-testid="sku-low-sample-badge"
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        }}
                        title="Low sample (fewer than 3 demos)"
                      >
                        Low sample · n={sku.demosCount}
                      </span>
                    </div>
                  ) : null}
                </td>
              );
            })}
          </tr>

          {/* Row 4: Units Sold */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              Units Sold
            </th>
            {items.map((sku) => {
              const isLeader = winners.unitsSoldMaxId === sku.productId;
              const pct = computeMicroBarPct(sku.unitsSold, maxSold);
              return (
                <td
                  key={sku.productId}
                  className="px-4 py-3 tab-num"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className="text-base font-bold"
                      style={{
                        color: isLeader
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                      }}
                    >
                      <CountReel value={sku.unitsSold} />
                    </span>
                    <div className="flex items-center gap-1.5">
                      {sku.unitsDeltaPct != null ? (
                        <KpiDeltaBadge
                          direction={
                            sku.unitsDeltaPct > 0.5
                              ? "up"
                              : sku.unitsDeltaPct < -0.5
                                ? "down"
                                : "flat"
                          }
                          label={`${sku.unitsDeltaPct > 0 ? "+" : ""}${sku.unitsDeltaPct.toFixed(1)}%`}
                        />
                      ) : null}
                      {isLeader ? <LeaderPill /> : null}
                    </div>
                  </div>
                  {sku.weeklyTrend && sku.weeklyTrend.length >= 2 ? (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                        Weekly units ({sku.weeklyTrend.length}w)
                      </span>
                      <SkuWeeklyTrendSvg points={sku.weeklyTrend} width={72} height={18} />
                    </div>
                  ) : null}
                  <TableHairlineMeter
                    pct={pct}
                    name="units-sold"
                    tone={isLeader ? "ok" : "default"}
                    align="left"
                    className="mt-1.5"
                  />
                </td>
              );
            })}
          </tr>

          {/* Row 5: Samples Handed Out */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              Samples
            </th>
            {items.map((sku) => {
              const pct = computeMicroBarPct(sku.samplesCount, maxSamples);
              return (
                <td
                  key={sku.productId}
                  className="px-4 py-3 tab-num"
                  style={{
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <span
                    className="text-sm font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {sku.samplesCount.toLocaleString("en-US")}
                  </span>
                  <TableHairlineMeter
                    pct={pct}
                    name="samples"
                    align="left"
                    className="mt-1.5"
                  />
                </td>
              );
            })}
          </tr>

          {/* Row 6: Top Retailers */}
          <tr style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 align-top whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Store size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>Top Retailers</span>
              </span>
            </th>
            {items.map((sku) => (
              <td
                key={sku.productId}
                className="px-4 py-3 align-top"
                style={{
                  borderLeft:
                    "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                {sku.topRetailers.length === 0 ? (
                  <span
                    className="text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No retailer breakdown yet.
                  </span>
                ) : (
                  <ul className="space-y-1.5 list-none p-0 m-0 text-xs">
                    {sku.topRetailers.slice(0, 5).map((r) => (
                      <li
                        key={r.retailerName}
                        className="flex items-center justify-between gap-2"
                      >
                        <span
                          className="truncate font-medium"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {r.retailerName}
                        </span>
                        <span
                          className="tab-num shrink-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.unitsSold}u ·{" "}
                          {r.unitsPerDemo != null
                            ? `${r.unitsPerDemo.toFixed(1)}/d`
                            : `${r.demosCount}d`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </td>
            ))}
          </tr>

          {/* Row 7: Shopper Taste & Price Feedback */}
          <tr>
            <th
              scope="row"
              className="text-left text-xs font-medium px-4 py-3 align-top whitespace-nowrap sticky left-0 z-[1]"
              style={{
                color: "var(--spark-text-secondary)",
                background: "var(--spark-surface)",
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <MessageSquareQuote
                  size={13}
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>Shopper Feedback</span>
              </span>
            </th>
            {items.map((sku) => (
              <td
                key={sku.productId}
                className="px-4 py-3 align-top"
                style={{
                  borderLeft:
                    "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                {sku.feedbackThemes.length === 0 &&
                sku.sampleQuotes.length === 0 ? (
                  <span
                    className="text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No shopper quotes captured yet.
                  </span>
                ) : (
                  <div className="space-y-2">
                    {sku.feedbackThemes.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {sku.feedbackThemes.slice(0, 4).map((t) => (
                          <span
                            key={`${t.category}-${t.label}`}
                            className={sentimentChipClass(t.sentiment)}
                          >
                            {t.label} ({t.mentionCount})
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {sku.sampleQuotes.slice(0, 2).map((q, idx) => (
                      <blockquote
                        key={idx}
                        className="text-xs rounded-lg p-2.5 m-0 space-y-1"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <p
                          className="m-0 leading-relaxed"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          “{q.text}”
                        </p>
                        {q.retailerName || q.state || q.eventDate ? (
                          <footer
                            className="text-xs"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {[q.retailerName, q.state, q.eventDate]
                              .filter(Boolean)
                              .join(" · ")}
                          </footer>
                        ) : null}
                      </blockquote>
                    ))}
                  </div>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
};

/**
 * Pure presentation component for the All SKUs sortable table with single-hue
 * rate cell tints (`Values & colors` toggle), inline volume micro-bars under
 * Samples & Sold, and a sticky `Total / Avg` footer row.
 */
export const SkuScorecardTable: React.FC<{
  items: readonly SkuScorecardItemWithBases[];
  totalCount: number;
  activeComparisonIds: readonly string[];
  winners?: DeckWinners;
  sortKey: SkuSortKey;
  sortDir: SkuSortDir;
  skuSearch: string;
  showRateColors: boolean;
  onSkuSearchChange: (q: string) => void;
  onToggleRateColors: () => void;
  onSort: (key: SkuSortKey) => void;
  onToggleSku: (productId: string) => void;
}> = ({
  items,
  totalCount,
  activeComparisonIds,
  winners,
  sortKey,
  sortDir,
  skuSearch,
  showRateColors,
  onSkuSearchChange,
  onToggleRateColors,
  onSort,
  onToggleSku,
}) => {
  const effectiveWinners = useMemo(
    () => winners ?? computeDeckWinners(items),
    [winners, items],
  );
  const maxSamples = useMemo(
    () => items.reduce((m, i) => Math.max(m, i.samplesCount), 0),
    [items],
  );
  const maxSold = useMemo(
    () => items.reduce((m, i) => Math.max(m, i.unitsSold), 0),
    [items],
  );
  const convRange = useMemo(
    () => computeNumericRange(items.map((i) => i.conversionPct)),
    [items],
  );
  const firstTimeRange = useMemo(
    () => computeNumericRange(items.map((i) => i.firstTimePct)),
    [items],
  );
  const footer = useMemo(() => computeSkuTableFooter(items), [items]);

  const keyTakeaways = useMemo(() => {
    if (items.length === 0) return null;

    const withConv = items.filter(
      (i) => typeof i.conversionPct === "number" && Number.isFinite(i.conversionPct),
    );
    const qualifiedConv = withConv.filter((i) => i.demosCount >= 3);
    const convPool = qualifiedConv.length > 0 ? qualifiedConv : withConv;
    const topConverter =
      [...convPool].sort(
        (a, b) =>
          (b.conversionPct ?? -1) - (a.conversionPct ?? -1) ||
          b.unitsSold - a.unitsSold,
      )[0] ?? null;

    const topVolume =
      [...items].sort(
        (a, b) => b.unitsSold - a.unitsSold || b.samplesCount - a.samplesCount,
      )[0] ?? null;
    const volumeSharePct =
      topVolume && footer.totalUnitsSold > 0
        ? Math.round((topVolume.unitsSold / footer.totalUnitsSold) * 1000) / 10
        : null;

    const withUnitsDelta = items.filter(
      (i) => typeof i.unitsDeltaPct === "number" && Number.isFinite(i.unitsDeltaPct),
    );
    const withConvDelta = items.filter(
      (i) =>
        typeof i.conversionDeltaPp === "number" &&
        Number.isFinite(i.conversionDeltaPp),
    );

    let moverHeadline = "—";
    let moverDetail = "Prior-window comparison unlocks as demos accumulate";
    if (withUnitsDelta.length > 0) {
      const positive = withUnitsDelta.filter((i) => (i.unitsDeltaPct ?? 0) > 0);
      const pool = positive.length > 0 ? positive : withUnitsDelta;
      const best = [...pool].sort(
        (a, b) =>
          Math.abs(b.unitsDeltaPct ?? 0) - Math.abs(a.unitsDeltaPct ?? 0),
      )[0];
      const delta = best.unitsDeltaPct ?? 0;
      moverHeadline = `${best.productName} (${delta > 0 ? "+" : ""}${delta.toFixed(0)}% units)`;
      moverDetail =
        best.priorUnitsSold != null
          ? `${best.unitsSold.toLocaleString("en-US")} vs ${best.priorUnitsSold.toLocaleString("en-US")} prior window`
          : "Largest unit movement vs prior window";
    } else if (withConvDelta.length > 0) {
      const positive = withConvDelta.filter((i) => (i.conversionDeltaPp ?? 0) > 0);
      const pool = positive.length > 0 ? positive : withConvDelta;
      const best = [...pool].sort(
        (a, b) =>
          Math.abs(b.conversionDeltaPp ?? 0) - Math.abs(a.conversionDeltaPp ?? 0),
      )[0];
      const delta = best.conversionDeltaPp ?? 0;
      moverHeadline = `${best.productName} (${delta > 0 ? "+" : ""}${delta.toFixed(1)}pp conv)`;
      moverDetail = "Largest conversion shift vs prior window";
    } else {
      const topFirstTime = items
        .filter(
          (i) =>
            typeof i.firstTimePct === "number" && Number.isFinite(i.firstTimePct),
        )
        .sort((a, b) => (b.firstTimePct ?? -1) - (a.firstTimePct ?? -1))[0];
      if (topFirstTime) {
        moverHeadline = `${topFirstTime.productName} (${topFirstTime.firstTimePct!.toFixed(1)}% NTB)`;
        moverDetail = "Top first-time buyer recruiter in window";
      }
    }

    return {
      topConverter,
      topVolume,
      volumeSharePct,
      moverHeadline,
      moverDetail,
    };
  }, [items, footer.totalUnitsSold]);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold m-0">
            {skuSearch.trim()
              ? `All SKUs (${items.length} of ${totalCount})`
              : `All SKUs (${totalCount})`}
          </h2>
          <div className="relative flex items-center">
            <Search
              size={13}
              strokeWidth={1.85}
              className="pointer-events-none absolute left-2.5"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              value={skuSearch}
              onChange={(e) => onSkuSearchChange(e.target.value)}
              placeholder="Filter SKUs, pack size, retailer…"
              aria-label="Filter SKUs"
              className="spark-input rounded-lg pl-8 pr-7 py-1.5 text-xs w-56 sm:w-64 outline-none"
            />
            {skuSearch ? (
              <button
                type="button"
                onClick={() => onSkuSearchChange("")}
                aria-label="Clear SKU filter"
                className="absolute right-2 inline-flex items-center justify-center cursor-pointer bg-transparent border-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={13} strokeWidth={2} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={showRateColors}
            onClick={onToggleRateColors}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer transition"
            style={
              showRateColors
                ? {
                    background: "var(--spark-ok-bg)",
                    color: "var(--spark-ok-ink)",
                    border: "1px solid var(--spark-ok-border)",
                  }
                : {
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }
            }
            title="Toggle single-hue magnitude tinting on rate columns"
          >
            <Palette size={12.5} strokeWidth={1.9} aria-hidden="true" />
            <span>{showRateColors ? "Values & colors" : "Values only"}</span>
          </button>
          <span
            className="text-xs"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Click any row to toggle it in the comparison matrix above.
          </span>
        </div>
      </div>

      {keyTakeaways ? (
        <div
          data-testid="sku-scorecard-key-takeaways"
          className="rounded-xl p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs tab-num"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="min-w-0">
            <p
              className="text-xs font-semibold uppercase tracking-wider m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Top-Converting SKU
            </p>
            <p
              className="text-xs font-bold m-0 mt-1 truncate"
              style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              title={keyTakeaways.topConverter?.productName}
            >
              {keyTakeaways.topConverter
                ? `${keyTakeaways.topConverter.productName} · ${keyTakeaways.topConverter.conversionPct!.toFixed(1)}%`
                : "—"}
            </p>
            <p
              className="text-xs m-0 mt-0.5 truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {keyTakeaways.topConverter
                ? `${keyTakeaways.topConverter.demosCount} demos · ${keyTakeaways.topConverter.unitsSold.toLocaleString("en-US")} sold`
                : "Needs retail/on-premise conversion counts"}
            </p>
          </div>

          <div className="min-w-0">
            <p
              className="text-xs font-semibold uppercase tracking-wider m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Top Volume Driver
            </p>
            <p
              className="text-xs font-bold m-0 mt-1 truncate"
              style={{ color: "var(--spark-text)" }}
              title={keyTakeaways.topVolume?.productName}
            >
              {keyTakeaways.topVolume
                ? `${keyTakeaways.topVolume.productName} · ${keyTakeaways.topVolume.unitsSold.toLocaleString("en-US")} sold`
                : "—"}
            </p>
            <p
              className="text-xs m-0 mt-0.5 truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {keyTakeaways.volumeSharePct != null
                ? `${keyTakeaways.volumeSharePct.toFixed(1)}% of SKU-attributed units sold`
                : `${keyTakeaways.topVolume?.samplesCount.toLocaleString("en-US") ?? 0} samples handed out`}
            </p>
          </div>

          <div className="min-w-0">
            <p
              className="text-xs font-semibold uppercase tracking-wider m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Biggest Period Mover
            </p>
            <p
              className="text-xs font-bold m-0 mt-1 truncate"
              style={{ color: "var(--spark-text)" }}
              title={keyTakeaways.moverHeadline}
            >
              {keyTakeaways.moverHeadline}
            </p>
            <p
              className="text-xs m-0 mt-0.5 truncate"
              style={{ color: "var(--spark-text-meta)" }}
              title={keyTakeaways.moverDetail}
            >
              {keyTakeaways.moverDetail}
            </p>
          </div>
        </div>
      ) : null}

      <div className="spark-card overflow-hidden">
        {/* Mobile stacked SKU cards */}
        <div
          data-testid="sku-scorecard-mobile-cards"
          className="md:hidden divide-y"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          {items.length === 0 ? (
            <div
              className="px-4 py-8 text-center text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No SKUs match “{skuSearch.trim()}”.{" "}
              <button
                type="button"
                onClick={() => onSkuSearchChange("")}
                className="underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                style={{ color: "var(--spark-text)" }}
              >
                Clear filter
              </button>
            </div>
          ) : (
            items.map((item) => {
              const inDeck = activeComparisonIds.includes(item.productId);
              const topRetailer = item.topRetailers[0];
              const topTheme = item.feedbackThemes[0];
              const lowSample = isLowSampleDemoCount(item.demosCount);
              const isLeader =
                effectiveWinners.unitsPerDemoMaxId === item.productId ||
                effectiveWinners.conversionMaxId === item.productId ||
                effectiveWinners.unitsSoldMaxId === item.productId;
              const convTint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(item.conversionPct, convRange),
                    showRateColors,
                  );
              const firstTimeTint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(item.firstTimePct, firstTimeRange),
                    showRateColors,
                  );
              const initials = item.productName
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w.charAt(0).toUpperCase())
                .join("");

              return (
                <article
                  key={item.productId}
                  className="p-3.5 space-y-3"
                  style={{
                    borderColor: "var(--spark-hairline, var(--spark-border))",
                    background: inDeck
                      ? "var(--spark-surface-2)"
                      : "var(--spark-surface)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        {item.imageUrl ? (
                          <SparkThumb
                            sources={[
                              directThumbUrl(item.imageUrl, 400),
                              item.imageUrl,
                            ]}
                            alt={item.productName}
                            unavailableLabel={initials || "SKU"}
                          />
                        ) : (
                          <span>{initials || "SKU"}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold truncate m-0"
                          style={{ color: "var(--spark-text)" }}
                          title={item.productName}
                        >
                          {item.productName}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          {item.category ? (
                            <span className="chip chip-sm chip-muted">
                              {item.category}
                            </span>
                          ) : null}
                          {isLeader ? <LeaderPill /> : null}
                          {lowSample ? (
                            <span
                              data-testid="sku-low-sample-badge"
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium"
                              style={{
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-meta)",
                                border: "1px solid var(--spark-border)",
                              }}
                              title="Low sample (fewer than 3 demos)"
                            >
                              Low sample · n={item.demosCount}
                            </span>
                          ) : (
                            <span
                              className="text-xs tab-num"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {item.demosCount.toLocaleString("en-US")} demos
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-pressed={inDeck}
                      onClick={() => onToggleSku(item.productId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition"
                      style={
                        inDeck
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                              border: "1px solid var(--spark-lime)",
                            }
                          : {
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      {inDeck ? (
                        <Check
                          size={12}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span>{inDeck ? "Comparing" : "Compare"}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 tab-num text-xs">
                    <div
                      className="rounded-lg px-2.5 py-2"
                      style={{
                        background: "var(--spark-surface-2)",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <p
                        className="text-[11px] m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Units / Demo
                      </p>
                      <p
                        className="text-sm font-bold m-0 mt-0.5"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {item.unitsPerDemo != null
                          ? item.unitsPerDemo.toFixed(1)
                          : "—"}
                      </p>
                    </div>

                    <div
                      className="rounded-lg px-2.5 py-2"
                      style={{
                        background: "var(--spark-surface-2)",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <p
                        className="text-[11px] m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Conversion %
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span
                          className={`text-sm font-bold ${convTint ? "inline-flex items-center px-1.5 py-0.5 rounded-md" : ""}`.trim()}
                          style={{
                            color: "var(--spark-text)",
                            ...(convTint ?? {}),
                          }}
                        >
                          {item.conversionPct != null
                            ? `${item.conversionPct.toFixed(1)}%`
                            : "—"}
                        </span>
                        {item.conversionDeltaPp != null ? (
                          <span
                            className="text-[11px] font-medium"
                            style={{
                              color:
                                item.conversionDeltaPp > 0.2
                                  ? "var(--spark-ok-ink)"
                                  : item.conversionDeltaPp < -0.2
                                    ? "var(--spark-orange)"
                                    : "var(--spark-text-meta)",
                            }}
                          >
                            {item.conversionDeltaPp > 0 ? "+" : ""}
                            {item.conversionDeltaPp.toFixed(1)}pp
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className="rounded-lg px-2.5 py-2"
                      style={{
                        background: "var(--spark-surface-2)",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <p
                        className="text-[11px] m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Units Sold
                      </p>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span
                          className="text-sm font-bold"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {item.unitsSold.toLocaleString("en-US")}
                        </span>
                        {item.unitsDeltaPct != null ? (
                          <span
                            className="text-[11px] font-medium"
                            style={{
                              color:
                                item.unitsDeltaPct > 0.5
                                  ? "var(--spark-ok-ink)"
                                  : item.unitsDeltaPct < -0.5
                                    ? "var(--spark-orange)"
                                    : "var(--spark-text-meta)",
                            }}
                          >
                            {item.unitsDeltaPct > 0 ? "+" : ""}
                            {item.unitsDeltaPct.toFixed(0)}%
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className="rounded-lg px-2.5 py-2"
                      style={{
                        background: "var(--spark-surface-2)",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <p
                        className="text-[11px] m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Samples
                      </p>
                      <p
                        className="text-sm font-bold m-0 mt-0.5"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {item.samplesCount.toLocaleString("en-US")}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className="inline-flex items-center gap-1 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <span>First-Time %</span>
                      <span
                        className={`font-semibold ${firstTimeTint ? "inline-flex items-center px-1.5 py-0.5 rounded-md" : ""}`.trim()}
                        style={{
                          color: "var(--spark-text)",
                          ...(firstTimeTint ?? {}),
                        }}
                      >
                        {item.firstTimePct != null
                          ? `${item.firstTimePct.toFixed(1)}%`
                          : "—"}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {topRetailer ? (
                        <span
                          className="chip chip-sm chip-muted inline-flex items-center gap-1 max-w-[11rem]"
                          title={topRetailer.retailerName}
                        >
                          <Store
                            size={11}
                            strokeWidth={1.75}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {topRetailer.retailerName}
                          </span>
                        </span>
                      ) : null}
                      {topTheme ? (
                        <span
                          className={`${sentimentChipClass(topTheme.sentiment)} max-w-[12rem]`}
                          title={topTheme.label}
                        >
                          <span className="truncate">{topTheme.label}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Desktop full SKU table */}
        <div className="hidden md:block overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="sticky top-0 z-[2] text-left text-xs"
              style={{
                background: "var(--spark-surface-2)",
                borderBottom: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              {(
                [
                  { key: "productName", label: "SKU", align: "left" },
                  { key: "demosCount", label: "Demos", align: "right" },
                  {
                    key: "samplesCount",
                    label: "Samples",
                    align: "right",
                  },
                  {
                    key: "unitsSold",
                    label: "Sold",
                    align: "right",
                  },
                  {
                    key: "unitsPerDemo",
                    label: "Units/Demo",
                    align: "right",
                  },
                  {
                    key: "conversionPct",
                    label: "Conv %",
                    align: "right",
                  },
                  {
                    key: "firstTimePct",
                    label: "First-Time",
                    align: "right",
                  },
                ] as const
              ).map((col, idx) => {
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    aria-sort={
                      active
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                    className={`${
                      idx === 0
                        ? "pl-4 pr-3 sticky left-0 z-[3]"
                        : "px-2.5 lg:px-3"
                    } py-2.5 font-semibold whitespace-nowrap ${
                      col.align === "right" ? "text-right" : "text-left"
                    }`}
                    style={
                      idx === 0
                        ? { background: "var(--spark-surface-2)" }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => onSort(col.key)}
                      className={`inline-flex items-center gap-1 cursor-pointer hover:underline bg-transparent border-0 p-0 ${
                        col.align === "right" ? "flex-row-reverse" : ""
                      }`}
                      style={{
                        color: active
                          ? "var(--spark-text)"
                          : "var(--spark-text-secondary)",
                      }}
                    >
                      <span>{col.label}</span>
                      <ArrowDownUp size={11} strokeWidth={1.85} />
                    </button>
                  </th>
                );
              })}
              <th className="px-2.5 lg:px-3 py-2.5 font-semibold whitespace-nowrap">
                Top Retailer
              </th>
              <th className="pl-2.5 lg:pl-3 pr-4 py-2.5 font-semibold whitespace-nowrap">
                Top Theme
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-8 text-center text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No SKUs match “{skuSearch.trim()}”.{" "}
                  <button
                    type="button"
                    onClick={() => onSkuSearchChange("")}
                    className="underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : null}
            {items.map((item) => {
              const inDeck = activeComparisonIds.includes(item.productId);
              const topRetailer = item.topRetailers[0];
              const topTheme = item.feedbackThemes[0];
              const samplesBarPct = computeMicroBarPct(
                item.samplesCount,
                maxSamples,
              );
              const soldBarPct = computeMicroBarPct(item.unitsSold, maxSold);
              const lowSample = isLowSampleDemoCount(item.demosCount);
              const convTint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(item.conversionPct, convRange),
                    showRateColors,
                  );
              const firstTimeTint = lowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(item.firstTimePct, firstTimeRange),
                    showRateColors,
                  );
              const sampledBase = item.conversionSampledBase ?? 0;
              const firstTimeBase = item.firstTimeBase ?? 0;
              return (
                <tr
                  key={item.productId}
                  onClick={() => onToggleSku(item.productId)}
                  className="cursor-pointer transition"
                  style={{
                    borderBottom: "1px solid var(--spark-border)",
                    background: inDeck
                      ? "var(--spark-surface-2)"
                      : "transparent",
                    contentVisibility: "auto",
                    containIntrinsicSize: "auto 48px",
                  }}
                >
                  <td
                    className="pl-4 pr-2.5 py-2.5 font-semibold max-w-[16rem] sticky left-0 z-[1]"
                    style={{
                      background: inDeck
                        ? "var(--spark-surface-2)"
                        : "var(--spark-surface)",
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate" title={item.productName}>
                        {item.productName}
                      </span>
                      {inDeck ? (
                        <span className="chip chip-sm chip-lime shrink-0">
                          Comparing
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap align-top">
                    <span>{item.demosCount.toLocaleString("en-US")}</span>
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap align-top">
                    <div>{item.samplesCount.toLocaleString("en-US")}</div>
                    <TableHairlineMeter
                      pct={samplesBarPct}
                      name="samples"
                      align="right"
                      className="ml-auto max-w-[84px]"
                    />
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num font-semibold whitespace-nowrap align-top">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>{item.unitsSold.toLocaleString("en-US")}</span>
                      {item.unitsDeltaPct != null ? (
                        <span
                          className="text-xs font-medium"
                          style={{
                            color:
                              item.unitsDeltaPct > 0.5
                                ? "var(--spark-ok-ink)"
                                : item.unitsDeltaPct < -0.5
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text-meta)",
                          }}
                          title={`Prior window: ${item.priorUnitsSold ?? 0} units`}
                        >
                          {item.unitsDeltaPct > 0 ? "+" : ""}
                          {item.unitsDeltaPct.toFixed(0)}%
                        </span>
                      ) : null}
                    </div>
                    <TableHairlineMeter
                      pct={soldBarPct}
                      name="units-sold"
                      tone="ok"
                      align="right"
                      className="ml-auto max-w-[84px]"
                    />
                    {item.weeklyTrend && item.weeklyTrend.length >= 2 ? (
                      <div className="mt-1 flex justify-end">
                        <SkuWeeklyTrendSvg points={item.weeklyTrend} width={60} height={14} />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap align-top">
                    {item.unitsPerDemo != null
                      ? item.unitsPerDemo.toFixed(1)
                      : "—"}
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num font-medium whitespace-nowrap align-top">
                    <div>
                      <span
                        className={
                          convTint
                            ? "inline-flex items-center px-1.5 py-0.5 rounded-md"
                            : undefined
                        }
                        style={convTint}
                      >
                        {item.conversionPct != null
                          ? `${item.conversionPct.toFixed(1)}%`
                          : "—"}
                      </span>
                    </div>
                    {item.conversionPct != null ? (
                      <TableHairlineMeter
                        pct={item.conversionPct}
                        name="conversion"
                        tone={showRateColors && !lowSample ? "ok" : "default"}
                        align="right"
                        className="ml-auto max-w-[84px]"
                      />
                    ) : null}
                    {item.conversionDeltaPp != null ? (
                      <div
                        className="text-xs"
                        style={{
                          color:
                            item.conversionDeltaPp > 0.2
                              ? "var(--spark-ok-ink)"
                              : item.conversionDeltaPp < -0.2
                                ? "var(--spark-orange)"
                                : "var(--spark-text-meta)",
                        }}
                      >
                        {item.conversionDeltaPp > 0 ? "+" : ""}
                        {item.conversionDeltaPp.toFixed(1)}pp
                      </div>
                    ) : null}
                    {sampledBase > 0 ? (
                      <div
                        className="text-xs font-normal mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        of {sampledBase.toLocaleString("en-US")} sampled
                      </div>
                    ) : null}
                    {lowSample ? (
                      <div className="mt-1">
                        <span
                          data-testid="sku-low-sample-badge"
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                          style={{
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-meta)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title="Low sample (fewer than 3 demos)"
                        >
                          Low sample · n={item.demosCount}
                        </span>
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num font-medium whitespace-nowrap align-top">
                    <div>
                      <span
                        className={
                          firstTimeTint
                            ? "inline-flex items-center px-1.5 py-0.5 rounded-md"
                            : undefined
                        }
                        style={firstTimeTint}
                      >
                        {item.firstTimePct != null
                          ? `${item.firstTimePct.toFixed(1)}%`
                          : "—"}
                      </span>
                    </div>
                    {item.firstTimePct != null ? (
                      <TableHairlineMeter
                        pct={item.firstTimePct}
                        name="first-time"
                        tone={showRateColors && !lowSample ? "ok" : "default"}
                        align="right"
                        className="ml-auto max-w-[84px]"
                      />
                    ) : null}
                    {firstTimeBase > 0 ? (
                      <div
                        className="text-xs font-normal mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        n={firstTimeBase.toLocaleString("en-US")}
                      </div>
                    ) : null}
                    {lowSample ? (
                      <div className="mt-1">
                        <span
                          data-testid="sku-low-sample-badge"
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                          style={{
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-meta)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title="Low sample (fewer than 3 demos)"
                        >
                          Low sample · n={item.demosCount}
                        </span>
                      </div>
                    ) : null}
                  </td>
                  <td
                    className="px-2.5 lg:px-3 py-2.5 max-w-[10.5rem] align-top"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    <span
                      className="block truncate"
                      title={topRetailer ? topRetailer.retailerName : undefined}
                    >
                      {topRetailer ? topRetailer.retailerName : "—"}
                    </span>
                  </td>
                  <td className="pl-2.5 lg:pl-3 pr-4 py-2.5 whitespace-nowrap align-top">
                    {topTheme ? (
                      <span
                        className={`${sentimentChipClass(topTheme.sentiment)} max-w-[12.5rem]`}
                        title={topTheme.label}
                      >
                        <span className="truncate">{topTheme.label}</span>
                      </span>
                    ) : (
                      <span style={{ color: "var(--spark-text-meta)" }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {items.length > 0 ? (
            <tfoot>
              <tr
                className="sticky bottom-0 z-[2] tab-num font-semibold text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <td
                  className="pl-4 pr-2.5 py-2.5 text-left whitespace-nowrap sticky left-0 z-[3]"
                  style={{ background: "var(--spark-surface-2)" }}
                >
                  Total / Avg{" "}
                  <span
                    className="font-normal"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    ({footer.skuCount} SKUs)
                  </span>
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.totalDemos.toLocaleString("en-US")}
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.totalSamples.toLocaleString("en-US")}
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.totalUnitsSold.toLocaleString("en-US")}
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.weightedUnitsPerDemo != null
                    ? `wtd ${footer.weightedUnitsPerDemo.toFixed(1)}`
                    : "—"}
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.weightedConversionPct != null
                    ? `wtd ${footer.weightedConversionPct.toFixed(1)}%`
                    : "—"}
                </td>
                <td className="px-2.5 lg:px-3 py-2.5 text-right whitespace-nowrap">
                  {footer.avgFirstTimePct != null
                    ? `avg ${footer.avgFirstTimePct.toFixed(1)}%`
                    : "—"}
                </td>
                <td
                  className="px-2.5 lg:px-3 py-2.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  —
                </td>
                <td
                  className="pl-2.5 lg:pl-3 pr-4 py-2.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  —
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
        </div>
      </div>
    </section>
  );
};

const SkuScorecardBody: React.FC<{
  tenantId: string;
  brandName: string;
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
  rangeKey: SkuScorecardRangeKey;
  onRangeKey: (k: SkuScorecardRangeKey) => void;
  customFrom: string;
  customTo: string;
  isPending: boolean;
  onExportReady: (fn: (() => void) | null) => void;
}> = ({
  tenantId,
  brandName,
  scope,
  onResetToNational,
  rangeKey,
  onRangeKey,
  customFrom,
  customTo,
  isPending,
  onExportReady,
}) => {
  useAppearance();
  const range = useMemo(
    () => buildScorecardRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo],
  );
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<TenantSkuScorecardQueryType>(
    TenantSkuScorecardQuery,
    {
      tenantId,
      startDate: range.startDate,
      endDate: range.endDate,
      ...territoryArgs,
      limit: 200,
    },
    { fetchPolicy: "store-or-network" },
  );

  const scorecard = data.tenantSkuScorecard;
  const items = scorecard.items;

  const [searchParams] = useSearchParams();
  const initialSkuParam = (
    searchParams.get("sku") ||
    searchParams.get("q") ||
    ""
  ).trim();
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [sortKey, setSortKey] = useState<SkuSortKey>("unitsSold");
  const [sortDir, setSortDir] = useState<SkuSortDir>("desc");
  const [skuSearch, setSkuSearch] = useState(initialSkuParam);
  const [showRateColors, setShowRateColors] = useState(true);
  const [briefCopied, setBriefCopied] = useState(false);
  const showAlert = useAlertStore((s) => s.showAlert);

  useEffect(() => {
    if (initialSkuParam) {
      setSkuSearch(initialSkuParam);
    }
  }, [initialSkuParam]);

  const activeComparisonIds = useMemo(() => {
    const validIds = new Set(items.map((i) => i.productId));
    const cleaned = (selectedIds ?? []).filter((id) => validIds.has(id));
    if (cleaned.length > 0) return cleaned;
    const defaults = pickDefaultComparisonIds(items, 3);
    if (initialSkuParam) {
      const needle = initialSkuParam.toLowerCase();
      const matched = items.find(
        (i) =>
          i.productName.toLowerCase() === needle ||
          i.productName.toLowerCase().includes(needle),
      );
      if (matched && !defaults.includes(matched.productId)) {
        return [matched.productId, ...defaults.slice(0, 2)];
      }
    }
    return defaults;
  }, [items, selectedIds, initialSkuParam]);

  const comparisonItems = useMemo(() => {
    const byId = new Map(items.map((i) => [i.productId, i]));
    return activeComparisonIds
      .map((id) => byId.get(id))
      .filter((x): x is (typeof items)[number] => Boolean(x));
  }, [items, activeComparisonIds]);

  const winners = useMemo(
    () => computeDeckWinners(comparisonItems),
    [comparisonItems],
  );

  const sortedItems = useMemo(
    () => sortSkuScorecardItems(items, sortKey, sortDir),
    [items, sortKey, sortDir],
  );

  const filteredItems = useMemo(
    () => filterSkuScorecardItems(sortedItems, skuSearch),
    [sortedItems, skuSearch],
  );

  const handleToggleSku = (productId: string) => {
    const minCount = items.length >= 2 ? 2 : 1;
    setSelectedIds(
      toggleComparisonSku(activeComparisonIds, productId, minCount, 4),
    );
  };

  const handleSort = (nextKey: SkuSortKey) => {
    if (sortKey === nextKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "productName" ? "asc" : "desc");
    }
  };

  const handleExportCsv = useCallback(() => {
    const csv = buildSkuScorecardCsv(scorecard, sortedItems, {
      brandName,
      rangeLabel: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      territoryLabel: scope.active ? scope.summaryLabel : undefined,
    });
    downloadCsvFile(
      `sku-scorecard-${range.startDate}-to-${range.endDate}.csv`,
      csv,
    );
  }, [
    scorecard,
    sortedItems,
    brandName,
    range.label,
    range.startDate,
    range.endDate,
    scope.active,
    scope.summaryLabel,
  ]);

  const handleCopyLineReviewBrief = useCallback(async () => {
    const brief = formatSkuLineReviewBrief(comparisonItems, {
      brandName,
      rangeLabel: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      territoryLabel: scope.active ? scope.summaryLabel : undefined,
    });
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("SKU line-review brief copied.", "success");
    } catch {
      showAlert("Could not copy brief to clipboard.", "warning");
    }
  }, [
    comparisonItems,
    brandName,
    range.label,
    range.startDate,
    range.endDate,
    scope.active,
    scope.summaryLabel,
    showAlert,
  ]);

  const handleBuildFocusedDeck = useCallback(() => {
    if (comparisonItems.length === 0) return;
    useBuyerPackStore.getState().openBuyerPack({
      tenantId,
      brandName,
      startDate: range.startDate,
      endDate: range.endDate,
      skuFocus: comparisonItems.map((i) => i.productName),
    });
  }, [comparisonItems, tenantId, brandName, range.startDate, range.endDate]);

  useEffect(() => {
    onExportReady(sortedItems.length > 0 ? handleExportCsv : null);
    return () => onExportReady(null);
  }, [sortedItems.length, handleExportCsv, onExportReady]);

  return (
    <div
      className="space-y-6 transition-opacity duration-150"
      style={{ opacity: isPending ? 0.65 : 1 }}
      aria-busy={isPending ? "true" : undefined}
    >
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="spark-card p-4">
          <p className="label-mini">Active SKUs</p>
          <p className="text-2xl font-bold tab-num mt-1">
            <CountReel value={scorecard.totalSkus} />
          </p>
        </div>
        <div className="spark-card p-4">
          <p className="label-mini">Demos Logged</p>
          <p className="text-2xl font-bold tab-num mt-1">
            <CountReel value={scorecard.totalDemos} />
          </p>
        </div>
        <div className="spark-card p-4">
          <p className="label-mini">Samples Handed Out</p>
          <p className="text-2xl font-bold tab-num mt-1">
            <CountReel value={scorecard.totalSamples} />
          </p>
        </div>
        <div className="spark-card p-4">
          <p className="label-mini">
            {scorecard.unattributedUnitsSold > 0
              ? "SKU-Attributed Sold"
              : "Units Sold"}
          </p>
          <p className="text-2xl font-bold tab-num mt-1">
            <CountReel value={scorecard.totalUnitsSold} />
          </p>
          {scorecard.unattributedUnitsSold > 0 ? (
            <p
              className="text-xs tab-num mt-1"
              style={{ color: "var(--spark-text-meta)" }}
              title="Multi-SKU demos without per-SKU sold counts are excluded from SKU attribution rather than split artificially."
            >
              +{scorecard.unattributedUnitsSold.toLocaleString("en-US")}{" "}
              unattributed on multi-SKU demos
            </p>
          ) : null}
        </div>
      </div>

      {items.length === 0 ? (
        <SparkEmptyState
          illustration="reports-pos"
          title="No SKU-level counts in this window"
          body={
            scope.active
              ? `No approved recaps with per-SKU counts matched ${scope.summaryLabel} in ${range.label}. Try widening the date window or switching to All National.`
              : `No approved recaps with per-SKU counts were logged in ${range.label}. Try widening the date window.`
          }
          action={
            <>
              {scope.active ? (
                <SparkGhostButton onClick={onResetToNational}>
                  Switch to All National
                </SparkGhostButton>
              ) : null}
              {rangeKey !== "180" ? (
                <SparkGhostButton onClick={() => onRangeKey("180")}>
                  Try 6 months
                </SparkGhostButton>
              ) : null}
            </>
          }
        />
      ) : (
        <>
          {/* Side-by-Side Comparison Deck */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Side-by-side flavor comparison
                </h2>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Pick 2 to 4 SKUs to compare units per demo, conversion, top
                  retailers, and shopper taste feedback.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {comparisonItems.length > 0 ? (
                  <>
                    <button
                      type="button"
                      data-testid="sku-copy-line-review-brief-btn"
                      onClick={() => void handleCopyLineReviewBrief()}
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
                    >
                      {briefCopied ? (
                        <>
                          <Check size={12} strokeWidth={2} />
                          Copied brief
                        </>
                      ) : (
                        <>
                          <Copy size={12} strokeWidth={1.75} />
                          Copy Line-Review Brief
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid="sku-build-focused-deck-btn"
                      onClick={handleBuildFocusedDeck}
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-semibold cursor-pointer"
                    >
                      <Presentation size={12} strokeWidth={1.75} />
                      Build Buyer Deck for Selected SKUs
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Compare SKUs"
              >
                {items.slice(0, 8).map((item) => {
                  const selected = activeComparisonIds.includes(item.productId);
                  return (
                    <button
                      key={item.productId}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleToggleSku(item.productId)}
                      title={item.productName}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer max-w-[14rem]"
                      style={
                        selected
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }
                          : {
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      {selected ? <Check size={11} strokeWidth={2.5} className="shrink-0" /> : null}
                      <span className="truncate">{item.productName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <SkuComparisonMatrix
              items={comparisonItems}
              winners={winners}
              showRateColors={showRateColors}
            />
          </section>

          {/* Full Sortable Table with Rate Cell Tints, Micro-Bars & Sticky Total / Avg Footer */}
          <SkuScorecardTable
            items={filteredItems}
            totalCount={sortedItems.length}
            activeComparisonIds={activeComparisonIds}
            sortKey={sortKey}
            sortDir={sortDir}
            skuSearch={skuSearch}
            showRateColors={showRateColors}
            onSkuSearchChange={setSkuSearch}
            onToggleRateColors={() => setShowRateColors((v) => !v)}
            onSort={handleSort}
            onToggleSku={handleToggleSku}
          />
        </>
      )}
    </div>
  );
};

function parseScorecardRangeParam(
  raw: string | null,
): SkuScorecardRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "30" || clean === "30d") return "30";
  if (clean === "90" || clean === "90d") return "90";
  if (clean === "180" || clean === "180d") return "180";
  if (clean === "ytd") return "ytd";
  if (clean === "custom") return "custom";
  return null;
}

export default function SkuScorecardPage() {
  const { tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);
  const [searchParams] = useSearchParams();

  const initialRangeKey = useMemo<SkuScorecardRangeKey>(() => {
    const explicitUrlRange = parseScorecardRangeParam(searchParams.get("range"));
    if (explicitUrlRange) return explicitUrlRange;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      return periodToScorecardRangeKey(storedPeriod, "90");
    }
    return "90";
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inspect URL ?range= and shared session period once on mount
  }, []);

  const [isPending, startTransition] = useTransition();
  const [uiRangeKey, setUiRangeKey] =
    useState<SkuScorecardRangeKey>(initialRangeKey);
  const [queryRangeKey, setQueryRangeKey] =
    useState<SkuScorecardRangeKey>(initialRangeKey);
  const [uiCustomFrom, setUiCustomFrom] = useState("");
  const [queryCustomFrom, setQueryCustomFrom] = useState("");
  const [uiCustomTo, setUiCustomTo] = useState("");
  const [queryCustomTo, setQueryCustomTo] = useState("");
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [exportFn, setExportFn] = useState<(() => void) | null>(null);

  const registerExportFn = useCallback((fn: (() => void) | null) => {
    setExportFn(() => fn);
  }, []);

  const handleRangeKey = useCallback(
    (next: SkuScorecardRangeKey) => {
      setUiRangeKey(next);
      const norm = normalizeSharedPeriod(next);
      if (norm) setSharedPeriod(norm);
      startTransition(() => {
        setQueryRangeKey(next);
      });
    },
    [setSharedPeriod],
  );

  const handleCustomFrom = useCallback((next: string) => {
    setUiCustomFrom(next);
    startTransition(() => {
      setQueryCustomFrom(next);
    });
  }, []);

  const handleCustomTo = useCallback((next: string) => {
    setUiCustomTo(next);
    startTransition(() => {
      setQueryCustomTo(next);
    });
  }, []);

  const handleResetToNational = useCallback(() => {
    startTransition(() => {
      setMode("national");
    });
  }, [setMode]);

  const headerRange = useMemo(
    () => buildScorecardRange(uiRangeKey, uiCustomFrom, uiCustomTo),
    [uiRangeKey, uiCustomFrom, uiCustomTo],
  );

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px] spark-scale">
        <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
        {tenantId ? (
          <>
            <SparkPageHeader
              eyebrow={`Reports · ${headerRange.label}`}
              title="Flavor & SKU Scorecard"
              infoTip="Computed from approved, client-visible recaps. Direct Sold counts never split combined multi-SKU totals; Conv % weights combined-total demos by each SKU’s sample share."
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {isPending ? (
                    <span
                      className="text-xs tab-num px-2 py-0.5 rounded-md"
                      style={{
                        color: "var(--spark-text-meta)",
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      Updating…
                    </span>
                  ) : null}
                  <LeafTabs
                    size="sm"
                    ariaLabel="Date window"
                    options={RANGE_OPTIONS}
                    value={uiRangeKey}
                    onChange={handleRangeKey}
                  />
                  <button
                    type="button"
                    data-testid="toggle-saved-views-btn"
                    aria-expanded={savedViewsOpen}
                    onClick={() => setSavedViewsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition whitespace-nowrap"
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
                  <SparkGhostButton
                    data-testid="sku-scorecard-pin-proof-btn"
                    onClick={() => {
                      if (!tenantId) return;
                      const res = togglePinnedProofInsight(tenantId, {
                        id: `sku_scorecard:${headerRange.label}`,
                        source: "sku_scorecard",
                        title: `Flavor & SKU Scorecard (${headerRange.label})`,
                        summary: scope.active
                          ? `Scoped to ${scope.summaryLabel}`
                          : "Full brand portfolio view",
                        windowLabel: headerRange.label,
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
                  >
                    Pin insight to Buyer Proof Pack
                  </SparkGhostButton>
                  <SparkGhostButton
                    data-testid="sku-scorecard-ask-spark-btn"
                    onClick={() => {
                      const scopePart = scope.active
                        ? ` in ${scope.summaryLabel}`
                        : "";
                      dispatchOpenAskSpark({
                        tenantId: String(tenantId),
                        question: `Analyze our SKU scorecard${scopePart} from ${headerRange.startDate} to ${headerRange.endDate}: which flavors lead conversion and units per demo, and which SKUs have taste or price feedback we should act on?`,
                      });
                    }}
                  >
                    <MessageSquare size={14} strokeWidth={1.85} aria-hidden="true" />
                    Ask Spark
                  </SparkGhostButton>
                  <SparkGhostButton
                    onClick={() => exportFn?.()}
                    disabled={!exportFn}
                  >
                    <Download size={14} strokeWidth={1.85} />
                    Export CSV
                  </SparkGhostButton>
                </div>
              }
            />

            {savedViewsOpen && (
              <div className="mb-4">
                <SavedViewsDigestBar
                  surface="sku_scorecard"
                  defaultPlaceholder="SKU Scorecard · Last 90 days"
                  currentFilters={{
                    range: uiRangeKey,
                    ...(uiCustomFrom ? { customFrom: uiCustomFrom } : {}),
                    ...(uiCustomTo ? { customTo: uiCustomTo } : {}),
                    ...(scope.active && scope.states.length > 0
                      ? { states: scope.states.join(",") }
                      : {}),
                    ...(scope.active && scope.chains.length > 0
                      ? { chains: scope.chains.join(",") }
                      : {}),
                  }}
                  onApply={(f) => {
                    if (f.range) handleRangeKey(f.range as SkuScorecardRangeKey);
                    if (f.customFrom !== undefined) handleCustomFrom(f.customFrom);
                    if (f.customTo !== undefined) handleCustomTo(f.customTo);
                  }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <TerritoryScopeBadge
                scope={scope}
                onResetToNational={handleResetToNational}
              />
              {uiRangeKey === "custom" ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <span style={{ color: "var(--spark-text-meta)" }}>From</span>
                    <input
                      type="date"
                      value={uiCustomFrom}
                      onChange={(e) => handleCustomFrom(e.target.value)}
                      className="spark-input rounded-lg px-2.5 py-1.5"
                      style={{ colorScheme: inputColorScheme() }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span style={{ color: "var(--spark-text-meta)" }}>To</span>
                    <input
                      type="date"
                      value={uiCustomTo}
                      onChange={(e) => handleCustomTo(e.target.value)}
                      className="spark-input rounded-lg px-2.5 py-1.5"
                      style={{ colorScheme: inputColorScheme() }}
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <Suspense fallback={<ScorecardSkeleton />}>
              <SkuScorecardBody
                tenantId={String(tenantId)}
                brandName={brandName}
                scope={scope}
                onResetToNational={handleResetToNational}
                rangeKey={queryRangeKey}
                onRangeKey={handleRangeKey}
                customFrom={queryCustomFrom}
                customTo={queryCustomTo}
                isPending={isPending}
                onExportReady={registerExportFn}
              />
            </Suspense>
          </>
        ) : (
          <SparkEmptyState
            illustration="reports-pos"
            title="Select a workspace"
            body="Choose a brand workspace to compare flavor and SKU launch performance."
          />
        )}
      </div>
    </Layout>
  );
}
