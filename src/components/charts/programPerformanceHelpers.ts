export type PerformanceKpiTabKey =
  | "sampled"
  | "sold"
  | "conversion"
  | "activations"
  | "avg";

export type ActivityStageView = "velocity" | "stores" | "states" | "products";
export type SalesStageView = "products" | "retailers";

export interface SkuSalesSourceItem {
  productId: string;
  productName: string;
  unitsSold: number;
  samplesCount: number;
  conversionPct?: number | null;
  demosCount: number;
  topRetailers: ReadonlyArray<{
    retailerName: string;
    unitsSold: number;
    samplesCount: number;
    demosCount: number;
  }>;
}

export interface SalesBreakdownRow {
  key: string;
  label: string;
  value: number;
  secondary?: number;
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
 * Aggregates SKU scorecard items into ranked Units Sold and Conversion % rows
 * by product and by retailer for the interactive `Units sold` & `Conversion %` tabs.
 */
export function aggregateSkuSalesBreakdown(
  items: ReadonlyArray<SkuSalesSourceItem>,
): {
  byProductSold: SalesBreakdownRow[];
  byRetailerSold: SalesBreakdownRow[];
  byProductConversion: SalesBreakdownRow[];
  byRetailerConversion: SalesBreakdownRow[];
} {
  const byProductSold: SalesBreakdownRow[] = items
    .filter((item) => item.unitsSold > 0 && item.productName.trim().length > 0)
    .map((item) => ({
      key: `sku-sold-${item.productId}`,
      label: item.productName.trim(),
      value: item.unitsSold,
      secondary: item.samplesCount,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, 12);

  const byProductConversion: SalesBreakdownRow[] = items
    .filter(
      (item) =>
        item.samplesCount > 0 &&
        item.unitsSold > 0 &&
        item.productName.trim().length > 0,
    )
    .map((item) => {
      const rate =
        typeof item.conversionPct === "number" &&
        Number.isFinite(item.conversionPct)
          ? Math.round(item.conversionPct * 10) / 10
          : Math.round((item.unitsSold / item.samplesCount) * 1000) / 10;
      return {
        key: `sku-conv-${item.productId}`,
        label: item.productName.trim(),
        value: rate,
        secondary: item.unitsSold,
      };
    })
    .sort((a, b) => b.value - a.value || (b.secondary ?? 0) - (a.secondary ?? 0))
    .slice(0, 12);

  const retailerMap = new Map<
    string,
    { label: string; unitsSold: number; samplesCount: number }
  >();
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
        });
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
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, 12);

  const byRetailerConversion: SalesBreakdownRow[] = retailers
    .filter(([, r]) => r.samplesCount > 0 && r.unitsSold > 0)
    .map(([norm, r]) => ({
      key: `ret-conv-${norm}`,
      label: r.label,
      value: Math.round((r.unitsSold / r.samplesCount) * 1000) / 10,
      secondary: r.unitsSold,
    }))
    .sort((a, b) => b.value - a.value || (b.secondary ?? 0) - (a.secondary ?? 0))
    .slice(0, 12);

  return {
    byProductSold,
    byRetailerSold,
    byProductConversion,
    byRetailerConversion,
  };
}
