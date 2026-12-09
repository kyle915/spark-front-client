import { cleanEventName, formatEventDate } from "@/utils/eventLabel";

export interface PnlRow {
  readonly uuid: string;
  readonly date?: string | null;
  readonly name: string;
  readonly baCount: number;
  readonly hours: number;
  readonly laborCost: number;
  readonly spend: number;
  readonly totalCost: number;
  readonly estimated: boolean;
  readonly missingRates: number;
  readonly billableRevenue?: number | null;
  readonly invoicedRevenue?: number | null;
  readonly grossMargin?: number | null;
  readonly grossMarginPct?: number | null;
  readonly isBilled?: boolean | null;
}

export type PnlSortKey =
  | "date"
  | "name"
  | "baCount"
  | "hours"
  | "laborCost"
  | "spend"
  | "totalCost"
  | "billableRevenue"
  | "grossMargin";

export interface PnlSortState {
  key: PnlSortKey;
  direction: "asc" | "desc";
}

export type PnlBillingStatusLabel = "Invoiced" | "Estimated" | "Unbilled" | null;

export interface PnlTotals {
  baCount: number;
  labor: number;
  spend: number;
  total: number;
  hours: number;
  missing: number;
  billableRevenue: number;
  invoicedRevenue: number;
  hasRevenue: boolean;
  unbilledCount: number;
  grossMargin: number | null;
  grossMarginPct: number | null;
  avgPerHour: number | null;
  avgPerEvent: number | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function isoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysAgoDate(n: number, now: Date = new Date()): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - n);
  return d;
}

export function formatPnlMoney(v: number): string {
  return v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

export function formatPnlMoneyExact(v: number): string {
  return v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPnlPct(v: number): string {
  return `${v.toFixed(1)}%`;
}

export function pnlBillingStatusLabel(
  row: Pick<PnlRow, "isBilled" | "billableRevenue">,
): PnlBillingStatusLabel {
  if (row.isBilled === true) return "Invoiced";
  if (row.isBilled === false) {
    return row.billableRevenue != null ? "Estimated" : "Unbilled";
  }
  return null;
}

export function computeGrossMarginPct(
  grossMargin: number | null,
  billableRevenue: number,
): number | null {
  if (grossMargin == null || !Number.isFinite(grossMargin)) return null;
  if (!Number.isFinite(billableRevenue) || billableRevenue <= 0) return null;
  return (grossMargin / billableRevenue) * 100;
}

export function filterPnlRows(
  rows: readonly PnlRow[],
  opts: {
    search: string;
    flaggedOnly: boolean;
    unbilledOnly: boolean;
  },
): PnlRow[] {
  const q = opts.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (opts.flaggedOnly && !r.estimated && r.missingRates <= 0) return false;
    if (opts.unbilledOnly && r.isBilled !== false) return false;
    if (!q) return true;
    const cleaned = (cleanEventName(r.name) || r.name).toLowerCase();
    const raw = (r.name ?? "").toLowerCase();
    const dateRaw = (r.date ?? "").toLowerCase();
    const dateFmt = r.date ? formatEventDate(r.date).toLowerCase() : "";
    return (
      cleaned.includes(q) ||
      raw.includes(q) ||
      dateRaw.includes(q) ||
      dateFmt.includes(q)
    );
  });
}

export function sortPnlRows(
  rows: readonly PnlRow[],
  sort: PnlSortState | null,
): PnlRow[] {
  if (!sort) return [...rows];
  const { key, direction } = sort;
  const dir = direction === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      let cmp = 0;
      if (key === "name") {
        const an = cleanEventName(a.row.name) || a.row.name;
        const bn = cleanEventName(b.row.name) || b.row.name;
        cmp = an.localeCompare(bn, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      } else if (key === "date") {
        const ad = a.row.date ?? "";
        const bd = b.row.date ?? "";
        if (!ad && !bd) return a.index - b.index;
        if (!ad) return 1;
        if (!bd) return -1;
        cmp = ad.localeCompare(bd);
      } else if (key === "billableRevenue" || key === "grossMargin") {
        const av = a.row[key];
        const bv = b.row[key];
        if (av == null && bv == null) return a.index - b.index;
        if (av == null) return 1;
        if (bv == null) return -1;
        cmp = av - bv;
      } else {
        cmp = a.row[key] - b.row[key];
      }
      if (cmp !== 0) return cmp * dir;
      return a.index - b.index;
    })
    .map(({ row }) => row);
}

