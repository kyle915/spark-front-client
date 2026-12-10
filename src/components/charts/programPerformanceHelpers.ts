export type PerformanceKpiTabKey =
  | "sampled"
  | "sold"
  | "conversion"
  | "activations"
  | "avg";

export type ActivityStageView = "velocity" | "stores" | "states" | "products";
export type SalesStageView = "products" | "retailers";

export interface SkuRetailerSourceItem {
  retailerName: string;
  unitsSold: number;
  samplesCount: number;
  demosCount: number;
  conversionPct?: number | null;
}

export interface SkuSalesSourceItem {
  productId: string;
  productName: string;
  unitsSold: number;
  samplesCount: number;
  conversionPct?: number | null;
  demosCount: number;
  topRetailers: ReadonlyArray<SkuRetailerSourceItem>;
}

export const DEFAULT_VISIBLE_BREAKDOWN_ROWS = 12;
export const UNATTRIBUTED_SOLD_ROW_KEY = "sku-sold-unattributed";
export const UNATTRIBUTED_SOLD_ROW_LABEL =
  "Multi-SKU demos (no per-SKU split)";

export interface SalesBreakdownRow {
  key: string;
  label: string;
  value: number;
  secondary?: number;
  quiet?: boolean;
  sublabel?: string;
}

export interface AggregateSkuSalesOptions {
  /** Units sold on approved recaps in this window that could not be tied to one SKU. */
  unattributedUnitsSold?: number | null;
  /** Optional KPI header band sold total to reconcile any remaining combined-total gap. */
  totalReportedSold?: number | null;
  /** Optional window-level retailer rollup across all approved recaps (including combined-total multi-SKU demos). */
  retailers?: ReadonlyArray<SkuRetailerSourceItem> | null;
}

