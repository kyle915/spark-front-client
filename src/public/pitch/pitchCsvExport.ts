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

  const footprintStates = data.footprint?.states ?? [];
  if (footprintStates.length > 0) {
    const totalStateVisits = footprintStates.reduce(
      (sum, st) => sum + Number(st.visits || 0),
      0,
    );
    rows.push([]);
    rows.push(["US State Footprint"]);
    rows.push([
      "State",
      "Stores",
      "Demos",
      "Samples",
      "Units Sold",
      "Adjusted Register Units",
      "Share %",
    ]);
    for (const st of footprintStates) {
      const sharePct =
        totalStateVisits > 0
          ? Math.round((Number(st.visits || 0) / totalStateVisits) * 1000) / 10
          : "";
      rows.push([
        st.state,
        st.stores,
        st.visits,
        st.samples,
        st.repUnits,
        st.registerUnits ?? "",
        sharePct,
      ]);
    }
  }

  const placements = data.merchandisingLift?.placements ?? [];
  if (placements.length > 0) {
    rows.push([]);
    rows.push(["Velocity by Placement"]);
    rows.push([
      "Placement",
      "Demos",
      "Units Sold",
      "Units / Demo",
      "Conversion %",
      "Lift vs. Aisle %",
    ]);
    for (const pl of placements) {
      rows.push([
        pl.label,
        pl.visits,
        pl.unitsSold,
        pl.avgUnitsPerDemo ?? "",
        pl.conversionPct ?? "",
        pl.liftVsAislePct ?? "",
      ]);
    }
  }

  const hasHalo = Boolean(data.posHalo?.available);
  const hasShelf = Boolean(data.shelfCompliance?.available);
  if (hasHalo || hasShelf) {
    rows.push([]);
    rows.push(["POS Halo & Shelf Execution"]);
    rows.push(["Metric", "Value"]);
    if (hasHalo && data.posHalo) {
      rows.push(["POS Matched Doors", data.posHalo.matchedStores]);
      if (data.posHalo.baselineAvgUnits != null) {
        rows.push(["POS Baseline Avg Units / Wk", data.posHalo.baselineAvgUnits]);
      }
      if (data.posHalo.demoWeekLiftPct != null) {
        rows.push(["POS Demo Week Lift %", data.posHalo.demoWeekLiftPct]);
      }
      if (data.posHalo.postDemoHaloPct != null) {
        rows.push(["POS Post-Demo Halo (Wk +1-+4) %", data.posHalo.postDemoHaloPct]);
      }
    }
    if (hasShelf && data.shelfCompliance) {
      rows.push(["Audited Shelf Visits", data.shelfCompliance.auditedVisits]);
      if (data.shelfCompliance.osaRatePct != null) {
        rows.push(["On-Shelf Availability (OSA) %", data.shelfCompliance.osaRatePct]);
      }
      if (data.shelfCompliance.priceTagRatePct != null) {
        rows.push(["Price Tag Compliance %", data.shelfCompliance.priceTagRatePct]);
      }
      if (data.shelfCompliance.avgFacings != null) {
        rows.push(["Avg Facings", data.shelfCompliance.avgFacings]);
      }
      if (data.shelfCompliance.medianPrice) {
        rows.push(["Median Shelf Price", data.shelfCompliance.medianPrice]);
      }
      rows.push(["OOS Gaps Flagged", data.shelfCompliance.oosGapsFlagged]);
    }
    if (hasHalo && data.posHalo && data.posHalo.weeks.length > 0) {
      rows.push([]);
      rows.push(["POS Halo Weekly Trajectory"]);
      rows.push(["Week", "Avg Units / Store", "Total Units", "Store-Weeks", "Lift %"]);
      for (const w of data.posHalo.weeks) {
        rows.push([w.label, w.avgUnits, w.totalUnits, w.storeWeeks, w.liftPct ?? ""]);
      }
    }
  }

  return toCsvLines(rows);
}

/**
 * Plain-text executive buyer summary formatted for email, Slack, or line-review notes.
 */
