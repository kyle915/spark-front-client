import { FROM_SHARED_TOTALS, soldNotByProduct } from "@/lib/resultLabels";

export type SkuScorecardRangeKey = "30" | "90" | "180" | "ytd" | "custom";

export interface SkuScorecardRange {
  startDate: string;
  endDate: string;
  label: string;
}

export interface SkuRetailerPerformanceLike {
  readonly retailerName: string;
  readonly demosCount: number;
  readonly samplesCount: number;
  readonly unitsSold: number;
  readonly unitsPerDemo?: number | null | undefined;
  readonly conversionPct?: number | null | undefined;
}

export interface SkuFeedbackThemeLike {
  readonly category: string;
  readonly label: string;
  readonly sentiment: string;
  readonly mentionCount: number;
  readonly quote?: string | null | undefined;
}

export interface SkuSampleQuoteLike {
  readonly text: string;
  readonly retailerName?: string | null | undefined;
  readonly state?: string | null | undefined;
  readonly eventDate?: string | null | undefined;
}

export interface SkuTrendPointLike {
  readonly weekStart: string;
  readonly demos: number;
  readonly samples: number;
  readonly unitsSold: number;
  readonly conversionPct?: number | null | undefined;
}

export interface SkuScorecardItemLike {
  readonly productId: string;
  readonly productName: string;
  readonly category: string;
  readonly imageUrl?: string | null | undefined;
  readonly demosCount: number;
  readonly samplesCount: number;
  readonly unitsSold: number;
  readonly unitsPerDemo?: number | null | undefined;
  readonly conversionPct?: number | null | undefined;
  readonly firstTimePct?: number | null | undefined;
  readonly themesSource: string;
  readonly priorDemosCount?: number | null | undefined;
  readonly priorSamplesCount?: number | null | undefined;
  readonly priorUnitsSold?: number | null | undefined;
  readonly priorConversionPct?: number | null | undefined;
  readonly weeklyTrend?: readonly SkuTrendPointLike[] | null | undefined;
  readonly topRetailers: readonly SkuRetailerPerformanceLike[];
  readonly feedbackThemes: readonly SkuFeedbackThemeLike[];
  readonly sampleQuotes: readonly SkuSampleQuoteLike[];
}

export type SkuSortKey =
  | "productName"
  | "demosCount"
  | "samplesCount"
  | "unitsSold"
  | "unitsPerDemo"
  | "conversionPct"
  | "firstTimePct";

export type SkuSortDir = "asc" | "desc";

export interface DeckWinners {
  unitsPerDemoMaxId: string | null;
  conversionMaxId: string | null;
  firstTimeMaxId: string | null;
  unitsSoldMaxId: string | null;
}

function ymdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isValidYmd(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export function buildScorecardRange(
  key: SkuScorecardRangeKey,
  customFrom: string,
  customTo: string,
  now: Date = new Date(),
): SkuScorecardRange {
  const end = new Date(now);
  if (key === "custom") {
    if (isValidYmd(customFrom) && isValidYmd(customTo) && customFrom <= customTo) {
      return {
        startDate: customFrom,
        endDate: customTo,
        label: `${customFrom} to ${customTo}`,
      };
    }
    key = "90";
  }
  if (key === "ytd") {
    return {
      startDate: `${now.getFullYear()}-01-01`,
      endDate: ymdLocal(end),
      label: "Year to date",
    };
  }
  const days = Number(key);
  const start = new Date(now);
  start.setDate(start.getDate() - (days - 1));
  return {
    startDate: ymdLocal(start),
    endDate: ymdLocal(end),
    label: `Last ${days} days`,
  };
}

export function pickDefaultComparisonIds(
  items: readonly Pick<SkuScorecardItemLike, "productId">[],
  max = 3,
): string[] {
  if (items.length === 0 || max <= 0) return [];
  return items.slice(0, Math.min(max, items.length)).map((i) => i.productId);
}

export function toggleComparisonSku(
  selectedIds: readonly string[],
  id: string,
  min = 2,
  max = 4,
): string[] {
  const exists = selectedIds.includes(id);
  if (exists) {
    if (selectedIds.length <= min) return [...selectedIds];
    return selectedIds.filter((cur) => cur !== id);
  }
  if (selectedIds.length >= max) {
    return [...selectedIds.slice(1), id];
  }
  return [...selectedIds, id];
}

function uniqueWinnerId<T extends Pick<SkuScorecardItemLike, "productId">>(
  items: readonly T[],
  getter: (item: T) => number | null | undefined,
): string | null {
  const numeric = items
    .map((item) => ({ id: item.productId, val: getter(item) }))
    .filter(
      (entry): entry is { id: string; val: number } =>
        typeof entry.val === "number" && Number.isFinite(entry.val),
    );
  if (numeric.length < 2) return null;
  let maxVal = -Infinity;
  let winnerId: string | null = null;
  let tie = false;
  for (const entry of numeric) {
    if (entry.val > maxVal) {
      maxVal = entry.val;
      winnerId = entry.id;
      tie = false;
    } else if (entry.val === maxVal) {
      tie = true;
    }
  }
  return tie ? null : winnerId;
}

/** Whether any product has a first-time share of its own. Most recaps ask it
 * once for the whole demo, and then there is nothing to show per product. */
export const hasFirstTimeShare = (
  items: ReadonlyArray<Pick<SkuScorecardItemLike, "firstTimePct">>,
): boolean => items.some((i) => i.firstTimePct != null);

export function computeDeckWinners(
  selectedItems: readonly SkuScorecardItemLike[],
): DeckWinners {
  const qualified = selectedItems.filter(
    (s) => (s.demosCount ?? 0) >= 3 || (s.samplesCount ?? 0) >= 30,
  );
  const pool = qualified.length >= 2 ? qualified : selectedItems;
  // Nobody leads on units while one of the counts is not known.
  const unitsKnown = !pool.some(soldNotByProduct);
  return {
    unitsPerDemoMaxId: unitsKnown ? uniqueWinnerId(pool, (i) => i.unitsPerDemo) : null,
    conversionMaxId: uniqueWinnerId(pool, (i) => i.conversionPct),
    firstTimeMaxId: uniqueWinnerId(pool, (i) => i.firstTimePct),
    unitsSoldMaxId: unitsKnown ? uniqueWinnerId(pool, (i) => i.unitsSold) : null,
  };
}

export function sortSkuScorecardItems<T extends SkuScorecardItemLike>(
  items: readonly T[],
  sortKey: SkuSortKey,
  sortDir: SkuSortDir,
): T[] {
  const factor = sortDir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    if (sortKey === "productName") {
      return (
        a.productName.localeCompare(b.productName, "en-US", {
          sensitivity: "base",
        }) * factor
      );
    }
    const va = a[sortKey];
    const vb = b[sortKey];
    const aNull = va === null || va === undefined || !Number.isFinite(va);
    const bNull = vb === null || vb === undefined || !Number.isFinite(vb);
    if (aNull && bNull) return a.productName.localeCompare(b.productName);
    if (aNull) return 1;
    if (bNull) return -1;
    if (va !== vb) return (va - vb) * factor;
    return a.productName.localeCompare(b.productName);
  });
}