export interface AggregatedSkuSalesBreakdown {
  byProductSold: SalesBreakdownRow[];
  byRetailerSold: SalesBreakdownRow[];
  byProductConversion: SalesBreakdownRow[];
  byRetailerConversion: SalesBreakdownRow[];
  byProductSampled: SalesBreakdownRow[];
  attributedSold: number;
  unattributedSold: number;
  productSoldTotal: number;
  productSampledTotal: number;
  retailerSoldTotal: number;
  mostlyUnattributed: boolean;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function parseYmdParts(ymd: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (
    !Number.isInteger(y) ||
    mo < 1 ||
    mo > 12 ||
    d < 1 ||
    d > 31
  ) {
    return null;
  }
  const dt = new Date(y, mo - 1, d);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== y ||
    dt.getMonth() !== mo - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return { y, m: mo, d };
}

/**
 * Formats an inclusive YYYY-MM-DD pair as a clean human range without UTC shifts.
 * Examples:
 * - Same month/year:  "Nov 5 – 30, 2026"
 * - Same year:        "Nov 5 – Dec 5, 2026"
 * - Cross-year:       "Dec 28, 2025 – Jan 27, 2026"
 */
export function formatFriendlyDateRange(
  startDate: string,
  endDate: string,
): string {
  const s = parseYmdParts(startDate);
  const e = parseYmdParts(endDate);
  if (!s || !e) {
    return startDate && endDate ? `${startDate} – ${endDate}` : startDate || endDate;
  }
  const sMonth = SHORT_MONTHS[s.m - 1];
  const eMonth = SHORT_MONTHS[e.m - 1];
  if (s.y === e.y && s.m === e.m && s.d === e.d) {
    return `${sMonth} ${s.d}, ${s.y}`;
  }
  if (s.y === e.y && s.m === e.m) {
    return `${sMonth} ${s.d} – ${e.d}, ${s.y}`;
  }
  if (s.y === e.y) {
    return `${sMonth} ${s.d} – ${eMonth} ${e.d}, ${s.y}`;
  }
  return `${sMonth} ${s.d}, ${s.y} – ${eMonth} ${e.d}, ${e.y}`;
}

/**
 * Prevents legend stutters like "Prior (prior 31d)" by normalizing short prior
 * labels into clean chart legend & column labels ("Prior 31d").
 */
export function formatPriorLegendLabel(priorShortLabel: string): string {
  const trimmed = priorShortLabel.trim();
  if (!trimmed) return "Prior period";
  if (/^prior\b/i.test(trimmed)) {
    const rest = trimmed.slice(5).trim();
    return rest ? `Prior ${rest}` : "Prior period";
  }
  return `Prior (${trimmed})`;
}

/**
 * Produces one uniform, concise delta sublabel across all 5 KPI header tabs so
 * adjacent tabs never mix "vs prior 31d" with "vs Oct 5 – Nov 4, 2026".
 */
export function normalizeDeltaSublabel(
  rangeKey: string | undefined,
  fallbackPriorLabel: string,
): string {
  const key = (rangeKey ?? "").trim().toLowerCase();
  if (key === "7d" || key === "7") return "vs prior 7d";
  if (key === "30d" || key === "30") return "vs prior 30d";
  if (key === "90d" || key === "90") return "vs prior 90d";
  if (key === "ytd") return "vs prior YTD";
  const cleaned = fallbackPriorLabel.trim();
  if (!cleaned) return "vs prior period";
  return /^vs\s+/i.test(cleaned) ? cleaned : `vs ${cleaned}`;
}

export function stageHeaderCopy(
  activeKpi: PerformanceKpiTabKey,
  activityView: ActivityStageView,
  salesView: SalesStageView,
  friendlyDates: string,
): { title: string; subtitle: string } {
  if (activeKpi === "sold") {
    return {
      title:
        salesView === "retailers"
          ? "Top retailers by units sold"
          : "Units sold by product",
      subtitle: `${friendlyDates} · Retail & on-premise sell-through from approved recaps`,
    };
  }
  if (activeKpi === "conversion") {
    return {
      title:
        salesView === "retailers"
          ? "Sample-to-sale conversion by retailer"
          : "Sample-to-sale conversion by product",
      subtitle: `${friendlyDates} · Units sold divided by consumers sampled`,
    };
  }
  if (activeKpi === "activations") {
    if (activityView === "stores") {
      return {
        title: "Top stores by events run",
        subtitle: `${friendlyDates} · Approved activations completed — click a store to open its profile`,
      };
    }
    if (activityView === "states") {
      return {
        title: "Events run by state",
        subtitle: `${friendlyDates} · Approved activations completed`,
      };
    }
    return {
      title: "Events run over time",
      subtitle: `${friendlyDates} · Approved activations completed — hover any week to compare`,
    };
  }
  if (activeKpi === "avg") {
    if (activityView === "stores") {
      return {
        title: "Average sampled per event by store",
        subtitle: `${friendlyDates} · Consumers sampled per approved activation — click a store to open its profile`,
      };
    }
    if (activityView === "states") {
      return {
        title: "Average sampled per event by state",
        subtitle: `${friendlyDates} · Consumers sampled per approved activation`,
      };
    }
    return {
      title: "Average sampled per event over time",
      subtitle: `${friendlyDates} · Consumers sampled per approved activation — hover any week to compare`,
    };
  }

  if (activityView === "stores") {
    return {
      title: "Top stores by consumers sampled",
      subtitle: `${friendlyDates} · Ranked across approved recaps — click a store to open its profile`,
    };
  }
  if (activityView === "states") {
    return {
      title: "Consumers sampled by state",
      subtitle: `${friendlyDates} · Geographic reach from approved recaps`,
    };
  }
  if (activityView === "products") {
    return {
      title: "Samples distributed by product",
      subtitle: `${friendlyDates} · Product mix across approved recaps`,
    };
  }
  return {
    title: "Consumers sampled over time",
    subtitle: `${friendlyDates} · Click any metric above to switch the chart, or hover a week to compare`,
  };
}

/**
 * Aggregates SKU scorecard items into ranked Units Sold, Conversion %, and
 * Sampled rows by product and by retailer for `ProgramPerformanceStage`.
 *
 * Returns the full sorted breakdown (no silent 12-SKU truncation) and appends a
 * quiet reconciliation row when multi-SKU demos reported combined totals without
 * a per-SKU split so individual SKUs never claim an inflated 100% share.
 */
export function aggregateSkuSalesBreakdown(
  items: ReadonlyArray<SkuSalesSourceItem>,
  options?: AggregateSkuSalesOptions,
): AggregatedSkuSalesBreakdown {
  const attributedProductSold: SalesBreakdownRow[] = items
    .filter((item) => item.unitsSold > 0 && item.productName.trim().length > 0)
    .map((item) => ({
      key: `sku-sold-${item.productId}`,
      label: item.productName.trim(),
      value: item.unitsSold,
      secondary: item.samplesCount,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const attributedSold = attributedProductSold.reduce(
    (sum, r) => sum + r.value,
    0,
  );
  const explicitUnattributed =
    typeof options?.unattributedUnitsSold === "number" &&
    Number.isFinite(options.unattributedUnitsSold)
      ? Math.max(0, Math.round(options.unattributedUnitsSold))
      : 0;
  const reportedGap =
    typeof options?.totalReportedSold === "number" &&
    Number.isFinite(options.totalReportedSold)
      ? Math.max(0, Math.round(options.totalReportedSold) - attributedSold)
      : 0;
  const unattributedSold = Math.max(explicitUnattributed, reportedGap);
  const productSoldTotal = attributedSold + unattributedSold;
  const mostlyUnattributed =
    unattributedSold > 0 && unattributedSold > attributedSold;

  const byProductSold: SalesBreakdownRow[] =
    unattributedSold > 0
      ? [
          ...attributedProductSold,
          {
            key: UNATTRIBUTED_SOLD_ROW_KEY,
            label: UNATTRIBUTED_SOLD_ROW_LABEL,
            value: unattributedSold,
            quiet: true,
            sublabel: "combined-total recaps",
          },
        ]
      : attributedProductSold;

  const byProductSampled: SalesBreakdownRow[] = items
    .filter(
      (item) => item.samplesCount > 0 && item.productName.trim().length > 0,
    )
    .map((item) => ({
      key: `sku-sampled-${item.productId}`,
      label: item.productName.trim(),
      value: item.samplesCount,
      secondary: item.demosCount,
      sublabel:
        item.demosCount > 0
          ? item.demosCount === 1
            ? "1 demo"
            : `${item.demosCount.toLocaleString("en-US")} demos`
          : undefined,
    }))
    .sort(
      (a, b) =>
        b.value - a.value ||
        (b.secondary ?? 0) - (a.secondary ?? 0) ||
        a.label.localeCompare(b.label),
    );
  const productSampledTotal = byProductSampled.reduce(
    (sum, r) => sum + r.value,
    0,
  );

  const byProductConversion: SalesBreakdownRow[] = items
    .map((item): SalesBreakdownRow | null => {
      const label = item.productName.trim();
      if (!label) return null;
      let rate: number | null = null;
      if (
        typeof item.conversionPct === "number" &&
        Number.isFinite(item.conversionPct)
      ) {
        rate = Math.round(item.conversionPct * 10) / 10;
      } else if (
        item.conversionPct == null &&
        item.unitsSold > 0 &&
        item.samplesCount >= item.unitsSold
      ) {
        rate = Math.round((item.unitsSold / item.samplesCount) * 1000) / 10;
      }
      if (rate === null || rate <= 0) return null;
      const sublabel =
        item.unitsSold === 0 && item.demosCount > 0
          ? item.demosCount === 1
            ? "1 demo"
            : `${item.demosCount.toLocaleString("en-US")} demos`
          : undefined;
      return {
        key: `sku-conv-${item.productId}`,
        label,
        value: rate,
        secondary: item.unitsSold > 0 ? item.unitsSold : item.samplesCount,
        ...(sublabel ? { sublabel } : {}),
      };
    })
    .filter((row): row is SalesBreakdownRow => row !== null)
    .sort(
      (a, b) =>
        b.value - a.value ||
        (b.secondary ?? 0) - (a.secondary ?? 0) ||
        a.label.localeCompare(b.label),
    );

  const retailerMap = new Map<
    string,
    {
      label: string;
      unitsSold: number;
      samplesCount: number;
      explicitConversionPct: number | null;
    }
  >();
  if (options?.retailers && options.retailers.length > 0) {
    for (const r of options.retailers) {
      const clean = r.retailerName.trim();
      if (!clean || ["—", "–", "-", "−"].includes(clean)) continue;
      const norm = clean.toLowerCase();
      const existing = retailerMap.get(norm);
      const explicitConv =
        typeof r.conversionPct === "number" && Number.isFinite(r.conversionPct)
          ? Math.round(r.conversionPct * 10) / 10
          : null;
      if (existing) {
        existing.unitsSold += Math.max(0, r.unitsSold);
        existing.samplesCount += Math.max(0, r.samplesCount);
        existing.explicitConversionPct = null;
      } else {
        retailerMap.set(norm, {
          label: clean,
          unitsSold: Math.max(0, r.unitsSold),
          samplesCount: Math.max(0, r.samplesCount),
          explicitConversionPct: explicitConv,
        });
      }
    }
  } else {
    for (const item of items) {
      for (const r of item.topRetailers) {
        const clean = r.retailerName.trim();
        if (!clean || ["—", "–", "-", "−"].includes(clean)) continue;
        const norm = clean.toLowerCase();
        const existing = retailerMap.get(norm);
        if (existing) {
          existing.unitsSold += Math.max(0, r.unitsSold);
          existing.samplesCount += Math.max(0, r.samplesCount);
        } else {
          retailerMap.set(norm, {
            label: clean,
            unitsSold: Math.max(0, r.unitsSold),
            samplesCount: Math.max(0, r.samplesCount),
            explicitConversionPct: null,
          });
        }
      }
    }
  }

  const retailers = Array.from(retailerMap.entries());

  const byRetailerSold: SalesBreakdownRow[] = retailers
    .filter(([, r]) => r.unitsSold > 0)
    .map(([norm, r]) => ({
      key: `ret-sold-${norm}`,
      label: r.label,
      value: r.unitsSold,
      secondary: r.samplesCount,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const retailerSoldTotal = byRetailerSold.reduce(
    (sum, r) => sum + r.value,
    0,
  );

  const byRetailerConversion: SalesBreakdownRow[] = retailers
    .map(([norm, r]): SalesBreakdownRow | null => {
      let rate: number | null = r.explicitConversionPct;
      if (
        rate === null &&
        r.unitsSold > 0 &&
        r.samplesCount >= r.unitsSold
      ) {
        rate = Math.round((r.unitsSold / r.samplesCount) * 1000) / 10;
      }
      if (rate === null || rate <= 0) return null;
      return {
        key: `ret-conv-${norm}`,
        label: r.label,
        value: rate,
        secondary: r.unitsSold,
      };
    })
    .filter((row): row is SalesBreakdownRow => row !== null)
    .sort(
      (a, b) =>
        b.value - a.value ||
        (b.secondary ?? 0) - (a.secondary ?? 0) ||
        a.label.localeCompare(b.label),
    );

  return {
    byProductSold,
    byRetailerSold,
    byProductConversion,
    byRetailerConversion,
    byProductSampled,
    attributedSold,
    unattributedSold,
    productSoldTotal,
    productSampledTotal,
    retailerSoldTotal,
    mostlyUnattributed,
  };
}

/**
 * Slices named breakdown rows to `defaultLimit` when collapsed while always
 * keeping trailing quiet reconciliation rows visible.
 */
export function sliceBreakdownRowsWithToggle(
  rows: ReadonlyArray<SalesBreakdownRow>,
  showAll: boolean,
  defaultLimit: number = DEFAULT_VISIBLE_BREAKDOWN_ROWS,
): {
  visibleRows: SalesBreakdownRow[];
  totalNamedCount: number;
  hiddenCount: number;
} {
  const named = rows.filter((r) => !r.quiet);
  const context = rows.filter((r) => r.quiet);
  if (showAll || named.length <= defaultLimit) {
    return {
      visibleRows: [...named, ...context],
      totalNamedCount: named.length,
      hiddenCount: 0,
    };
  }
  return {
    visibleRows: [...named.slice(0, defaultLimit), ...context],
    totalNamedCount: named.length,
    hiddenCount: named.length - defaultLimit,
  };
}

/** Plain-English note reconciling combined-total recaps with per-SKU sold rows. */
export function unattributedSoldNoteCopy(args: {
  attributedSold: number;
  unattributedSold: number;
  productSoldTotal: number;
}): string | null {
  const { attributedSold, unattributedSold, productSoldTotal } = args;
  if (unattributedSold <= 0 || productSoldTotal <= 0) return null;
  const pct = ((unattributedSold / productSoldTotal) * 100).toFixed(1);
  if (attributedSold <= 0) {
    return `All ${unattributedSold.toLocaleString("en-US")} units sold came from multi-SKU demos logged as a combined total without a per-SKU split.`;
  }
  return `${unattributedSold.toLocaleString("en-US")} of ${productSoldTotal.toLocaleString("en-US")} units sold (${pct}%) came from combined-total recaps without a per-SKU split; ${attributedSold.toLocaleString("en-US")} were logged per SKU.`;
}

/** Plain-English note explaining sample-share weighting on multi-SKU conversion bars. */
export function unattributedConversionNoteCopy(args: {
  attributedSold: number;
  unattributedSold: number;
  productSoldTotal: number;
}): string | null {
  const { attributedSold, unattributedSold, productSoldTotal } = args;
  if (unattributedSold <= 0 || productSoldTotal <= 0) return null;
  const pct = ((unattributedSold / productSoldTotal) * 100).toFixed(1);
  if (attributedSold <= 0) {
    return `Multi-SKU demos logged ${unattributedSold.toLocaleString("en-US")} units sold as combined event totals; each SKU’s conversion rate weights those activations by its share of samples poured.`;
  }
  return `${unattributedSold.toLocaleString("en-US")} of ${productSoldTotal.toLocaleString("en-US")} units sold (${pct}%) came from multi-SKU demos logged as combined totals; conversion weights those activations by each SKU’s sample share alongside ${attributedSold.toLocaleString("en-US")} per-SKU units.`;
}