export function buildPitchExecutiveBrief(
  data: PitchPayload,
  shareUrl?: string,
): string {
  const brand = (data.brand?.name || data.brandName || "Brand").trim();
  const title = (data.title || `${brand} — Retail Buyer Proof`).trim();
  const scope = [data.retailerFilter, data.marketFilter].filter(Boolean).join(" · ");
  const period =
    data.periodStart && data.periodEnd
      ? `${data.periodStart} to ${data.periodEnd}`
      : "";
  const kpis = data.kpis || {};
  const storesActivated = Number(kpis.storesActivated ?? 0);
  const totalVisits = Number(kpis.totalVisits ?? 0);
  const totalSamples = Number(kpis.totalSamplesDistributed ?? 0);
  const repUnits = Number(kpis.repObservedUnits ?? 0);
  const unitsPerDemo =
    kpis.unitsPerDemo != null
      ? Number(kpis.unitsPerDemo)
      : totalVisits > 0
        ? Math.round((repUnits / totalVisits) * 10) / 10
        : null;
  const conversionPct =
    kpis.conversionPct != null
      ? Number(kpis.conversionPct)
      : totalSamples > 0 && repUnits > 0 && repUnits <= totalSamples
        ? Math.round((repUnits / totalSamples) * 1000) / 10
        : null;

  const lines: string[] = [title];
  const metaParts = [brand, scope, period].filter(Boolean);
  if (metaParts.length > 0) lines.push(metaParts.join(" | "));
  lines.push("");

  const kpiParts: string[] = [];
  if (storesActivated > 0) kpiParts.push(`${storesActivated.toLocaleString()} doors`);
  if (totalVisits > 0) kpiParts.push(`${totalVisits.toLocaleString()} demos`);
  if (totalSamples > 0) kpiParts.push(`${totalSamples.toLocaleString()} samples`);
  if (repUnits > 0) kpiParts.push(`${repUnits.toLocaleString()} units sold`);
  if (unitsPerDemo != null) kpiParts.push(`${unitsPerDemo} units/demo`);
  if (conversionPct != null) kpiParts.push(`${conversionPct}% conversion`);
  if (kpis.adjustedRegisterUnits != null) {
    kpiParts.push(`${Number(kpis.adjustedRegisterUnits).toLocaleString()} register POS units`);
  }
  if (kpiParts.length > 0) {
    lines.push(`Verified Velocity: ${kpiParts.join(" · ")}`);
  }

  if (data.posHalo?.available) {
    const haloParts: string[] = [];
    if (data.posHalo.demoWeekLiftPct != null) {
      haloParts.push(
        `Demo week ${data.posHalo.demoWeekLiftPct >= 0 ? "+" : ""}${data.posHalo.demoWeekLiftPct}%`,
      );
    }
    if (data.posHalo.postDemoHaloPct != null) {
      haloParts.push(
        `Wk +1–+4 halo ${data.posHalo.postDemoHaloPct >= 0 ? "+" : ""}${data.posHalo.postDemoHaloPct}%`,
      );
    }
    if (data.posHalo.matchedStores > 0) {
      haloParts.push(`${data.posHalo.matchedStores.toLocaleString()} matched POS doors`);
    }
    if (haloParts.length > 0) {
      lines.push(`POS Halo: ${haloParts.join(" · ")}`);
    }
  }

  if (data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0) {
    const shelfParts: string[] = [];
    if (data.shelfCompliance.osaRatePct != null) {
      shelfParts.push(`${data.shelfCompliance.osaRatePct}% OSA`);
    }
    if (data.shelfCompliance.priceTagRatePct != null) {
      shelfParts.push(`${data.shelfCompliance.priceTagRatePct}% price-tag compliance`);
    }
    if (data.shelfCompliance.avgFacings != null) {
      shelfParts.push(`${data.shelfCompliance.avgFacings} avg facings`);
    }
    if (shelfParts.length > 0) {
      lines.push(`Shelf Execution (${data.shelfCompliance.auditedVisits} audits): ${shelfParts.join(" · ")}`);
    }
  }

  if (data.merchandisingLift?.available) {
    const liftParts: string[] = [];
    if (data.merchandisingLift.secondaryDisplayMultiplier != null) {
      liftParts.push(`${data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x secondary display lift`);
    }
    if (data.merchandisingLift.promoTag?.unitsMultiplier != null) {
      liftParts.push(`${data.merchandisingLift.promoTag.unitsMultiplier.toFixed(2)}x promo-tag lift`);
    }
    if (data.merchandisingLift.priceElasticity?.optimalTierLabel) {
      liftParts.push(`Top tier: ${data.merchandisingLift.priceElasticity.optimalTierLabel}`);
    }
    if (liftParts.length > 0) {
      lines.push(`Merchandising Lift: ${liftParts.join(" · ")}`);
    }
  }

  const banners = data.retailerBreakdown ?? [];
  if (banners.length > 0) {
    lines.push("");
    lines.push("Top Retailer Banners:");
    for (const r of banners.slice(0, 4)) {
      const units = r.adjustedRegisterUnits ?? r.repObservedUnits ?? 0;
      lines.push(
        `- ${r.retailerBanner || "Retailer"}: ${(r.storesCount ?? 0).toLocaleString()} doors, ${(r.visits ?? 0).toLocaleString()} demos, ${Number(units).toLocaleString()} units`,
      );
    }
  }

  const skus = data.winningSkus ?? [];
  if (skus.length > 0) {
    lines.push("");
    lines.push("Winning SKUs:");
    for (const sku of skus.slice(0, 4)) {
      const rateParts = [
        `${sku.unitsSold.toLocaleString()} units`,
        sku.unitsPerDemo != null ? `${sku.unitsPerDemo}/demo` : null,
        sku.conversionPct != null ? `${sku.conversionPct}% conv` : null,
      ].filter(Boolean);
      lines.push(`- ${sku.skuName}: ${rateParts.join(" · ")}`);
    }
  }

  const states = data.footprint?.states ?? [];
  if (states.length > 0) {
    const topStates = states
      .slice(0, 5)
      .map((s) => `${s.state} (${s.stores} doors, ${s.visits} demos)`)
      .join(", ");
    lines.push("");
    lines.push(`US Footprint (${data.footprint?.statesCount ?? states.length} states): ${topStates}`);
  }

  const doors = data.topStoreWins ?? [];
  if (doors.length > 0) {
    lines.push("");
    lines.push("Top Performing Doors:");
    for (const d of doors.slice(0, 4)) {
      const units = d.adjustedRegisterUnits ?? d.repObservedUnits ?? 0;
      const loc = [d.storeLabel || "Store", d.market].filter(Boolean).join(" — ");
      lines.push(`- ${loc}: ${Number(units).toLocaleString()} units (${d.visits ?? 0} demos)`);
    }
  }

  const sellStory = (data.sellStory || data.introNote || "").trim();
  if (sellStory) {
    lines.push("");
    lines.push(`Takeaway: ${sellStory.slice(0, 320)}`);
  }

  if (shareUrl) {
    lines.push("");
    lines.push(`Live Deck: ${shareUrl}`);
  }

  return lines.join("\n").trim();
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
