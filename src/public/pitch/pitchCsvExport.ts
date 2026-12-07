import type { PitchPayload } from "./pitchDeckTypes";
import type { ProgramSharePayload } from "../program/programShare";

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * RFC-4180 CSV cell formatter with spreadsheet formula-injection neutralization.
 * Leading `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'` so Excel and
 * Google Sheets never evaluate buyer-facing strings as formulas.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : String(value);
  if (typeof value === "string" && FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsvLines(rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

export function sanitizeCsvFilename(
  rawTitle: string | undefined,
  suffix = "store-data",
): string {
  const cleaned = (rawTitle || "spark-report")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return `${cleaned || "spark-report"}-${suffix}.csv`;
}

/**
 * Export Buyer Pitch Deck performance tables (store wins, retailer banner
 * summary, and winning SKUs) as a single structured CSV for buyer spreadsheets.
 */
export function buildPitchStoreCsv(data: PitchPayload): string {
  const rows: unknown[][] = [];
  const brand = data.brand?.name || data.brandName || "Brand";
  const period =
    data.periodStart && data.periodEnd
      ? `${data.periodStart} to ${data.periodEnd}`
      : "";
  const includeCosts = Boolean(data.includeCosts);

  rows.push(["Buyer Pitch Deck Export", data.title || brand]);
  rows.push(["Brand", brand]);
  if (period) rows.push(["Period", period]);
  if (data.retailerFilter) rows.push(["Retailer filter", data.retailerFilter]);
  if (data.marketFilter) rows.push(["Market filter", data.marketFilter]);

  const stores = data.topStoreWins ?? [];
  if (stores.length > 0) {
    rows.push([]);
    rows.push(["Store-Level Performance"]);
    rows.push([
      "Store",
      "Retailer",
      "Market",
      "Demos",
      "Samples",
      "Units Sold",
      "Adjusted Register Units",
      "POS Coverage",
      ...(includeCosts ? ["Supported Cost", "Cost / Unit Sold"] : []),
      "Highlight",
    ]);
    for (const s of stores) {
      rows.push([
        s.storeLabel ?? "",
        s.retailerBanner ?? "",
        s.market ?? "",
        s.visits ?? "",
        s.samplesDistributed ?? "",
        s.repObservedUnits ?? "",
        s.adjustedRegisterUnits ?? "",
        s.posCoverageLabel ?? "",
        ...(includeCosts ? [s.supportedCost ?? "", s.costPerUnitSold ?? ""] : []),
        s.highlight ?? "",
      ]);
    }
  }

  const retailers = data.retailerBreakdown ?? [];
  if (retailers.length > 0) {
    rows.push([]);
    rows.push(["Retailer Banner Summary"]);
    rows.push([
      "Retailer",
      "Stores",
      "Demos",
      "Samples",
      "Units Sold",
      "Adjusted Register Units",
      ...(includeCosts ? ["Supported Cost", "Cost / Unit Sold"] : []),
    ]);
    for (const r of retailers) {
      rows.push([
        r.retailerBanner ?? "",
        r.storesCount ?? "",
        r.visits ?? "",
        r.samplesDistributed ?? "",
        r.repObservedUnits ?? "",
        r.adjustedRegisterUnits ?? "",
        ...(includeCosts ? [r.supportedCost ?? "", r.costPerUnitSold ?? ""] : []),
      ]);
    }
  }

  const skus = data.winningSkus ?? [];
  if (skus.length > 0) {
    rows.push([]);
    rows.push(["Winning SKUs"]);
    rows.push([
      "SKU",
      "Category",
      "Demos",
      "Samples",
      "Units Sold",
      "Units / Demo",
      "Conversion %",
      "Share %",
    ]);
    for (const sku of skus) {
      rows.push([
        sku.skuName,
        sku.category ?? "",
        sku.demosCount,
        sku.samplesCount,
        sku.unitsSold,
        sku.unitsPerDemo ?? "",
        sku.conversionPct ?? "",
        sku.sharePct ?? "",
      ]);
    }
  }

  return toCsvLines(rows);
}

/**
 * Export Public Program Summary headline KPIs and market breakdown as CSV.
 */
export function buildProgramSummaryCsv(data: ProgramSharePayload): string {
  const rows: unknown[][] = [
    ["Live Field Program Summary", data.brand],
    ["Generated At", data.generatedAt || ""],
    [],
    ["Program Totals"],
    ["Metric", "Value"],
    ["Activations", data.totals.activations],
    ["Events", data.totals.events],
    ["Consumers Reached", data.totals.consumersReached],
    ["Samples Handed Out", data.totals.samplesDistributed],
    ["Products Sold", data.totals.productsSold],
    ["States Activated", data.totals.states],
  ];

  if (data.markets.length > 0) {
    const totalActs = Math.max(
      1,
      data.totals.activations ||
        data.markets.reduce((sum, m) => sum + m.activations, 0),
    );
    rows.push([]);
    rows.push(["Markets Activated"]);
    rows.push(["State", "Activations", "Share %"]);
    for (const m of data.markets) {
      const sharePct = Math.round((m.activations / totalActs) * 1000) / 10;
      rows.push([m.state, m.activations, sharePct]);
    }
  }

  return toCsvLines(rows);
}

/**
 * Trigger a browser download of a UTF-8 CSV file (with BOM so Excel opens
 * non-ASCII characters cleanly without mojibake).
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
