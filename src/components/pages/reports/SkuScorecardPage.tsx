import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowDownUp,
  Award,
  Check,
  Download,
  MessageSquareQuote,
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
import { StudioKpiSkeleton } from "@/motion/StudioKpiCard";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import type { TenantSkuScorecardQuery as TenantSkuScorecardQueryType } from "@api/queries/__generated__/TenantSkuScorecardQuery.graphql";
import { useAuthStore } from "@/store/authStore";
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
  pickDefaultComparisonIds,
  sortSkuScorecardItems,
  toggleComparisonSku,
  type SkuScorecardRangeKey,
  type SkuSortDir,
  type SkuSortKey,
} from "./skuScorecardHelpers";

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

const MetricCell: React.FC<{
  label: string;
  value: number | null | undefined;
  suffix?: string;
  decimals?: number;
  isLeader: boolean;
}> = ({ label, value, suffix = "", decimals = 0, isLeader }) => {
  const displayValue =
    value !== null && value !== undefined && Number.isFinite(value)
      ? decimals > 0
        ? Number(value.toFixed(decimals))
        : Math.round(value)
      : null;

  return (
    <div
      className="rounded-xl p-2.5"
      style={
        isLeader
          ? {
              background: "var(--spark-ok-bg)",
              border: "1px solid var(--spark-ok-border)",
            }
          : {
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }
      }
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className="text-[11px] font-medium"
          style={{ color: isLeader ? "var(--spark-ok-ink)" : "var(--spark-text-meta)" }}
        >
          {label}
        </span>
        {isLeader ? (
          <span
            className="inline-flex items-center gap-0.5 text-[10px] font-semibold"
            style={{ color: "var(--spark-ok-ink)" }}
          >
            <Award size={11} strokeWidth={2.2} />
            Leader
          </span>
        ) : null}
      </div>
      <div
        className="text-lg font-bold tab-num mt-0.5"
        style={{ color: isLeader ? "var(--spark-ok-ink)" : "var(--spark-text)" }}
      >
        {displayValue !== null ? (
          <>
            <CountReel value={displayValue} />
            {suffix}
          </>
        ) : (
          <span style={{ color: "var(--spark-text-meta)" }}>—</span>
        )}
      </div>
    </div>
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
      limit: 50,
    },
    { fetchPolicy: "store-and-network" },
  );

  const scorecard = data.tenantSkuScorecard;
  const items = scorecard.items;

  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [sortKey, setSortKey] = useState<SkuSortKey>("unitsSold");
  const [sortDir, setSortDir] = useState<SkuSortDir>("desc");
  const [skuSearch, setSkuSearch] = useState("");

  const activeComparisonIds = useMemo(() => {
    const validIds = new Set(items.map((i) => i.productId));
    const cleaned = (selectedIds ?? []).filter((id) => validIds.has(id));
    if (cleaned.length > 0) return cleaned;
    return pickDefaultComparisonIds(items, 3);
  }, [items, selectedIds]);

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

  useEffect(() => {
    onExportReady(sortedItems.length > 0 ? handleExportCsv : null);
    return () => onExportReady(null);
  }, [sortedItems.length, handleExportCsv, onExportReady]);

  const deckGridCols =
    comparisonItems.length <= 1
      ? "grid-cols-1"
      : comparisonItems.length === 2
        ? "grid-cols-1 md:grid-cols-2"
        : comparisonItems.length === 3
          ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4";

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
              className="text-[11px] tab-num mt-1"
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

            <div className={`grid ${deckGridCols} gap-4 items-stretch`}>
              {comparisonItems.map((sku) => {
                const initials = sku.productName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w.charAt(0).toUpperCase())
                  .join("");
                return (
                  <article
                    key={sku.productId}
                    className="spark-card p-5 flex flex-col gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="w-12 h-12 rounded-xl overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold"
                        style={{
                          background: "var(--spark-surface-2)",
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
                        <h3
                          className="text-sm font-semibold truncate"
                          title={sku.productName}
                        >
                          {sku.productName}
                        </h3>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          {sku.category ? (
                            <span className="chip chip-sm chip-muted">
                              {sku.category}
                            </span>
                          ) : null}
                          <span
                            className="text-xs tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {sku.demosCount} demos
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <MetricCell
                        label="Units / Demo"
                        value={sku.unitsPerDemo}
                        decimals={1}
                        isLeader={winners.unitsPerDemoMaxId === sku.productId}
                      />
                      <MetricCell
                        label="Conversion"
                        value={sku.conversionPct}
                        decimals={1}
                        suffix="%"
                        isLeader={winners.conversionMaxId === sku.productId}
                      />
                      <MetricCell
                        label="First-Time Buyer"
                        value={sku.firstTimePct}
                        decimals={1}
                        suffix="%"
                        isLeader={winners.firstTimeMaxId === sku.productId}
                      />
                      <MetricCell
                        label="Units Sold"
                        value={sku.unitsSold}
                        decimals={0}
                        isLeader={winners.unitsSoldMaxId === sku.productId}
                      />
                    </div>

                    {/* Top Retailers */}
                    <div
                      className="pt-3 space-y-2"
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Store
                          size={13}
                          strokeWidth={1.85}
                          style={{ color: "var(--spark-text-secondary)" }}
                        />
                        <span>Top Retailers</span>
                      </div>
                      {sku.topRetailers.length === 0 ? (
                        <p
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          No retailer breakdown yet.
                        </p>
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
                    </div>

                    {/* Shopper Taste & Price Feedback */}
                    <div
                      className="pt-3 space-y-2 mt-auto"
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <MessageSquareQuote
                            size={13}
                            strokeWidth={1.85}
                            style={{ color: "var(--spark-text-secondary)" }}
                          />
                          <span>Shopper Taste & Price Feedback</span>
                        </span>
                      </div>
                      {sku.feedbackThemes.length === 0 &&
                      sku.sampleQuotes.length === 0 ? (
                        <p
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          No shopper quotes captured yet.
                        </p>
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
                              {(q.retailerName || q.state || q.eventDate) ? (
                                <footer
                                  className="text-[11px]"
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
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Full Sortable Table */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold">
                  {skuSearch.trim()
                    ? `All SKUs (${filteredItems.length} of ${sortedItems.length})`
                    : `All SKUs (${sortedItems.length})`}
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
                    onChange={(e) => setSkuSearch(e.target.value)}
                    placeholder="Filter SKUs, pack size, retailer…"
                    aria-label="Filter SKUs"
                    className="rounded-lg pl-8 pr-7 py-1.5 text-xs w-56 sm:w-64 outline-none"
                    style={{
                      background: "var(--spark-field-bg, var(--spark-surface))",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  />
                  {skuSearch ? (
                    <button
                      type="button"
                      onClick={() => setSkuSearch("")}
                      aria-label="Clear SKU filter"
                      className="absolute right-2 inline-flex items-center justify-center cursor-pointer"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <X size={13} strokeWidth={2} />
                    </button>
                  ) : null}
                </div>
              </div>
              <span
                className="text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Click any row to toggle it in the comparison deck above.
              </span>
            </div>

            <div className="spark-card overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr
                    className="text-left text-xs"
                    style={{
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
                          className={`${idx === 0 ? "pl-4 pr-3" : "px-2.5 lg:px-3"} py-2.5 font-semibold whitespace-nowrap ${
                            col.align === "right" ? "text-right" : "text-left"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={`inline-flex items-center gap-1 cursor-pointer hover:underline ${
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
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        No SKUs match “{skuSearch.trim()}”.{" "}
                        <button
                          type="button"
                          onClick={() => setSkuSearch("")}
                          className="underline font-semibold cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Clear filter
                        </button>
                      </td>
                    </tr>
                  ) : null}
                  {filteredItems.map((item) => {
                    const inDeck = activeComparisonIds.includes(
                      item.productId,
                    );
                    const topRetailer = item.topRetailers[0];
                    const topTheme = item.feedbackThemes[0];
                    return (
                      <tr
                        key={item.productId}
                        onClick={() => handleToggleSku(item.productId)}
                        className="cursor-pointer transition"
                        style={{
                          borderBottom: "1px solid var(--spark-border)",
                          background: inDeck
                            ? "var(--spark-surface-2)"
                            : "transparent",
                          contentVisibility: "auto",
                          containIntrinsicSize: "auto 44px",
                        }}
                      >
                        <td className="pl-4 pr-2.5 py-2.5 font-semibold max-w-[16rem]">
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
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap">
                          {item.demosCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap">
                          {item.samplesCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num font-semibold whitespace-nowrap">
                          {item.unitsSold.toLocaleString("en-US")}
                        </td>
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap">
                          {item.unitsPerDemo != null
                            ? item.unitsPerDemo.toFixed(1)
                            : "—"}
                        </td>
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap">
                          {item.conversionPct != null
                            ? `${item.conversionPct.toFixed(1)}%`
                            : "—"}
                        </td>
                        <td className="px-2.5 lg:px-3 py-2.5 text-right tab-num whitespace-nowrap">
                          {item.firstTimePct != null
                            ? `${item.firstTimePct.toFixed(1)}%`
                            : "—"}
                        </td>
                        <td
                          className="px-2.5 lg:px-3 py-2.5 max-w-[10.5rem]"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          <span
                            className="block truncate"
                            title={topRetailer ? topRetailer.retailerName : undefined}
                          >
                            {topRetailer ? topRetailer.retailerName : "—"}
                          </span>
                        </td>
                        <td className="pl-2.5 lg:pl-3 pr-4 py-2.5 whitespace-nowrap">
                          {topTheme ? (
                            <span
                              className={`${sentimentChipClass(topTheme.sentiment)} max-w-[12.5rem]`}
                              title={topTheme.label}
                            >
                              <span className="truncate">{topTheme.label}</span>
                            </span>
                          ) : (
                            <span style={{ color: "var(--spark-text-meta)" }}>
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default function SkuScorecardPage() {
  const { tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);

  const [isPending, startTransition] = useTransition();
  const [uiRangeKey, setUiRangeKey] = useState<SkuScorecardRangeKey>("90");
  const [queryRangeKey, setQueryRangeKey] = useState<SkuScorecardRangeKey>("90");
  const [uiCustomFrom, setUiCustomFrom] = useState("");
  const [queryCustomFrom, setQueryCustomFrom] = useState("");
  const [uiCustomTo, setUiCustomTo] = useState("");
  const [queryCustomTo, setQueryCustomTo] = useState("");
  const [exportFn, setExportFn] = useState<(() => void) | null>(null);

  const registerExportFn = useCallback((fn: (() => void) | null) => {
    setExportFn(() => fn);
  }, []);

  const handleRangeKey = useCallback((next: SkuScorecardRangeKey) => {
    setUiRangeKey(next);
    startTransition(() => {
      setQueryRangeKey(next);
    });
  }, []);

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
              infoTip="Computed from approved, client-visible recaps. Multi-SKU totals are never split unless per-SKU counts are logged."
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
                  <div
                    className="pill-group"
                    role="group"
                    aria-label="Date window"
                  >
                    {RANGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleRangeKey(opt.key)}
                        className={`pill-btn ${uiRangeKey === opt.key ? "on" : ""}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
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
                      className="rounded-lg px-2.5 py-1.5"
                      style={{
                        background:
                          "var(--spark-field-bg, var(--spark-surface))",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                        colorScheme: inputColorScheme(),
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span style={{ color: "var(--spark-text-meta)" }}>To</span>
                    <input
                      type="date"
                      value={uiCustomTo}
                      onChange={(e) => handleCustomTo(e.target.value)}
                      className="rounded-lg px-2.5 py-1.5"
                      style={{
                        background:
                          "var(--spark-field-bg, var(--spark-surface))",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                        colorScheme: inputColorScheme(),
                      }}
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
            title="Select a workspace"
            body="Choose a brand workspace to compare flavor and SKU launch performance."
          />
        )}
      </div>
    </Layout>
  );
}