export function filterSkuScorecardItems<T extends SkuScorecardItemLike>(
  items: readonly T[],
  rawQuery: string,
): T[] {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [...items];
  return items.filter((item) => {
    const haystack = [
      item.productName,
      item.category,
      ...item.topRetailers.map((r) => r.retailerName),
      ...item.feedbackThemes.map((t) => t.label),
    ]
      .join(" ")
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function csvCellSafe(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  let str = String(val);
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSkuScorecardCsv(
  scorecard: {
    readonly totalSkus: number;
    readonly totalDemos: number;
    readonly totalSamples: number;
    readonly totalUnitsSold: number;
    readonly unattributedUnitsSold?: number;
  },
  items: readonly SkuScorecardItemLike[],
  meta: {
    brandName: string;
    rangeLabel: string;
    startDate: string;
    endDate: string;
    territoryLabel?: string;
  },
): string {
  const lines: string[] = [];
  const row = (...cells: Array<string | number | null | undefined>) => {
    lines.push(cells.map(csvCellSafe).join(","));
  };

  row("Flavor & SKU Scorecard", meta.brandName || "Workspace");
  row("Window", `${meta.rangeLabel} (${meta.startDate} to ${meta.endDate})`);
  if (meta.territoryLabel) {
    row("Territory", meta.territoryLabel);
  }
  row(
    "Totals",
    `${scorecard.totalSkus} SKUs`,
    `${scorecard.totalDemos} demos`,
    `${scorecard.totalSamples} samples`,
    `${scorecard.totalUnitsSold} SKU-attributed units sold`,
    scorecard.unattributedUnitsSold && scorecard.unattributedUnitsSold > 0
      ? `${scorecard.unattributedUnitsSold} unattributed on multi-SKU demos`
      : undefined,
  );
  lines.push("");

  const withFirstTime = hasFirstTimeShare(items);
  row(
    "SKU",
    "Category",
    "Demos",
    "Samples",
    "Units Sold",
    "Units / Demo",
    "Conversion %",
    ...(withFirstTime ? ["First-Time Buyer %"] : []),
    "Top Retailers",
    "Top Feedback Themes",
  );

  for (const item of items) {
    const retailers = item.topRetailers
      .slice(0, 5)
      .map((r) =>
        soldNotByProduct(item) || soldNotByProduct(r)
          ? `${r.retailerName} (${r.demosCount}d)`
          : `${r.retailerName} (${r.unitsSold}u / ${r.demosCount}d)`,
      )
      .join("; ");
    const themes = item.feedbackThemes
      .slice(0, 4)
      .map((t) => `${t.label} [${t.sentiment}, ${t.mentionCount}]`)
      .join("; ");
    row(
      item.productName,
      item.category,
      item.demosCount,
      item.samplesCount,
      soldNotByProduct(item) ? "Not recorded by product" : item.unitsSold,
      item.unitsPerDemo != null && !soldNotByProduct(item)
        ? item.unitsPerDemo.toFixed(1)
        : "",
      item.conversionPct != null ? `${item.conversionPct.toFixed(1)}%` : "",
      ...(withFirstTime
        ? [item.firstTimePct != null ? `${item.firstTimePct.toFixed(1)}%` : ""]
        : []),
      retailers,
      themes,
    );
  }

  return lines.join("\n");
}

export function formatSkuLineReviewBrief(
  items: readonly SkuScorecardItemLike[],
  meta: {
    brandName: string;
    rangeLabel: string;
    startDate: string;
    endDate: string;
    territoryLabel?: string;
  },
): string {
  if (items.length === 0) return "";
  const brand = (meta.brandName || "Brand").trim();
  const scopePart = meta.territoryLabel ? ` · ${meta.territoryLabel}` : "";
  const totalDemos = items.reduce((sum, i) => sum + i.demosCount, 0);
  const totalSamples = items.reduce((sum, i) => sum + i.samplesCount, 0);
  const totalUnits = items.reduce((sum, i) => sum + i.unitsSold, 0);

  const unitsMissing = items.some(soldNotByProduct);
  const lines: string[] = [
    `${brand} — SKU Line-Review Brief (${meta.rangeLabel}: ${meta.startDate} to ${meta.endDate}${scopePart})`,
    `Selected SKUs (${items.length}): ${
      totalUnits === 0 && unitsMissing
        ? ""
        : `${totalUnits.toLocaleString("en-US")} units ${unitsMissing ? "recorded by SKU" : "sold"} across `
    }${totalDemos.toLocaleString("en-US")} demos (${totalSamples.toLocaleString("en-US")} samples).`,
    "",
  ];

  for (const item of items) {
    const upd =
      item.unitsPerDemo != null && Number.isFinite(item.unitsPerDemo)
        ? `${item.unitsPerDemo.toFixed(1)} u/demo`
        : "— u/demo";
    const conv =
      item.conversionPct != null && Number.isFinite(item.conversionPct)
        ? `${item.conversionPct.toFixed(1)}% conv`
        : "— conv";
    const firstTime =
      item.firstTimePct != null && Number.isFinite(item.firstTimePct)
        ? ` · ${item.firstTimePct.toFixed(0)}% first-time`
        : "";
    const catPart = item.category ? ` (${item.category})` : "";
    const ownSales = !soldNotByProduct(item);
    lines.push(
      ownSales
        ? `• ${item.productName}${catPart}: ${upd} · ${conv}${firstTime} · ${item.unitsSold.toLocaleString("en-US")} units / ${item.demosCount.toLocaleString("en-US")} demos`
        : `• ${item.productName}${catPart}: ${conv} ${FROM_SHARED_TOTALS}${firstTime} · ${item.demosCount.toLocaleString("en-US")} demos, units sold not recorded by product`,
    );
    const topDoor = item.topRetailers[0];
    if (topDoor) {
      lines.push(
        `  Top banner: ${topDoor.retailerName} (${ownSales && !soldNotByProduct(topDoor) ? `${topDoor.unitsSold.toLocaleString("en-US")} units across ` : ""}${topDoor.demosCount} demos)`,
      );
    }
    const topTheme =
      item.feedbackThemes.find((t) => t.sentiment.toLowerCase() === "positive") ??
      item.feedbackThemes[0];
    if (topTheme) {
      lines.push(
        `  Shopper signal: ${topTheme.label} (${topTheme.mentionCount} mentions)`,
      );
    }
  }

  return lines.join("\n");
}
