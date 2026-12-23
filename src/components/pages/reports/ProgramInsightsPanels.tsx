import { RowRevealAction } from "@/components/charts/RowRevealAction";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import { storeKeysByLabel } from "@/components/charts/rebookTopStores";
import { StoreConversionScatter } from "./StoreConversionScatter";
import { Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  MoveHorizontal,
  Tag,
  TrendingUp,
} from "lucide-react";
import { ProgramDashboardInsightsQuery } from "@/api/queries/ProgramDashboardInsightsQuery";
import type { ProgramDashboardInsightsQuery as InsightsQueryType } from "@/api/queries/__generated__/ProgramDashboardInsightsQuery.graphql";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import {
  approvedRecapsLabel,
  countedForConversion,
  FROM_SHARED_TOTALS,
  soldNotByProduct,
} from "@/lib/resultLabels";
import { formatUsd as fmtMoney } from "@/utils/currencyFormat";
import { ScrollTable } from "@/shared/ScrollTable";
import { CanEdit } from "@/shared/ViewOnly";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { useViewOnly } from "@/hooks/useViewOnly";

export type InsightsData = NonNullable<
  InsightsQueryType["response"]["tenantProgramDashboardInsights"]
>;

const metaStyle = { color: "var(--spark-text-meta)" } as const;
const hairlineBorder = {
  borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
} as const;

const fmtInt = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) ? Math.round(v).toLocaleString("en-US") : "0";

const countOf = (n: number, noun: string): string => `${fmtInt(n)} ${noun}${n === 1 ? "" : "s"}`;

const fmtShortDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

// ── 1. Retailer Price Dispersion & MSRP Strip ───────────────────────────────

