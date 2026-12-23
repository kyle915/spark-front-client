import type { PeriodChange } from "@/lib/periodDelta";
import type { ChannelLens } from "@/store/channelLensStore";

export type PerformanceKpiTabKey =
  | "sampled"
  | "sold"
  | "conversion"
  | "activations"
  | "avg";

export type StageKpiTabKey =
  | PerformanceKpiTabKey
  | "engaged"
  | "samples_per_hour";

export interface TenantChannelSplitData {
  readonly hasMultipleChannels: boolean;
  readonly retailRecaps: number;
  readonly onpremRecaps: number;
  readonly fieldRecaps: number;
  readonly totalRecaps: number;
  readonly totalEvents: number;
  readonly storeEvents: number;
  readonly storeSampled: number;
  readonly storeUnitsSold: number;
  readonly storeConversionBase: number;
  readonly storeConversionPct?: number | null;
  readonly storeDoorsHit: number;
  readonly retailEvents: number;
  readonly retailSampled: number;
  readonly retailUnitsSold: number;
  readonly retailConversionPct?: number | null;
  readonly retailDoorsHit: number;
  readonly onpremEvents: number;
  readonly onpremSampled: number;
  readonly onpremUnitsSold: number;
  readonly onpremConversionPct?: number | null;
  readonly onpremAccountSpend: number;
  readonly onpremAccountsHit: number;
  readonly fieldEvents: number;
  readonly fieldSampled: number;
  readonly fieldPeopleEngaged: number;
  readonly fieldHours: number;
  readonly fieldSamplesPerHour?: number | null;
  readonly fieldAvgPerEvent?: number | null;
  readonly fieldPurchaseIntentPct?: number | null;
  readonly fieldVenuesHit: number;
}

export interface ChannelLensOption {
  readonly key: ChannelLens;
  readonly label: string;
  readonly count: number;
  readonly isSubOption?: boolean;
}

/**
 * Builds the ordered channel pills from `tenantChannelSplit`. A channel is
 * offered when it has approved recaps; its count is its events, the same
 * figure the Events tile prints once the channel is picked.
 * - Primary options: `All`, `In-Store & On-Premise`, `Field Events`.
 * - Store sub-options: `In-Store` & `On-Premise` when the brand runs both.
 * Returns `[]` when the brand only operates a single channel in this window.
 */
export function buildChannelLensOptions(
  split: TenantChannelSplitData | null | undefined,
): ChannelLensOption[] {
  if (!split?.hasMultipleChannels) return [];
  const hasRetail = split.retailRecaps > 0;
  const hasOnprem = split.onpremRecaps > 0;
  const hasField = split.fieldRecaps > 0;
  if (!hasRetail && !hasOnprem && !hasField) return [];

  const options: ChannelLensOption[] = [
    { key: "all", label: "All", count: split.totalEvents },
  ];
  if (hasRetail || hasOnprem) {
    options.push({ key: "store", label: "In-Store & On-Premise", count: split.storeEvents });
  }
  if (hasField) {
    options.push({ key: "field", label: "Field Events", count: split.fieldEvents });
  }
  if (hasRetail && hasOnprem) {
    options.push(
      { key: "retail", label: "In-Store", count: split.retailEvents, isSubOption: true },
      { key: "onprem", label: "On-Premise", count: split.onpremEvents, isSubOption: true },
    );
  }
  return options;
}

export type SalesListView = "products" | "retailers";

/** Where a product or retailer row in the ranked lists leads. */
export function buildSalesRowDrilldownHref(
  view: SalesListView,
  label: string,
  startDate: string,
  endDate: string,
): string | null {
  if (view === "retailers") {
    // The server's own chain name, so the report opens on the stores this row counted.
    const name = label.trim();
    if (!name) return null;
    return `/reports?chain=${encodeURIComponent(name)}&from=${encodeURIComponent(startDate)}&to=${encodeURIComponent(endDate)}`;
  }
  const name = label.trim();
  if (!name) return null;
  return `/reports/sku-scorecard?sku=${encodeURIComponent(name)}`;
}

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
export const UNATTRIBUTED_SOLD_ROW_LABEL = "Not recorded by product";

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