export function nextPnlSortState(
  prev: PnlSortState | null,
  key: PnlSortKey,
): PnlSortState | null {
  const firstDir: "asc" | "desc" = key === "name" ? "asc" : "desc";
  const secondDir: "asc" | "desc" = firstDir === "asc" ? "desc" : "asc";
  if (!prev || prev.key !== key) return { key, direction: firstDir };
  if (prev.direction === firstDir) return { key, direction: secondDir };
  return null;
}

export function computePnlTotals(rows: readonly PnlRow[]): PnlTotals {
  const acc = rows.reduce(
    (t, r) => ({
      baCount: t.baCount + r.baCount,
      labor: t.labor + r.laborCost,
      spend: t.spend + r.spend,
      total: t.total + r.totalCost,
      hours: t.hours + r.hours,
      missing: t.missing + r.missingRates,
      billableRevenue:
        t.billableRevenue + (r.billableRevenue != null ? r.billableRevenue : 0),
      invoicedRevenue:
        t.invoicedRevenue + (r.invoicedRevenue != null ? r.invoicedRevenue : 0),
      hasRevenue: t.hasRevenue || r.billableRevenue != null,
      unbilledCount: t.unbilledCount + (r.isBilled === false ? 1 : 0),
    }),
    {
      baCount: 0,
      labor: 0,
      spend: 0,
      total: 0,
      hours: 0,
      missing: 0,
      billableRevenue: 0,
      invoicedRevenue: 0,
      hasRevenue: false,
      unbilledCount: 0,
    },
  );
  const grossMargin = acc.hasRevenue ? acc.billableRevenue - acc.total : null;
  const grossMarginPct = computeGrossMarginPct(grossMargin, acc.billableRevenue);
  const avgPerHour = acc.hours > 0 ? acc.total / acc.hours : null;
  const avgPerEvent = rows.length > 0 ? acc.total / rows.length : null;
  return { ...acc, grossMargin, grossMarginPct, avgPerHour, avgPerEvent };
}

export function buildPnlCsv(
  rows: readonly PnlRow[],
  totals: PnlTotals,
): string {
  const lines = [
    [
      "Date",
      "Event",
      "BAs",
      "Hours",
      "Labor",
      "Spend",
      "Total",
      "Billable revenue",
      "Invoiced revenue",
      "Gross margin",
      "Gross margin %",
      "Billing status",
      "Estimated",
      "Missing rates",
    ].join(","),
    ...rows.map((r) => {
      const label = pnlBillingStatusLabel(r) ?? "";
      return [
        r.date ?? "",
        `"${(r.name ?? "").replace(/"/g, '""')}"`,
        r.baCount,
        r.hours,
        r.laborCost.toFixed(2),
        r.spend.toFixed(2),
        r.totalCost.toFixed(2),
        r.billableRevenue != null ? r.billableRevenue.toFixed(2) : "",
        r.invoicedRevenue != null ? r.invoicedRevenue.toFixed(2) : "",
        r.grossMargin != null ? r.grossMargin.toFixed(2) : "",
        r.grossMarginPct != null ? r.grossMarginPct.toFixed(1) : "",
        label,
        r.estimated ? "yes" : "",
        r.missingRates || "",
      ].join(",");
    }),
    [
      "",
      "TOTAL",
      totals.baCount,
      totals.hours.toFixed(1),
      totals.labor.toFixed(2),
      totals.spend.toFixed(2),
      totals.total.toFixed(2),
      totals.hasRevenue ? totals.billableRevenue.toFixed(2) : "",
      totals.invoicedRevenue > 0 ? totals.invoicedRevenue.toFixed(2) : "",
      totals.grossMargin != null ? totals.grossMargin.toFixed(2) : "",
      totals.grossMarginPct != null ? totals.grossMarginPct.toFixed(1) : "",
      totals.unbilledCount > 0 ? `${totals.unbilledCount} unbilled` : "",
      "",
      "",
    ].join(","),
  ];
  return lines.join("\n");
}
