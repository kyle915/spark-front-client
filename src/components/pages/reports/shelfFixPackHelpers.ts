/**
 * Pure helpers for generating a 1-click Distributor / Broker Shelf Fix Pack
 * (Slack/email punch-list digest + flagged-doors CSV) on `/shelf-voice`.
 */

import {
  LOW_FACINGS_THRESHOLD,
  computePriceDrift,
  storeHasShelfAttention,
  type ShelfStoreLike,
} from "./shelfVoiceHelpers";

export interface DistributorShelfFixRow {
  store: ShelfStoreLike;
  issues: string[];
  driftPct: number | null;
}

export function buildDistributorShelfFixRows(
  stores: ReadonlyArray<ShelfStoreLike>,
  targetMsrp: number | null,
): DistributorShelfFixRow[] {
  const rows: DistributorShelfFixRow[] = [];
  for (const store of stores) {
    if (!storeHasShelfAttention(store, targetMsrp)) continue;
    const issues: string[] = [];
    if (
      store.notFoundVisits > 0 ||
      store.oosGapVisits > 0 ||
      Boolean(store.stockoutSignal)
    ) {
      issues.push("OOS / not found");
    }
    if (store.missingTagVisits > 0) {
      issues.push(
        store.missingTagVisits === 1
          ? "Missing price tag"
          : `Missing price tag (${store.missingTagVisits}x)`,
      );
    }
    if (
      store.latestFacings != null &&
      store.latestFacings <= LOW_FACINGS_THRESHOLD
    ) {
      issues.push(`Low facings (${store.latestFacings})`);
    }
    const drift = computePriceDrift(store.latestPrice, targetMsrp);
    if (drift?.isDrift) {
      const sign = drift.deltaPct > 0 ? "+" : "";
      issues.push(`MSRP drift (${sign}${drift.deltaPct}%)`);
    }
    rows.push({
      store,
      issues: issues.length > 0 ? issues : ["Needs shelf audit"],
      driftPct: drift ? drift.deltaPct : store.priceDriftPct ?? null,
    });
  }

  return rows.sort((a, b) => {
    const marketCmp = (a.store.market || "Unassigned").localeCompare(
      b.store.market || "Unassigned",
    );
    if (marketCmp !== 0) return marketCmp;
    const osaA = a.store.osaRatePct ?? 100;
    const osaB = b.store.osaRatePct ?? 100;
    if (osaA !== osaB) return osaA - osaB;
    return a.store.storeName.localeCompare(b.store.storeName);
  });
}

export function formatDistributorShelfFixDigest(opts: {
  brandName?: string | null;
  startDate?: string;
  endDate?: string;
  targetMsrp?: number | null;
  rows: ReadonlyArray<DistributorShelfFixRow>;
}): string {
  const brand = (opts.brandName || "Brand").trim();
  const windowLabel =
    opts.startDate && opts.endDate
      ? `${opts.startDate} to ${opts.endDate}`
      : "Recent audits";
  const msrpPart =
    opts.targetMsrp != null && Number.isFinite(opts.targetMsrp)
      ? ` · Target MSRP $${opts.targetMsrp.toFixed(2)}`
      : "";

  if (opts.rows.length === 0) {
    return `${brand} — Distributor / Broker Shelf Fix Pack (${windowLabel}${msrpPart})\nAll audited doors are clear with zero shelf flags.`;
  }

  const byMarket = new Map<string, DistributorShelfFixRow[]>();
  for (const row of opts.rows) {
    const market = (row.store.market || "Other Markets").trim();
    const list = byMarket.get(market) ?? [];
    list.push(row);
    byMarket.set(market, list);
  }

  const lines: string[] = [
    `${brand} — Distributor / Broker Shelf Fix Pack`,
    `Window: ${windowLabel}${msrpPart}`,
    `Flagged doors: ${opts.rows.length} across ${byMarket.size} ${byMarket.size === 1 ? "market" : "markets"}`,
    "",
  ];

  for (const [market, marketRows] of byMarket.entries()) {
    lines.push(`${market} (${marketRows.length} ${marketRows.length === 1 ? "door" : "doors"})`);
    for (const r of marketRows) {
      const s = r.store;
      const facts: string[] = [];
      if (s.latestFacings != null) facts.push(`${s.latestFacings} facings`);
      if (s.latestPrice) {
        const priceNote =
          r.driftPct != null
            ? `$${s.latestPrice} (${r.driftPct > 0 ? "+" : ""}${r.driftPct}% vs MSRP)`
            : `$${s.latestPrice}`;
        facts.push(priceNote);
      }
      if (s.latestDate) facts.push(`audited ${s.latestDate}`);
      const detail = facts.length > 0 ? ` — ${facts.join(", ")}` : "";
      const signal = s.stockoutSignal ? ` [Signal: ${s.stockoutSignal}]` : "";
      lines.push(`• ${s.storeName}: ${r.issues.join("; ")}${detail}${signal}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function buildDistributorShelfFixCsv(
  rows: ReadonlyArray<DistributorShelfFixRow>,
  targetMsrp: number | null,
): { headers: string[]; rows: (string | number | null | undefined)[][] } {
  return {
    headers: [
      "Market",
      "State",
      "Store",
      "Issues",
      "Latest Status",
      "OSA %",
      "Latest Facings",
      "Observed Price ($)",
      "Target MSRP ($)",
      "Price Drift %",
      "Missing Tags",
      "OOS Gaps",
      "Stockout Signal",
      "Latest Audit Date",
    ],
    rows: rows.map((r) => [
      r.store.market,
      r.store.stateCode,
      r.store.storeName,
      r.issues.join("; "),
      r.store.latestStatus,
      r.store.osaRatePct,
      r.store.latestFacings,
      r.store.latestPrice,
      targetMsrp != null ? targetMsrp.toFixed(2) : "",
      r.driftPct,
      r.store.missingTagVisits,
      r.store.oosGapVisits,
      r.store.stockoutSignal,
      r.store.latestDate,
    ]),
  };
}