/** What the purchase intent percent is a percent of. */
export const PURCHASE_INTENT_BASE_NOTE =
  "The percent is of people sampled on approved recaps where a purchase intent answer was recorded.";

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

/** Says how many units the product rows leave out. */
export function unattributedSoldNoteCopy(args: {
  attributedSold: number;
  unattributedSold: number;
  productSoldTotal: number;
}): string | null {
  const { attributedSold, unattributedSold, productSoldTotal } = args;
  if (unattributedSold <= 0 || productSoldTotal <= 0) return null;
  const sold = unattributedSold.toLocaleString("en-US");
  return attributedSold <= 0
    ? `All ${sold} units sold were recorded as one total, not by product.`
    : `${sold} of ${productSoldTotal.toLocaleString("en-US")} units sold were recorded as one total, not by product.`;
}

/** Says how units recorded without a product count in each product's rate. */
export function unattributedConversionNoteCopy(args: {
  attributedSold: number;
  unattributedSold: number;
  productSoldTotal: number;
}): string | null {
  const { attributedSold, unattributedSold, productSoldTotal } = args;
  if (unattributedSold <= 0 || productSoldTotal <= 0) return null;
  const sold = unattributedSold.toLocaleString("en-US");
  const of =
    attributedSold <= 0
      ? `All ${sold}`
      : `${sold} of ${productSoldTotal.toLocaleString("en-US")}`;
  return `${of} units sold were recorded as one total, not by product. Each product’s rate includes a share of them, based on its samples.`;
}

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;