export const MsrpDispersionPanel: React.FC<{
  data: InsightsData["msrpDispersion"];
  periodLabel: string;
  onCrossFilterChain?: (chain: string) => void;
}> = ({ data, periodLabel, onCrossFilterChain }) => {
  const chains = useMemo(() => data.chains ?? [], [data.chains]);
  const priceValues = useMemo(() => {
    const vals: number[] = [];
    if (data.targetMsrp != null) vals.push(data.targetMsrp);
    for (const c of chains) {
      if (c.minPrice != null) vals.push(c.minPrice);
      if (c.maxPrice != null) vals.push(c.maxPrice);
    }
    return vals;
  }, [chains, data.targetMsrp]);

  if (chains.length === 0) return null;

  const minDomain =
    priceValues.length > 0 ? Math.max(0, Math.min(...priceValues) * 0.92) : 0;
  const maxDomain =
    priceValues.length > 0 ? Math.max(...priceValues) * 1.08 : 10;
  const span = Math.max(0.5, maxDomain - minDomain);
  const pct = (price: number) =>
    Math.max(0, Math.min(100, ((price - minDomain) / span) * 100));

  const refPrice = data.targetMsrp ?? data.overallMedianPrice ?? null;
  const refPct = refPrice != null ? pct(refPrice) : null;

  return (
    <section
      aria-label="Retailer price dispersion and MSRP strip"
      className="pt-5"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="spark-section-title">Retailer price dispersion &amp; MSRP</h2>
          <p className="spark-section-note">
            Observed shelf and receipt unit prices across {data.totalObservations}{" "}
            reading{data.totalObservations === 1 ? "" : "s"}
            {data.targetMsrp != null
              ? ` vs. ${fmtMoney(data.targetMsrp)} target MSRP`
              : data.overallMedianPrice != null
                ? ` · ${fmtMoney(data.overallMedianPrice)} program median`
                : ""}
            .
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {data.totalMissingPriceTags > 0 ? (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold tab-num"
              style={{
                background: "rgba(239, 90, 42, 0.12)",
                color: "var(--spark-orange, #c2410c)",
                border: "1px solid rgba(239, 90, 42, 0.28)",
              }}
            >
              <Tag size={11} aria-hidden />
              {data.totalMissingPriceTags} missing price{" "}
              {data.totalMissingPriceTags === 1 ? "tag" : "tags"}
            </span>
          ) : null}
          <CopyBrandedCardButton
            variant="compact"
            label="Slide card"
            card={{
              kind: "msrp-strip",
              periodLabel,
              targetMsrp: data.targetMsrp ?? null,
              overallMedian: data.overallMedianPrice ?? null,
              rows: chains.map((c) => ({
                chain: c.chain,
                minPrice: c.minPrice ?? null,
                medianPrice: c.medianPrice ?? null,
                maxPrice: c.maxPrice ?? null,
                observations: c.observations,
                missingPriceTagCount: c.missingPriceTagCount,
              })),
            }}
          />
        </div>
      </div>

      <div className="space-y-3">
        {chains.map((row) => {
          const variance = row.variancePct;
          const varColor =
            variance == null
              ? "var(--spark-text-meta)"
              : Math.abs(variance) <= 5
                ? "var(--spark-ok-ink)"
                : variance > 5
                  ? "var(--spark-text)"
                  : "var(--spark-text-secondary)";
          const hasRange = row.minPrice != null && row.maxPrice != null;
          const leftPct = hasRange ? pct(row.minPrice!) : 0;
          const widthPct = hasRange
            ? Math.max(2, pct(row.maxPrice!) - leftPct)
            : 0;
          const medPct = row.medianPrice != null ? pct(row.medianPrice) : null;

          return (
            <div
              key={row.chain}
              className="grid grid-cols-1 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_minmax(0,10rem)] items-center gap-2 sm:gap-4 py-1.5"
            >
              <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {onCrossFilterChain ? (
                  <button
                    data-print-keep
                    type="button"
                    onClick={() => onCrossFilterChain(row.chain)}
                    className="min-w-0 text-left text-sm font-medium break-words hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                    title={`Filter report to ${row.chain}`}
                  >
                    {row.chain}
                  </button>
                ) : (
                  <span className="min-w-0 text-sm font-medium break-words">{row.chain}</span>
                )}
                {row.missingPriceTagCount > 0 ? (
                  <span
                    className="shrink-0 text-xs font-semibold px-1.5 py-0.5 rounded-full tab-num"
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-secondary)",
                    }}
                    title={`${row.missingPriceTagCount} shelf photo${row.missingPriceTagCount === 1 ? "" : "s"} missing a visible price tag`}
                  >
                    {row.missingPriceTagCount} no tag
                  </span>
                ) : null}
              </div>

              <div className="relative h-7 flex items-center">
                <div
                  className="w-full h-[2px] rounded-full"
                  style={{ background: "var(--spark-border)" }}
                />
                {refPct != null ? (
                  <div
                    aria-hidden
                    className="absolute top-0 bottom-0"
                    style={{
                      left: `${refPct}%`,
                      borderLeft: "1.5px dashed #b91c1c",
                      opacity: 0.72,
                    }}
                    title={`${data.targetMsrp != null ? "Target MSRP" : "Median"} ${fmtMoney(refPrice)}`}
                  />
                ) : null}
                {hasRange ? (
                  <div
                    className="absolute h-2.5 rounded-full"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      background:
                        "color-mix(in srgb, var(--spark-lime) 55%, var(--spark-surface))",
                      border: "1px solid var(--spark-ok-border, #84a832)",
                    }}
                    title={`${row.chain}: ${fmtMoney(row.minPrice)}–${fmtMoney(row.maxPrice)} (${row.observations} obs)`}
                  />
                ) : null}
                {medPct != null ? (
                  <div
                    className="absolute w-3 h-3 rounded-full -ml-1.5"
                    style={{
                      left: `${medPct}%`,
                      background: "var(--spark-text)",
                      border: "2px solid var(--spark-surface)",
                    }}
                    title={`Median ${fmtMoney(row.medianPrice)}`}
                  />
                ) : null}
              </div>

              <div className="flex flex-wrap items-baseline justify-between sm:justify-end gap-x-2 tab-num text-xs">
                <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                  {fmtMoney(row.medianPrice)}
                </span>
                {variance != null ? (
                  <span className="font-medium" style={{ color: varColor }}>
                    {variance > 0 ? `+${variance.toFixed(0)}%` : `${variance.toFixed(0)}%`}
                  </span>
                ) : null}
                <span className="text-xs" style={metaStyle}>
                  {countOf(row.observations, "price")}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {refPrice != null ? (
        <div
          className="flex flex-wrap items-center gap-4 mt-3 pt-2.5 text-xs"
          style={{ ...hairlineBorder, ...metaStyle }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-3 h-0"
              style={{ borderTop: "1.5px dashed #b91c1c" }}
            />
            {data.targetMsrp != null
              ? `Target MSRP ${fmtMoney(data.targetMsrp)}`
              : `Program median ${fmtMoney(refPrice)}`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-full"
              style={{ background: "var(--spark-text)" }}
            />
            Chain median
          </span>
          <span>Bar spans min–max observed shelf &amp; receipt prices</span>
        </div>
      ) : null}
    </section>
  );
};

// ── 2. Trial-to-Sale Funnel & SKU Performance Quadrant ──────────────────────

const INK_TINT = "rgba(var(--spark-ink-rgb), 0.1)";

const QUADRANT_META: Record<
  string,
  { label: string; one: string; color: string; bg: string; leadsOn: string }
> = {
  workhorse_winner: {
    label: "Top performers",
    one: "Top performer",
    color: "var(--spark-ok-ink)",
    bg: "var(--spark-ok-bg)",
    leadsOn: "on samples and conversion",
  },
  hidden_gem: {
    label: "Hidden gems",
    one: "Hidden gem",
    color: "var(--spark-text)",
    bg: INK_TINT,
    leadsOn: "on conversion only",
  },
  traffic_driver: {
    label: "Traffic drivers",
    one: "Traffic driver",
    color: "var(--spark-text)",
    bg: "var(--spark-surface-2)",
    leadsOn: "on samples only",
  },
  slow_mover: {
    label: "Slow movers",
    one: "Slow mover",
    color: "var(--spark-text-secondary)",
    bg: "var(--spark-surface-2)",
    leadsOn: "on neither",
  },
};

/** "109 samples · 40 sold · 36.7% conversion", saying only what is known. */
const skuFigures = (sku: InsightsData["skuQuadrant"]["items"][number]): string => {
  const rate =
    sku.conversionPct != null ? `${sku.conversionPct.toFixed(1)}%\u00a0conversion` : null;
  const sales = soldNotByProduct(sku)
    ? [`${rate} ${FROM_SHARED_TOTALS}`]
    : [
        sku.unitsSold > 0
          ? `${fmtInt(sku.unitsSold)} sold`
          : "no sales recorded for this product",
        rate,
      ];
  return [
    `${fmtInt(sku.samplesCount)} samples`,
    ...sales,
    sku.firstTimePct != null ? `${sku.firstTimePct.toFixed(0)}% new to the brand` : null,
  ]
    .filter(Boolean)
    .join(" · ");
};

/** What the group names mean, for the groups that are there. */
const skuGroupsExplained = (
  items: ReadonlyArray<{ readonly quadrant: string }>,
): string => {
  const groups = Object.entries(QUADRANT_META)
    .filter(([key]) => items.some((i) => i.quadrant === key))
    .map(([, { label, leadsOn }], i) =>
      [label.toLowerCase(), i === 0 ? "match or beat it" : "", leadsOn]
        .filter(Boolean)
        .join(" "),
    );
  return groups.length > 0 ? `Compared with the median SKU, ${groups.join(", ")}.` : "";
};

export const FunnelAndSkuQuadrantPanel: React.FC<{
  funnel: InsightsData["funnel"];
  skuQuadrant: InsightsData["skuQuadrant"];
  periodLabel: string;
  tenantId?: string;
  startDate?: string;
  endDate?: string;
  onCrossFilterChain?: (chain: string) => void;
}> = ({
  funnel,
  skuQuadrant,
  periodLabel,
  tenantId,
  startDate,
  endDate,
  onCrossFilterChain,
}) => {
  const [activeQuad, setActiveQuad] = useState<string>("all");
  const skuItems = skuQuadrant.items ?? [];
  // Some units are in no product's sold count, so a product's units may not
  // add up to its rate.
  const soldOutsideSkus =
    funnel.unitsSold > skuItems.reduce((sum, i) => sum + i.unitsSold, 0);
  const hasFunnel =
    funnel.visitsCount > 0 &&
    (funnel.consumersSampled > 0 || funnel.unitsSold > 0);
  useFoldNumber(
    funnel.conversionPct != null
      ? `${funnel.conversionPct.toFixed(1)}% conversion`
      : hasFunnel
        ? `${fmtInt(funnel.unitsSold)} sold`
        : null,
  );

  if (!hasFunnel && skuItems.length === 0) return null;

  // Sampled and poured cover every approved recap, so they are counts beside
  // the funnel. The bars are the two figures the conversion rate is made of.
  const plainCounts = [
    {
      label: "Consumers sampled",
      value: funnel.consumersSampled,
      note: approvedRecapsLabel(funnel.visitsCount),
    },
    ...(funnel.samplesPoured > 0
      ? [
          {
            label: "Samples poured",
            value: funnel.samplesPoured,
            note: "Recorded by SKU",
          },
        ]
      : []),
  ];
  const counted = countedForConversion(funnel.conversionBase);
  const funnelTop = Math.max(1, funnel.conversionBase, funnel.unitsSold);
  const barPct = (value: number) =>
    Math.max(8, Math.round((value / funnelTop) * 100));
  const funnelSteps = counted
    ? [
        {
          label: "Counted for conversion",
          value: funnel.conversionBase,
          note: "On retail and on-premise recaps",
          pct: barPct(funnel.conversionBase),
          accent: false,
        },
        {
          label: "Units sold",
          value: funnel.unitsSold,
          note:
            funnel.conversionPct != null
              ? `${funnel.conversionPct.toFixed(1)}% ${counted}`
              : counted,
          pct: barPct(funnel.unitsSold),
          accent: true,
        },
      ]
    : [];
  if (!counted) {
    plainCounts.push({
      label: "Units sold",
      value: funnel.unitsSold,
      note: "On retail and on-premise recaps",
    });
  }

  const visibleSkus =
    activeQuad === "all"
      ? skuItems
      : skuItems.filter((i) => i.quadrant === activeQuad);

  return (
    <section
      aria-label="Sampled to sold and SKU performance"
      className="pt-5 border-t border-spark-hairline first:pt-0 first:border-t-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="spark-section-title" data-fold-title>
            Sampled to sold, and how each SKU performs
          </h2>
          <p className="spark-section-note">
            Units sold against the people or samples counted for conversion, and
            which SKUs lead on both reach and close rate.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/reports/sku-scorecard"
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Full SKU Scorecard
            <ArrowRight size={12} aria-hidden />
          </Link>
          {skuItems.length > 0 ? (
            <CopyBrandedCardButton
              variant="compact"
              label="Slide card"
              card={{
                kind: "sku-quadrant",
                periodLabel,
                medianSamples: skuQuadrant.medianSamples ?? null,
                medianConversionPct: skuQuadrant.medianConversionPct ?? null,
                items: skuItems.map((i) => ({
                  productName: i.productName,
                  samplesCount: i.samplesCount,
                  unitsSold: i.unitsSold,
                  conversionPct: i.conversionPct ?? null,
                  quadrant: i.quadrant,
                })),
              }}
            />
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {hasFunnel ? (
          <div className="lg:col-span-5 space-y-3">
            <dl className="grid grid-cols-2 gap-3 mx-0 mt-0 mb-3 text-xs tab-num">
              {plainCounts.map((item) => (
                <div key={item.label}>
                  <dt className="font-semibold text-spark-text">{item.label}</dt>
                  <dd className="m-0 mt-0.5">
                    <span className="block font-bold text-sm">
                      {fmtInt(item.value)}
                    </span>
                    <span style={metaStyle}>{item.note}</span>
                  </dd>
                </div>
              ))}
            </dl>
            {funnelSteps.map((step) => (
              <div key={step.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                    {step.label}
                  </span>
                  <span className="tab-num font-bold text-sm">
                    {fmtInt(step.value)}
                  </span>
                </div>
                <div
                  className="h-3 rounded-full overflow-hidden"
                  style={{ background: "var(--spark-surface-2)" }}
                >
                  <div
                    className="h-full rounded-full transition-[width,background-color,opacity]"
                    style={{
                      width: `${step.pct}%`,
                      background: step.accent
                        ? "var(--spark-lime)"
                        : "var(--spark-text)",
                      opacity: step.accent ? 1 : 0.82,
                    }}
                  />
                </div>
                <p className="text-xs m-0 tab-num" style={metaStyle}>
                  {step.note}
                </p>
              </div>
            ))}

            {(funnel.brandSpend != null || funnel.ntbSharePct != null) ? (
              <div
                className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-3 mt-3 tab-num"
                style={hairlineBorder}
              >
                {funnel.brandSpend != null ? (
                  <>
                    <div>
                      <p className="text-xs font-medium m-0" style={metaStyle}>
                        Program spend
                      </p>
                      <p className="text-sm font-bold m-0 mt-0.5">
                        {fmtMoney(funnel.brandSpend)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium m-0" style={metaStyle}>
                        Cost / trial
                      </p>
                      <p className="text-sm font-bold m-0 mt-0.5">
                        {fmtMoney(funnel.costPerTrial)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium m-0" style={metaStyle}>
                        Cost / unit
                      </p>
                      <p className="text-sm font-bold m-0 mt-0.5">
                        {fmtMoney(funnel.costPerUnit)}
                      </p>
                    </div>
                  </>
                ) : null}
                {funnel.ntbSharePct != null ? (
                  <>
                    <div className={funnel.brandSpend == null ? "col-span-2" : undefined}>
                      <p className="text-xs font-medium m-0" style={metaStyle}>
                        New to the brand
                      </p>
                      <p
                        className="text-sm font-bold m-0 mt-0.5"
                        style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
                      >
                        {funnel.ntbSharePct.toFixed(1)}%
                      </p>
                      {funnel.firstTimeBase > 0 ? (
                        <p className="text-xs m-0" style={metaStyle}>
                          {fmtInt(funnel.firstTimeConsumers)} of{" "}
                          {fmtInt(funnel.firstTimeBase)} people sampled where an
                          answer was recorded
                        </p>
                      ) : null}
                    </div>
                    {funnel.costPerNtbTrier != null ? (
                      <div>
                        <p className="text-xs font-medium m-0" style={metaStyle}>
                          Cost per new consumer
                        </p>
                        <p className="text-sm font-bold m-0 mt-0.5">
                          {fmtMoney(funnel.costPerNtbTrier)}
                        </p>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {skuItems.length > 0 ? (
          <div className={hasFunnel ? "lg:col-span-7" : "lg:col-span-12"}>
            <p className="text-xs m-0 mb-2" style={metaStyle}>
              {skuGroupsExplained(skuItems)}
              {skuItems.some(soldNotByProduct) || soldOutsideSkus
                ? " Sold counts only the units recorded for that product. Where a recap gave one sales total for several products, conversion takes a share of it, based on the product’s samples."
                : ""}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              <button
                data-print-keep
                type="button"
                onClick={() => setActiveQuad("all")}
                className="px-2 py-0.5 rounded-full text-xs font-semibold cursor-pointer transition"
                style={
                  activeQuad === "all"
                    ? {
                        background: "var(--spark-text)",
                        color: "var(--spark-surface)",
                        border: "1px solid var(--spark-text)",
                      }
                    : {
                        background: "transparent",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }
                }
              >
                All SKUs ({skuItems.length})
              </button>
              {Object.entries(QUADRANT_META).map(([key, info]) => {
                const count = skuItems.filter((i) => i.quadrant === key).length;
                if (count === 0) return null;
                const active = activeQuad === key;
                return (
                  <button
                    data-print-keep
                    key={key}
                    type="button"
                    onClick={() => setActiveQuad(active ? "all" : key)}
                    className="px-2 py-0.5 rounded-full text-xs font-semibold cursor-pointer transition"
                    style={{
                      background: active ? info.bg : "transparent",
                      color: info.color,
                      border: `1px solid ${active ? info.color : "var(--spark-border)"}`,
                    }}
                    title={skuGroupsExplained([{ quadrant: key }])}
                  >
                    {info.label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))]">
              {visibleSkus.slice(0, 8).map((sku) => {
                const qInfo =
                  QUADRANT_META[sku.quadrant] ?? QUADRANT_META.slow_mover;
                const scorecardHref = `/reports/sku-scorecard?sku=${encodeURIComponent(sku.productName)}`;
                return (
                  <div
                    key={sku.productId}
                    className="group/row min-w-0 rounded-xl px-3 py-2.5 flex flex-col justify-between gap-2"
                    style={{
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                      background: "var(--spark-surface)",
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
                      <div className="min-w-0 flex-1 basis-40">
                        <Link
                          to={scorecardHref}
                          className="block text-xs font-semibold break-words no-underline hover:underline"
                          style={{ color: "var(--spark-text)" }}
                          title={`Inspect ${sku.productName} in Flavor & SKU Scorecard`}
                        >
                          {sku.productName}
                        </Link>
                        <p className="text-xs mt-0.5 m-0 tab-num" style={metaStyle}>
                          {skuFigures(sku)}
                        </p>
                      </div>
                      <span
                        className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: qInfo.bg, color: qInfo.color }}
                      >
                        {qInfo.one}
                      </span>
                    </div>
                    <div
                      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5"
                      style={hairlineBorder}
                    >
                      <RowRevealAction label={sku.productName}>
                        <CanEdit>
                        <button
                          type="button"
                          onClick={() =>
                            useBuyerPackStore.getState().openBuyerPack({
                              tenantId: tenantId ?? undefined,
                              startDate,
                              endDate,
                              skuFocus: [sku.productName],
                            })
                          }
                          className="spark-btn-ghost !py-0.5 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          title={`Build a SKU-focused buyer pack for ${sku.productName}`}
                        >
                          <Briefcase size={11} aria-hidden />
                          <span>Build SKU buyer pack</span>
                        </button>
                        </CanEdit>
                      </RowRevealAction>
                      <Link
                        to={scorecardHref}
                        className="ml-auto inline-flex items-center gap-0.5 text-xs font-medium no-underline hover:underline whitespace-nowrap"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <span>Scorecard</span>
                        <ArrowUpRight size={12} aria-hidden />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {((funnel.topNtbRetailers?.length ?? 0) > 0 ||
        skuItems.some((s) => s.firstTimePct != null)) ? (
        <div
          className="mt-4 rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-2 md:has-[>:only-child]:grid-cols-1 gap-3"
          style={{
            background: "var(--spark-surface-2)",
          }}
        >
          {(funnel.topNtbRetailers?.length ?? 0) > 0 ? (
            <div className="space-y-1.5">
              <p
                className="text-xs font-semibold m-0"
                style={metaStyle}
              >
                Top new-to-brand retailers
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(funnel.topNtbRetailers ?? []).slice(0, 4).map((r) =>
                  onCrossFilterChain ? (
                    <button
                      data-print-keep
                      key={r.retailer}
                      type="button"
                      onClick={() => onCrossFilterChain(r.retailer)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium tab-num cursor-pointer transition hover:opacity-85"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                      title={`Filter Program Report to ${r.retailer}`}
                    >
                      <span className="font-semibold">{r.retailer}</span>
                      <span style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}>
                        {r.ntbSharePct.toFixed(0)}% new
                      </span>
                      <span style={metaStyle}>
                        ({fmtInt(r.firstTimeConsumers)} of {fmtInt(r.sampledBase)})
                      </span>
                    </button>
                  ) : (
                    <span
                      key={r.retailer}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium tab-num"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <span className="font-semibold">{r.retailer}</span>
                      <span style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}>
                        {r.ntbSharePct.toFixed(0)}% new
                      </span>
                      <span style={metaStyle}>
                        ({fmtInt(r.firstTimeConsumers)} of {fmtInt(r.sampledBase)})
                      </span>
                    </span>
                  ),
                )}
              </div>
            </div>
          ) : null}

          {skuItems.some((s) => s.firstTimePct != null) ? (
            <div className="space-y-1.5">
              <p
                className="text-xs font-semibold m-0"
                style={metaStyle}
              >
                Top new-to-brand SKUs
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[...skuItems]
                  .filter((s) => s.firstTimePct != null)
                  .sort(
                    (a, b) =>
                      (b.firstTimePct ?? 0) - (a.firstTimePct ?? 0) ||
                      b.samplesCount - a.samplesCount,
                  )
                  .slice(0, 4)
                  .map((s) => (
                    <Link
                      key={s.productId}
                      to={`/reports/sku-scorecard?sku=${encodeURIComponent(s.productName)}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium tab-num no-underline transition hover:opacity-85"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                      title={`Inspect ${s.productName} in Flavor & SKU Scorecard`}
                    >
                      <span className="font-semibold">{s.productName}</span>
                      <span style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}>
                        {s.firstTimePct!.toFixed(0)}% new
                      </span>
                    </Link>
                  ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

// ── 3. Store Action Matrix (Shelf Readiness × Demo Conversion) ──────────────

const ACTION_BUCKETS = [
  {
    key: "scale_rebook",
    label: "Rebook",
    tone: "var(--spark-ok-ink)",
    bg: "var(--spark-ok-bg)",
  },
  {
    key: "restock_first",
    label: "Restock first",
    tone: "var(--spark-flag-ink)",
    bg: "var(--spark-danger-bg)",
  },
  {
    key: "fix_placement_price",
    label: "Fix placement / price",
    tone: "var(--spark-text)",
    bg: INK_TINT,
  },
  {
    key: "deprioritize",
    label: "Pause",
    tone: "var(--spark-text-secondary)",
    bg: "var(--spark-surface-2)",
  },
  {
    key: "needs_data",
    label: "Needs more data",
    tone: "var(--spark-text-meta)",
    bg: "transparent",
  },
] as const;

/** A store is never fully in stock and out of stock in the same line. */
const inStockText = (inStockPct: number, shortVisits: number): string => {
  if (shortVisits === 0) return `${inStockPct.toFixed(0)}%`;
  const visits = `${shortVisits} ${shortVisits === 1 ? "visit" : "visits"}`;
  return inStockPct >= 100
    ? `Empty spot at ${visits}`
    : `${Math.min(99, Math.round(inStockPct))}%, out or an empty spot at ${visits}`;
};

export const StoreActionMatrixPanel: React.FC<{
  data: InsightsData["storeActionMatrix"];
  tenantId: string;
  startDate?: string;
  endDate?: string;
  onCrossFilterChain?: (chain: string) => void;
}> = ({ data, tenantId, startDate, endDate, onCrossFilterChain }) => {
  const [selectedBucket, setSelectedBucket] = useState<string>("all");
  const viewOnly = useViewOnly();
  const rows = data.rows ?? [];
  if (rows.length === 0) return null;

  // The list arrives best sellers first within each action.
  const rebook = rows.filter((r) => r.bucket === "scale_rebook").slice(0, 15);
  const rebookVisits = rebook.reduce((n, r) => n + r.visitsCount, 0);
  const rebookUnits = rebook.reduce((n, r) => n + r.unitsSold, 0);
  // Branches of one chain share a name, so number the repeats to keep each one.
  const seenRebook = new Map<string, number>();
  const rebookStores = rebook.map((r) => {
    const base = [r.storeName, r.state].filter(Boolean).join(", ");
    const nth = (seenRebook.get(base) ?? 0) + 1;
    seenRebook.set(base, nth);
    return { label: nth > 1 ? `${base} (${nth})` : base, storeKey: r.storeKey };
  });

  const counts: Record<string, number> = {
    scale_rebook: data.scaleCount,
    restock_first: data.restockCount,
    fix_placement_price: data.fixPlacementCount,
    deprioritize: data.deprioritizeCount,
    needs_data: data.needsDataCount,
  };

  const visible =
    selectedBucket === "all"
      ? rows.slice(0, 12)
      : rows.filter((r) => r.bucket === selectedBucket).slice(0, 16);

  return (
    <section
      aria-label="Store action matrix"
      className="pt-5"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="spark-section-title">
            What to do at each store
          </h2>
          <p className="spark-section-note">
            {data.totalStores} store{data.totalStores === 1 ? "" : "s"} sorted by
            conversion and shelf stock. A store needs 30 samples before it gets
            a recommendation
            {data.medianConversionPct != null
              ? ` (${data.medianConversionPct.toFixed(1)}% median conversion)`
              : ""}
            .
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <button
          data-print-keep
          type="button"
          onClick={() => setSelectedBucket("all")}
          className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition tab-num"
          style={
            selectedBucket === "all"
              ? {
                  background: "var(--spark-text)",
                  color: "var(--spark-surface)",
                  border: "1px solid var(--spark-text)",
                }
              : {
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }
          }
        >
          All ({data.totalStores})
        </button>
        {ACTION_BUCKETS.map((b) => {
          const n = counts[b.key] ?? 0;
          const active = selectedBucket === b.key;
          return (
            <button
              data-print-keep
              key={b.key}
              type="button"
              onClick={() => setSelectedBucket(active ? "all" : b.key)}
              className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition tab-num"
              style={{
                background: active ? b.bg : "transparent",
                color: b.tone,
                border: `1px solid ${active ? b.tone : "var(--spark-border)"}`,
              }}
            >
              {b.label} ({n})
            </button>
          );
        })}
      </div>

      {rebook.length > 0 ? (
        <div className="mb-4 print:hidden space-y-1.5">
          <CanEdit>
          <RebookTopStoresBar
            storeNames={rebookStores.map((r) => r.label)}
            storeKeys={storeKeysByLabel(rebookStores)}
            noun="stores worth rebooking"
          />
          </CanEdit>
          {rebookVisits > 0 ? (
            <p className="text-xs m-0" style={metaStyle}>
              {viewOnly ? (
                <>
                  <span className="font-semibold text-spark-text">Stores worth rebooking:</span>{" "}
                  {rebookStores.map((r) => r.label).join(" · ")}.{" "}
                </>
              ) : null}
              {rebookStores.length === 1 ? "This store" : "These stores"} averaged {(rebookUnits / rebookVisits).toFixed(1)} units
              sold per demo over {rebookVisits.toLocaleString("en-US")} demo
              {rebookVisits === 1 ? "" : "s"} in this period.
            </p>
          ) : null}
        </div>
      ) : null}

      <StoreConversionScatter rows={rows} median={data.medianConversionPct} />

      <ScrollTable className="-mx-1 px-1">
        <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr
              style={{
                borderBottom: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              <th className="text-left font-medium py-2 pr-3 min-w-56">Store</th>
              <th className="text-left font-medium py-2 px-2">Action</th>
              <th className="text-right font-medium py-2 px-2">Samples</th>
              <th className="text-right font-medium py-2 px-2">Sold</th>
              <th className="text-right font-medium py-2 px-2">Conversion</th>
              <th className="text-right font-medium py-2 px-2">In-stock</th>
              <th className="text-right font-medium py-2 px-2">Facings</th>
              <th className="text-right font-medium py-2 pl-2">Buyer pack</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row, idx) => {
              const bucketInfo =
                ACTION_BUCKETS.find((b) => b.key === row.bucket) ??
                ACTION_BUCKETS[2];
              const banner =
                row.chain || extractRetailerBannerName(row.storeName);
              return (
                <tr
                  key={row.storeKey || `${row.storeName}-${idx}`}
                  style={idx > 0 ? hairlineBorder : undefined}
                >
                  <td className="py-2.5 pr-3 max-w-[260px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        data-print-keep
                        type="button"
                        onClick={() =>
                          useStoreSheetStore.getState().openStoreSheet({
                            storeName: row.storeName,
                            fallbackTitle: row.storeName,
                          })
                        }
                        className="text-left font-semibold hover:underline bg-transparent border-0 p-0 cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {row.storeName}
                      </button>
                      {row.state ? (
                        <span className="text-xs" style={metaStyle}>
                          {row.state}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs mt-0.5 m-0" style={metaStyle}>
                      {onCrossFilterChain && banner ? (
                        <button
                          data-print-keep
                          type="button"
                          onClick={() => onCrossFilterChain(banner)}
                          className="underline decoration-dotted bg-transparent border-0 p-0 mr-1.5 cursor-pointer"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {banner}
                        </button>
                      ) : null}
                      {row.reason}
                    </p>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
                      style={{
                        background: bucketInfo.bg,
                        color: bucketInfo.tone,
                      }}
                    >
                      {bucketInfo.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                    {row.conversionBase.toLocaleString("en-US")}
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                    {row.unitsSold.toLocaleString("en-US")}
                  </td>
                  <td
                    className="py-2.5 px-2 text-right tab-num font-semibold whitespace-nowrap"
                    style={row.bucket === "needs_data" ? metaStyle : undefined}
                  >
                    {row.conversionPct != null
                      ? `${row.conversionPct.toFixed(1)}%`
                      : "—"}
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num">
                    {row.inStockPct != null ? (
                      <span
                        style={{
                          color:
                            row.oosCount > 0
                              ? "var(--spark-orange, #c2410c)"
                              : "var(--spark-text)",
                        }}
                      >
                        {inStockText(row.inStockPct, row.oosCount)}
                      </span>
                    ) : (
                      <span style={metaStyle}>—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                    {row.avgFacings != null ? row.avgFacings.toFixed(1) : "—"}
                  </td>
                  <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                    {banner ? (
                      <CanEdit>
                      <button
                        type="button"
                        onClick={() =>
                          useBuyerPackStore.getState().openBuyerPack({
                            retailer: banner,
                            tenantId,
                            startDate,
                            endDate,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-85"
                        style={{
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text)",
                        }}
                        title={`Build buyer pack for ${banner}`}
                      >
                        <Briefcase size={11} aria-hidden />
                        Buyer pack
                      </button>
                      </CanEdit>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollTable>
    </section>
  );
};

// ── 4. Before/After Shelf Facings Trend & Draggable Photo Divider ───────────

export const ShelfBeforeAfterPanel: React.FC<{
  stores: InsightsData["shelfBeforeAfter"];
}> = ({ stores }) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [splitPct, setSplitPct] = useState(50);

  const active =
    stores && stores.length > 0
      ? stores[Math.min(selectedIdx, stores.length - 1)]
      : null;
  const sparkPoints = useMemo(() => {
    const pts = (active?.timeline ?? []).filter((t) => t.facings != null);
    if (pts.length < 2) return "";
    const maxF = Math.max(1, ...pts.map((p) => p.facings ?? 0));
    const minF = Math.min(0, ...pts.map((p) => p.facings ?? 0));
    const range = Math.max(1, maxF - minF);
    return pts
      .map((p, idx) => {
        const x = 12 + (idx / (pts.length - 1)) * 256;
        const y = 56 - (((p.facings ?? 0) - minF) / range) * 42;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [active]);

  if (!active) return null;
  const timeline = active.timeline ?? [];
  const hasBeforeAfterPhotos = Boolean(
    active.beforePhotoUrl && active.afterPhotoUrl,
  );

  return (
    <section
      aria-label="Before and after shelf facings progress"
      className="pt-5"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="spark-section-title">
            Shelf progress across repeat visits
          </h2>
          <p className="spark-section-note">
            Track facings expansion and drag the divider to compare earliest vs.
            latest shelf execution.
          </p>
        </div>
        {active.facingsDelta != null ? (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tab-num"
            style={
              active.facingsDelta > 0
                ? {
                    background: "var(--spark-ok-bg)",
                    color: "var(--spark-ok-ink)",
                    border: "1px solid var(--spark-ok-border)",
                  }
                : {
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }
            }
          >
            <TrendingUp size={12} aria-hidden />
            {active.facingsDelta > 0
              ? `+${active.facingsDelta}`
              : active.facingsDelta}{" "}
            facings ({active.firstFacings ?? "—"} → {active.latestFacings ?? "—"})
          </span>
        ) : null}
      </div>

      {stores.length > 1 ? (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3"
          role="tablist"
          aria-label="Repeat-visit stores"
        >
          {stores.slice(0, 10).map((s, idx) => {
            const isSel = idx === Math.min(selectedIdx, stores.length - 1);
            return (
              <button
                key={s.storeKey || `${s.storeName}-${idx}`}
                type="button"
                role="tab"
                aria-selected={isSel}
                onClick={() => {
                  setSelectedIdx(idx);
                  setSplitPct(50);
                }}
                className="shrink-0 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition tab-num"
                style={
                  isSel
                    ? {
                        background: "var(--spark-text)",
                        color: "var(--spark-surface)",
                        border: "1px solid var(--spark-text)",
                      }
                    : {
                        background: "var(--spark-surface)",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }
                }
              >
                {s.storeName}
                {s.facingsDelta != null && s.facingsDelta !== 0
                  ? ` (${s.facingsDelta > 0 ? `+${s.facingsDelta}` : s.facingsDelta})`
                  : ` · ${s.visitCount} visits`}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {hasBeforeAfterPhotos ? (
          <div className="lg:col-span-7">
            <div
              className="relative w-full aspect-[4/3] rounded-xl overflow-hidden select-none"
              style={{
                border: "1px solid var(--spark-border)",
                background: "#14160F",
              }}
            >
              <RecapPhotoImg
                displayUrl={active.afterPhotoUrl!}
                rawUrl={active.afterPhotoUrl!}
                width={800}
                fit="contain"
                darkSurface
                alt={`Latest shelf at ${active.storeName} (${active.afterPhotoDate ?? ""})`}
                className="absolute inset-0 w-full h-full"
              />
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <RecapPhotoImg
                  displayUrl={active.beforePhotoUrl!}
                  rawUrl={active.beforePhotoUrl!}
                  width={800}
                  fit="contain"
                  darkSurface
                  alt={`Earlier shelf at ${active.storeName} (${active.beforePhotoDate ?? ""})`}
                  className="w-full h-full"
                />
              </div>
              <div
                aria-hidden
                className="absolute top-0 bottom-0 w-[2px] pointer-events-none"
                style={{
                  left: `${splitPct}%`,
                  background: "#ffffff",
                  boxShadow: "0 0 8px rgba(0,0,0,0.45)",
                }}
              >
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full flex items-center justify-center"
                  style={{
                    background: "#ffffff",
                    color: "#14160F",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
                  }}
                >
                  <MoveHorizontal size={15} />
                </div>
              </div>
              <span
                className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  background: "rgba(20, 22, 15, 0.78)",
                  color: "#ffffff",
                }}
              >
                Before · {fmtShortDate(active.beforePhotoDate)}
              </span>
              <span
                className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  background: "rgba(20, 22, 15, 0.78)",
                  color: "#ffffff",
                }}
              >
                Latest · {fmtShortDate(active.afterPhotoDate)}
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={splitPct}
                aria-label={`Before and after shelf photo comparison slider for ${active.storeName}`}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize m-0"
              />
            </div>
          </div>
        ) : null}

        <div
          className={
            hasBeforeAfterPhotos
              ? "lg:col-span-5 space-y-3"
              : "lg:col-span-12 space-y-3"
          }
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-sm font-semibold m-0">{active.storeName}</p>
              <p className="text-xs m-0 mt-0.5" style={metaStyle}>
                {active.visitCount} visits · {fmtShortDate(active.firstDate)} –{" "}
                {fmtShortDate(active.latestDate)}
              </p>
            </div>
            {active.state ? (
              <span className="text-xs font-medium" style={metaStyle}>
                {active.state}
              </span>
            ) : null}
          </div>

          {sparkPoints ? (
            <div
              className="rounded-xl p-3"
              style={{
                border: "1px solid var(--spark-hairline, var(--spark-border))",
                background: "var(--spark-surface)",
              }}
            >
              <p className="text-xs font-semibold m-0 mb-1" style={metaStyle}>
                Shelf facings trend
              </p>
              <svg
                viewBox="0 0 280 68"
                className="w-full h-16"
                role="img"
                aria-label={`Shelf facings trend for ${active.storeName}`}
              >
                <polyline
                  fill="none"
                  stroke="var(--spark-text)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparkPoints}
                />
              </svg>
            </div>
          ) : null}

          <div className="space-y-1.5">
            {timeline.slice(-5).map((snap) => (
              <div
                key={snap.recapId}
                className="flex items-center justify-between gap-2 text-xs py-1 tab-num"
                style={hairlineBorder}
              >
                <span style={metaStyle}>{fmtShortDate(snap.visitDate)}</span>
                <span className="font-medium">
                  {snap.facings != null ? `${snap.facings} facings` : "Photo logged"}
                </span>
                <span
                  style={{
                    color:
                      snap.inStock === false
                        ? "var(--spark-text)"
                        : snap.inStock === true
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-meta)",
                  }}
                >
                  {snap.inStock === false
                    ? snap.emptySpot
                      ? "Empty spot"
                      : "Not on shelf"
                    : snap.inStock === true
                      ? "In stock"
                      : "—"}
                  {snap.price != null ? ` · ${fmtMoney(snap.price)}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

// ── 5. Shelf Placement, Promo-Tag Lift & Adjacent Shelf Competitors ──────────

const comparesPromo = (promo: InsightsData["shelfPlacementLift"]["promoTag"] | undefined): boolean =>
  (promo?.promoVisits ?? 0) > 0 || (promo?.regularVisits ?? 0) > 0;

const hasShelfPlacement = (data: InsightsData["shelfPlacementLift"] | undefined): boolean =>
  Boolean(data?.placements?.length || data?.adjacentCompetitors?.length) ||
  comparesPromo(data?.promoTag);

export const ShelfPlacementAndPromoLiftPanel: React.FC<{
  data: InsightsData["shelfPlacementLift"];
}> = ({ data }) => {
  const placements = useMemo(() => data?.placements ?? [], [data?.placements]);
  const competitors = useMemo(
    () => data?.adjacentCompetitors ?? [],
    [data?.adjacentCompetitors],
  );
  const maxAvgUnits = useMemo(
    () =>
      Math.max(
        1,
        ...placements.map((p) => p.avgUnitsPerDemo ?? 0),
      ),
    [placements],
  );

  const promo = data?.promoTag;
  const hasPromoComparison = comparesPromo(promo);

  if (!hasShelfPlacement(data)) return null;

  return (
    <section
      aria-label="Shelf placement and promo-tag conversion lift"
      className="pt-5 space-y-4"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="spark-section-title">
            Shelf placement &amp; promo-tag conversion lift
          </h2>
          <p className="spark-section-note">
            Units sold per demo and conversion across {data.auditedVisits} audited
            shelf visit{data.auditedVisits === 1 ? "" : "s"}.
          </p>
        </div>
        {data.secondaryDisplayMultiplier != null &&
        data.secondaryDisplayMultiplier > 1.05 ? (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tab-num"
            style={{
              background: "var(--spark-ok-bg)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border)",
            }}
          >
            <TrendingUp size={12} aria-hidden />
            {data.secondaryDisplayMultiplier.toFixed(2)}x on cooler / endcap
          </span>
        ) : null}
      </div>

      {placements.length > 0 ? (
        <div className="space-y-2.5">
          {placements.map((row) => {
            const avgU = row.avgUnitsPerDemo ?? 0;
            const widthPct = Math.max(6, Math.round((avgU / maxAvgUnits) * 100));
            const isSecondary =
              row.level === "cooler" || row.level === "endcap";
            return (
              <div key={row.level} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-semibold break-words"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {row.label}
                    </span>
                    <span className="text-xs tab-num" style={metaStyle}>
                      {countOf(row.visits, "visit")}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 tab-num shrink-0">
                    <span className="font-bold" style={{ color: "var(--spark-text)" }}>
                      {avgU.toFixed(1)} units/demo
                    </span>
                    {row.conversionPct != null ? (
                      <span style={metaStyle}>
                        {row.conversionPct.toFixed(1)}% conv
                      </span>
                    ) : null}
                    {row.liftVsAislePct != null &&
                    Math.abs(row.liftVsAislePct) >= 3 ? (
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            row.liftVsAislePct > 0
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {row.liftVsAislePct > 0
                          ? `+${row.liftVsAislePct.toFixed(0)}%`
                          : `${row.liftVsAislePct.toFixed(0)}%`}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div
                  className="h-2.5 rounded-full overflow-hidden"
                  style={{ background: "var(--spark-surface-2)" }}
                >
                  <div
                    className="h-full rounded-full transition-[width,background-color,opacity]"
                    style={{
                      width: `${widthPct}%`,
                      background: isSecondary
                        ? "var(--spark-lime)"
                        : "var(--spark-text)",
                      opacity: isSecondary ? 1 : 0.78,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {hasPromoComparison && promo ? (
        <div
          className="grid grid-cols-2 gap-3 pt-3 tab-num"
          style={hairlineBorder}
        >
          <div>
            <p className="text-xs font-medium m-0" style={metaStyle}>
              Promo tag visible ({promo.promoVisits} visits)
            </p>
            <p className="text-base font-bold m-0 mt-0.5">
              {promo.promoAvgUnits != null
                ? `${promo.promoAvgUnits.toFixed(1)} units/demo`
                : "—"}
            </p>
            <p className="text-xs m-0 mt-0.5" style={metaStyle}>
              {promo.promoConversionPct != null
                ? `${promo.promoConversionPct.toFixed(1)}% conversion`
                : "Shelf promo active"}
              {promo.unitsMultiplier != null && promo.unitsMultiplier > 1
                ? ` · ${promo.unitsMultiplier.toFixed(2)}x lift`
                : ""}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium m-0" style={metaStyle}>
              Everyday shelf price ({promo.regularVisits} visits)
            </p>
            <p className="text-base font-bold m-0 mt-0.5">
              {promo.regularAvgUnits != null
                ? `${promo.regularAvgUnits.toFixed(1)} units/demo`
                : "—"}
            </p>
            <p className="text-xs m-0 mt-0.5" style={metaStyle}>
              {promo.regularConversionPct != null
                ? `${promo.regularConversionPct.toFixed(1)}% conversion`
                : "Standard tag"}
              {promo.conversionDeltaPts != null &&
              Math.abs(promo.conversionDeltaPts) >= 0.5
                ? ` (${promo.conversionDeltaPts > 0 ? `+${promo.conversionDeltaPts.toFixed(1)}` : promo.conversionDeltaPts.toFixed(1)} pts w/ promo)`
                : ""}
            </p>
          </div>
        </div>
      ) : null}

      {competitors.length > 0 ? (
        <div className="pt-3 space-y-2" style={hairlineBorder}>
          <p className="text-xs font-semibold m-0" style={metaStyle}>
            Adjacent shelf neighbors (% of audited shelves)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {competitors.slice(0, 8).map((comp) => (
              <span
                key={comp.brand}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium tab-num"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                  color: "var(--spark-text)",
                }}
              >
                <span>{comp.brand}</span>
                <span style={metaStyle}>{comp.sharePct.toFixed(0)}%</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
};

// ── 6. Price-Point Elasticity Curve ─────────────────────────────────────────

/** A price seen on fewer visits than this is not compared with another. */
const MIN_PRICE_VISITS = 10;
const enoughVisits = (tier: { readonly visits: number }) => tier.visits >= MIN_PRICE_VISITS;

export const PriceElasticityPanel: React.FC<{
  data: InsightsData["priceElasticity"];
}> = ({ data }) => {
  const tiers = useMemo(() => data?.tiers ?? [], [data?.tiers]);
  const maxUnits = useMemo(
    () => Math.max(1, ...tiers.map((t) => t.avgUnitsPerDemo ?? 0)),
    [tiers],
  );

  if (tiers.length === 0) return null;
  /** The price each multiplier is measured against. */
  const topTier = tiers[tiers.length - 1];

  return (
    <section
      aria-label="Price-point elasticity curve"
      className="pt-5 space-y-4"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="spark-section-title">Price-point elasticity curve</h2>
          <p className="spark-section-note">
            Demo sales velocity across {data.totalPricedVisits} priced activation
            {data.totalPricedVisits === 1 ? "" : "s"}
            {data.referencePrice != null
              ? ` (${data.referenceSource === "target_msrp" ? `${fmtMoney(data.referencePrice)} target MSRP` : `${fmtMoney(data.referencePrice)} median`})`
              : ""}
            .
          </p>
        </div>
        {data.promoVsPremiumMultiplier != null &&
        data.promoVsPremiumMultiplier > 1.05 &&
        enoughVisits(tiers[0]) &&
        enoughVisits(topTier) ? (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tab-num"
            style={{
              background: "var(--spark-ok-bg)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border)",
            }}
          >
            {data.promoVsPremiumMultiplier.toFixed(2)}x promo volume multiplier
          </span>
        ) : null}
      </div>

      <div className="space-y-3">
        {tiers.map((tier) => {
          const avgU = tier.avgUnitsPerDemo ?? 0;
          const widthPct = Math.max(8, Math.round((avgU / maxUnits) * 100));
          const isOptimal =
            data.optimalTierLabel != null &&
            tier.label === data.optimalTierLabel;
          return (
            <div key={tier.tierKey} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="font-semibold break-words"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {tier.label}
                  </span>
                  <span className="text-xs tab-num" style={metaStyle}>
                    {countOf(tier.visits, "visit")}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 tab-num shrink-0">
                  <span className="font-bold" style={{ color: "var(--spark-text)" }}>
                    {avgU.toFixed(1)} units/demo
                  </span>
                  {tier.conversionPct != null ? (
                    <span style={metaStyle}>
                      {tier.conversionPct.toFixed(1)}% conv
                    </span>
                  ) : null}
                  {tier.volumeMultiplier != null &&
                  tiers.length >= 2 &&
                  enoughVisits(tier) &&
                  enoughVisits(topTier) ? (
                    <span
                      className="font-semibold"
                      style={{
                        color:
                          tier.volumeMultiplier > 1.05
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text-meta)",
                      }}
                    >
                      {tier.volumeMultiplier.toFixed(2)}x
                    </span>
                  ) : null}
                </div>
              </div>
              <div
                className="h-2.5 rounded-full overflow-hidden"
                style={{ background: "var(--spark-surface-2)" }}
              >
                <div
                  className="h-full rounded-full transition-[width,background-color,opacity]"
                  style={{
                    width: `${widthPct}%`,
                    background: isOptimal
                      ? "var(--spark-lime)"
                      : "var(--spark-text)",
                    opacity: isOptimal ? 1 : 0.78,
                  }}
                />
              </div>
              <p className="text-xs m-0 tab-num" style={metaStyle}>
                Avg observed price {fmtMoney(tier.avgPrice)} · {fmtInt(tier.unitsSold)}{" "}
                total units sold
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};

// ── 7. Pre / During / Post-Demo POS Halo Lift Curve ─────────────────────────

export const PosHaloLiftPanel: React.FC<{
  data: InsightsData["posHaloCurve"];
}> = ({ data }) => {
  const points = useMemo(() => data?.points ?? [], [data?.points]);
  const maxVal = useMemo(
    () =>
      Math.max(
        1,
        ...points.map((p) =>
          Math.max(p.avgRegisterUnits ?? 0, p.avgBaselineUnits ?? 0),
        ),
      ),
    [points],
  );

  if (!data || data.matchedStores === 0 || points.length === 0) return null;

  return (
    <section
      aria-label="Pre during and post-demo POS halo lift curve"
      className="pt-5 space-y-4"
      style={hairlineBorder}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="spark-section-title">
            Pre / during / post-demo POS halo lift
          </h2>
          <p className="spark-section-note">
            Weekly store register units aligned around activation week across{" "}
            {data.matchedStores} POS-matched store
            {data.matchedStores === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap tab-num">
          {data.duringDemoLiftPct != null ? (
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              Demo wk:{" "}
              {data.duringDemoLiftPct > 0
                ? `+${data.duringDemoLiftPct.toFixed(0)}%`
                : `${data.duringDemoLiftPct.toFixed(0)}%`}
            </span>
          ) : null}
          {data.postDemoHaloPct != null ? (
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
              style={
                data.postDemoHaloPct > 0
                  ? {
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }
                  : {
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }
              }
            >
              Post-demo halo:{" "}
              {data.postDemoHaloPct > 0
                ? `+${data.postDemoHaloPct.toFixed(0)}%`
                : `${data.postDemoHaloPct.toFixed(0)}%`}
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2 items-end pt-2">
        {points.map((pt) => {
          const reg = pt.avgRegisterUnits ?? 0;
          const hasData = pt.storeWeeks > 0 && pt.avgRegisterUnits != null;
          const barHeight = hasData ? Math.max(10, Math.round((reg / maxVal) * 88)) : 4;
          const isDemoWeek = pt.offsetWeeks === 0;
          const isPost = pt.offsetWeeks > 0;
          return (
            <div
              key={pt.offsetWeeks}
              className="flex flex-col items-center gap-1.5 text-center min-w-0"
            >
              <span
                className="text-xs font-semibold tab-num"
                style={{
                  color: hasData ? "var(--spark-text)" : "var(--spark-text-meta)",
                }}
              >
                {hasData ? reg.toFixed(0) : "—"}
              </span>
              <div
                className="w-full flex items-end justify-center"
                style={{ height: 92 }}
              >
                <div
                  className="w-full max-w-[38px] rounded-t-md transition-[height,background-color]"
                  style={{
                    height: barHeight,
                    background: !hasData
                      ? "var(--spark-surface-2)"
                      : isDemoWeek
                        ? "var(--spark-lime)"
                        : isPost
                          ? "var(--spark-text)"
                          : "rgba(var(--spark-ink-rgb, 20, 22, 15), 0.32)",
                    border: isDemoWeek
                      ? "1px solid var(--spark-ok-border, #84a832)"
                      : "none",
                  }}
                  title={
                    hasData
                      ? `${pt.label}: ${reg.toFixed(1)} avg register units (${pt.storeWeeks} store-wk${pt.storeWeeks === 1 ? "" : "s"})`
                      : `${pt.label}: no POS rows`
                  }
                />
              </div>
              <div>
                <p
                  className="text-xs font-semibold m-0 whitespace-nowrap"
                  style={{
                    color: isDemoWeek
                      ? "var(--spark-text)"
                      : "var(--spark-text-secondary)",
                  }}
                >
                  {pt.label}
                </p>
                <p
                  className="text-xs m-0 tab-num"
                  style={{
                    color:
                      pt.liftPct != null && pt.liftPct > 0
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text-meta)",
                  }}
                >
                  {pt.liftPct != null
                    ? `${pt.liftPct > 0 ? `+${pt.liftPct.toFixed(0)}%` : `${pt.liftPct.toFixed(0)}%`}`
                    : " "}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

// ── Relay-connected Band wrapper (single cached query across report lenses) ─

const ProgramInsightsBandInner: React.FC<{
  tenantId: string;
  startDate?: string;
  endDate?: string;
  states?: string[];
  chains?: string[];
  periodLabel: string;
  band: "stores" | "shelf" | "funnel_only";
  onCrossFilterChain?: (chain: string) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  states,
  chains,
  periodLabel,
  band,
  onCrossFilterChain,
}) => {
  const data = useLazyLoadQuery<InsightsQueryType>(
    ProgramDashboardInsightsQuery,
    {
      tenantId,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      states: states && states.length > 0 ? states : null,
      chains: chains && chains.length > 0 ? chains : null,
    },
    { fetchPolicy: "store-and-network" },
  );
  const insights = data.tenantProgramDashboardInsights;
  if (!insights) return null;

  if (band === "funnel_only") {
    return (
      <FunnelAndSkuQuadrantPanel
        funnel={insights.funnel}
        skuQuadrant={insights.skuQuadrant}
        periodLabel={periodLabel}
        tenantId={tenantId}
        startDate={startDate}
        endDate={endDate}
        onCrossFilterChain={onCrossFilterChain}
      />
    );
  }

  if (band === "stores") {
    return (
      <div className="space-y-6 mt-5">
        <PosHaloLiftPanel data={insights.posHaloCurve} />
        <StoreActionMatrixPanel
          data={insights.storeActionMatrix}
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          onCrossFilterChain={onCrossFilterChain}
        />
      </div>
    );
  }

  const { msrpDispersion, priceElasticity, shelfPlacementLift, visionTelemetry } = insights;
  if (
    !msrpDispersion?.chains?.length &&
    !priceElasticity?.tiers?.length &&
    !hasShelfPlacement(shelfPlacementLift) &&
    !visionTelemetry?.taggedPhotoCount &&
    !insights.shelfBeforeAfter?.length
  ) {
    return null;
  }

  return (
    <div className="space-y-6 mt-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 has-[>:only-child]:lg:grid-cols-1">
        <MsrpDispersionPanel
          data={insights.msrpDispersion}
          periodLabel={periodLabel}
          onCrossFilterChain={onCrossFilterChain}
        />
        <PriceElasticityPanel data={insights.priceElasticity} />
      </div>
      <ShelfPlacementAndPromoLiftPanel data={insights.shelfPlacementLift} />
      <VisionTelemetryPanel data={insights.visionTelemetry} />
      <ShelfBeforeAfterPanel stores={insights.shelfBeforeAfter} />
    </div>
  );
};

// ── 7. Photo Vision Telemetry (RecapPhotoTag setting, crowd & SKU checks) ──

export const VisionTelemetryPanel: React.FC<{
  data: InsightsData["visionTelemetry"];
}> = ({ data }) => {
  if (!data || data.taggedPhotoCount <= 0) return null;
  const settings = data.settingLift ?? [];
  const crowds = data.crowdSizeBreakdown ?? [];
  const issues = data.issueCounts;
  const totalIssues =
    (issues?.blurry ?? 0) +
    (issues?.dark ?? 0) +
    (issues?.overexposed ?? 0) +
    (issues?.obstructed ?? 0) +
    (issues?.lowResolution ?? 0);

  return (
    <section
      className="pt-5 space-y-4"
      style={hairlineBorder}
      aria-label="Photo vision insights"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="spark-section-title">
            Setup placement, crowd energy &amp; SKU visual verification
          </h2>
          <p className="spark-section-note">
            Computed from {fmtInt(data.taggedPhotoCount)} AI-tagged approved field photos
            {data.avgQualityScore != null ? ` · ${data.avgQualityScore.toFixed(0)}/100 avg photo quality` : ""}
            {data.skuVisualMatchRatePct != null && data.skuEvaluatedRecaps > 0
              ? ` · ${data.skuVisualMatchRatePct.toFixed(0)}% SKU visual table match (${data.skuMatchedRecaps}/${data.skuEvaluatedRecaps} demos)`
              : ""}
          </p>
        </div>
        {totalIssues > 0 ? (
          <span
            className="text-xs font-medium px-2.5 py-1 rounded-full tab-num"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-secondary)",
            }}
          >
            {fmtInt(totalIssues)} photo quality flag{totalIssues === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {settings.length > 0 ? (
          <div
            className="rounded-lg p-3.5 space-y-2.5"
            style={{
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              background: "var(--spark-surface)",
            }}
          >
            <p className="text-xs font-semibold m-0" style={metaStyle}>
              Velocity by display setting
            </p>
            <div className="space-y-2">
              {settings.map((row) => (
                <div
                  key={row.setting}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                      {row.label}
                    </span>
                    <span className="ml-2 text-xs tab-num" style={metaStyle}>
                      {fmtInt(row.demosCount)} demo{row.demosCount === 1 ? "" : "s"} · {fmtInt(row.photoCount)} photos
                    </span>
                  </div>
                  <div className="shrink-0 text-right tab-num font-semibold" style={{ color: "var(--spark-text)" }}>
                    {row.avgUnitsPerDemo != null ? `${row.avgUnitsPerDemo.toFixed(1)} u/demo` : "—"}
                    {row.conversionPct != null ? (
                      <span className="ml-2 text-xs font-normal" style={metaStyle}>
                        {row.conversionPct.toFixed(1)}% conv
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {crowds.length > 0 ? (
          <div
            className="rounded-lg p-3.5 space-y-2.5"
            style={{
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              background: "var(--spark-surface)",
            }}
          >
            <p className="text-xs font-semibold m-0" style={metaStyle}>
              Crowd energy vs conversion
            </p>
            <div className="space-y-2">
              {crowds.map((row) => (
                <div
                  key={row.bucket}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                      {row.label}
                    </span>
                    <span className="ml-2 text-xs tab-num" style={metaStyle}>
                      {fmtInt(row.demosCount)} demo{row.demosCount === 1 ? "" : "s"} · {fmtInt(row.photoCount)} photos
                    </span>
                  </div>
                  <div className="shrink-0 text-right tab-num font-semibold" style={{ color: "var(--spark-text)" }}>
                    {row.avgUnitsPerDemo != null ? `${row.avgUnitsPerDemo.toFixed(1)} u/demo` : "—"}
                    {row.conversionPct != null ? (
                      <span className="ml-2 text-xs font-normal" style={metaStyle}>
                        {row.conversionPct.toFixed(1)}% conv
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export const ProgramInsightsBand: React.FC<{
  tenantId: string;
  startDate?: string;
  endDate?: string;
  states?: string[];
  chains?: string[];
  periodLabel: string;
  band: "stores" | "shelf" | "funnel_only";
  onCrossFilterChain?: (chain: string) => void;
}> = (props) => (
  <Suspense
    fallback={
      <div
        aria-busy="true"
        className="mt-5 pt-4 flex items-center gap-2 text-xs"
        style={{ ...hairlineBorder, ...metaStyle }}
      >
        <TrendingUp size={13} strokeWidth={1.65} aria-hidden />
        Loading…
      </div>
    }
  >
    <ProgramInsightsBandInner {...props} />
  </Suspense>
);

const WeeklyUnitsOverlayLoader: React.FC<{
  tenantId: string;
  startDate?: string;
  endDate?: string;
  states?: string[];
  chains?: string[];
  children: (
    weeklyUnits: InsightsData["weeklyUnits"],
  ) => React.ReactNode;
}> = ({ tenantId, startDate, endDate, states, chains, children }) => {
  const data = useLazyLoadQuery<InsightsQueryType>(
    ProgramDashboardInsightsQuery,
    {
      tenantId,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      states: states && states.length > 0 ? states : null,
      chains: chains && chains.length > 0 ? chains : null,
    },
    { fetchPolicy: "store-or-network" },
  );
  return <>{children(data.tenantProgramDashboardInsights?.weeklyUnits ?? [])}</>;
};

export const WeeklyUnitsOverlayBridge: React.FC<{
  tenantId: string;
  startDate?: string;
  endDate?: string;
  states?: string[];
  chains?: string[];
  enabled: boolean;
  children: (
    weeklyUnits: InsightsData["weeklyUnits"],
  ) => React.ReactNode;
}> = ({ enabled, children, ...rest }) => {
  if (!enabled) {
    return <>{children([])}</>;
  }
  return (
    <Suspense fallback={<>{children([])}</>}>
      <WeeklyUnitsOverlayLoader {...rest}>{children}</WeeklyUnitsOverlayLoader>
    </Suspense>
  );
};