function escapeStageCsvCell(
  value: string | number | null | undefined,
): string {
  if (value == null) return "";
  if (typeof value === "number" && !Number.isFinite(value)) return "";
  const raw = String(value);
  const safe = FORMULA_INJECTION_RE.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** "701 sold of 3,393 counted for conversion": the counts behind the percent. */
export function conversionBasePhrase(sold: number, base: number): string {
  return `${sold.toLocaleString("en-US")} sold of ${base.toLocaleString("en-US")} counted for conversion`;
}

export interface StageCsvSection {
  readonly heading: string;
  readonly columns: ReadonlyArray<string>;
  /** A gap is a blank cell, never a zero. */
  readonly rows: ReadonlyArray<ReadonlyArray<string | number | null>>;
}

/** What to say in brackets after a figure: what it is made of, then its change. */
function briefNotes(change: PeriodChange | undefined, basis = ""): string {
  // The same words the tile shows. A tile with no change on it adds nothing here.
  const moved =
    change?.text && change.kind !== "new"
      ? change.explanation.charAt(0).toLowerCase() + change.explanation.slice(1)
      : "";
  const said = [basis, moved].filter(Boolean);
  return said.length > 0 ? ` (${said.join("; ")})` : "";
}

/**
 * Formats a concise plain-text executive brief for the active ProgramPerformanceStage
 * window, channel lens, KPI headline metrics, and top breakdown rows.
 */
export function formatStageExecutiveBrief(args: {
  sectionTitle?: string;
  friendlyDates: string;
  channelLabel: string;
  activeKpiLabel: string;
  totalSampled: number;
  sold: number;
  convPct: number | null;
  /** People or samples counted for conversion, to say what the percent is of. */
  convBase?: number;
  totalEvents: number;
  /** Events with a sampled count, which the average divides by. */
  countedEvents?: number;
  avgPerEvent: number | null;
  /** The change since the period before, as the tiles show it. */
  changes?: Partial<
    Record<"sampled" | "sold" | "conversion" | "events" | "avg", PeriodChange>
  >;
  topBreakdownRows?: ReadonlyArray<{ label: string; value: number }>;
}): string {
  const { changes = {} } = args;
  const heading = args.sectionTitle?.trim() || "Program performance";
  const channelText = args.channelLabel.trim() || "All channels";
  const counted = args.countedEvents ?? args.totalEvents;
  const countedNote =
    counted < args.totalEvents
      ? `across ${counted.toLocaleString("en-US")} ${counted === 1 ? "event" : "events"} with a count`
      : "";
  const lines: string[] = [
    `${heading} — ${args.friendlyDates} (${channelText})`,
    `Consumers sampled: ${args.totalSampled.toLocaleString("en-US")}${briefNotes(changes.sampled)}`,
    `Units sold: ${args.sold > 0 ? args.sold.toLocaleString("en-US") + briefNotes(changes.sold) : "—"}`,
    `Conversion: ${args.convPct != null && Number.isFinite(args.convPct) ? `${args.convPct.toFixed(1)}%${briefNotes(changes.conversion, args.convBase ? conversionBasePhrase(args.sold, args.convBase) : "")}` : "—"}`,
    `Events run: ${args.totalEvents.toLocaleString("en-US")}${briefNotes(changes.events)}`,
    `Avg / event: ${args.avgPerEvent != null && Number.isFinite(args.avgPerEvent) ? args.avgPerEvent.toLocaleString("en-US") + briefNotes(changes.avg, countedNote) : "—"}`,
  ];

  const topRows = (args.topBreakdownRows ?? [])
    .filter((row) => row.label.trim().length > 0 && Number.isFinite(row.value))
    .slice(0, 5);
  if (topRows.length > 0) {
    lines.push("", `Top ${args.activeKpiLabel}:`);
    for (const row of topRows) {
      const formattedVal = /%|conversion/i.test(args.activeKpiLabel)
        ? `${row.value.toFixed(1)}%`
        : row.value.toLocaleString("en-US");
      lines.push(`- ${row.label.trim()}: ${formattedVal}`);
    }
  }

  return lines.join("\n");
}

/**
 * Builds a formula-injection-safe RFC 4180 CSV: the stage's headline numbers,
 * then one breakdown (`rows`) and any further `sections`, each with its own
 * heading and columns.
 */
export function buildStageBreakdownCsv(args: {
  friendlyDates: string;
  channelLabel: string;
  activeKpiLabel: string;
  totalSampled: number;
  sold: number;
  convPct: number | null;
  convBase?: number;
  totalEvents: number;
  avgPerEvent: number | null;
  breakdownHeader?: string;
  rows?: ReadonlyArray<{
    label: string;
    value: number;
    secondary?: string | number | null;
  }>;
  sections?: ReadonlyArray<StageCsvSection>;
}): string {
  const rowLine = (cells: ReadonlyArray<string | number | null | undefined>) =>
    cells.map(escapeStageCsvCell).join(",");

  const lines: string[] = [
    rowLine(["Metric", "Value"]),
    rowLine(["Date Range", args.friendlyDates]),
    rowLine(["Channel", args.channelLabel]),
    rowLine(["Active KPI", args.activeKpiLabel]),
    rowLine(["Consumers Sampled", args.totalSampled]),
    rowLine(["Units Sold", args.sold]),
    rowLine([
      "Conversion %",
      args.convPct != null && Number.isFinite(args.convPct)
        ? `${args.convPct.toFixed(1)}%`
        : "",
    ]),
    ...(args.convBase !== undefined
      ? [rowLine(["Counted for Conversion", args.convBase || ""])]
      : []),
    rowLine(["Events Run", args.totalEvents]),
    rowLine([
      "Avg / Event",
      args.avgPerEvent != null && Number.isFinite(args.avgPerEvent)
        ? args.avgPerEvent
        : "",
    ]),
  ];

  if (args.rows) {
    const hasSecondary = args.rows.some((r) => r.secondary != null && r.secondary !== "");
    const header = [args.breakdownHeader ?? "", args.activeKpiLabel];
    lines.push("", rowLine(hasSecondary ? [...header, "Secondary"] : header));
    for (const row of args.rows) {
      lines.push(
        rowLine(
          hasSecondary
            ? [row.label, row.value, row.secondary ?? ""]
            : [row.label, row.value],
        ),
      );
    }
  }

  for (const section of args.sections ?? []) {
    lines.push("", rowLine([section.heading]), rowLine(section.columns));
    for (const row of section.rows) lines.push(rowLine(row));
  }

  return lines.join("\n");
}
