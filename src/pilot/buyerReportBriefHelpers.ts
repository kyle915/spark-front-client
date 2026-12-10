export type BuyerReportQuickFilter =
  | "all"
  | "recommended"
  | "needs_decision"
  | "pos_matched";

export interface BuyerReportRowLike {
  readonly storeLabel: string;
  readonly retailerBanner?: string | null;
  readonly market?: string | null;
  readonly providers?: readonly string[];
  readonly visitCount?: number;
  readonly repObservedUnits?: number;
  readonly adjustedRegisterUnits?: number | string | null;
  readonly recommendationSummary?: string | null;
  readonly recommendationId?: string | number | null;
  readonly currentActionType?: string | null;
  readonly currentActionStatus?: string | null;
}

export function filterBuyerReportRows<T extends BuyerReportRowLike>(
  rows: readonly T[],
  query: string,
  filter: BuyerReportQuickFilter,
): T[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return rows.filter((r) => {
    const hasRec = Boolean(r.recommendationSummary || r.recommendationId);
    if (filter === "recommended" && !hasRec) return false;
    if (filter === "needs_decision" && (!hasRec || Boolean(r.currentActionType))) {
      return false;
    }
    if (filter === "pos_matched" && r.adjustedRegisterUnits == null) return false;

    if (tokens.length === 0) return true;
    const haystack = [
      r.storeLabel,
      r.retailerBanner ?? "",
      r.market ?? "",
      ...(r.providers ?? []),
      r.recommendationSummary ?? "",
      r.currentActionType ?? "",
    ]
      .join(" ")
      .toLowerCase();

    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function formatBuyerReportActionBrief(
  rows: readonly BuyerReportRowLike[],
  meta: {
    brandName?: string | null;
    periodStart: string;
    periodEnd: string;
    totalVisits: number;
    totalSupportedCost: string | number;
    retailerFilter?: string;
    marketFilter?: string;
  },
): string {
  const brand = (meta.brandName || "Brand").trim();
  const scopeParts = [
    meta.retailerFilter?.trim() || null,
    meta.marketFilter?.trim() || null,
  ].filter(Boolean);
  const scopeLabel = scopeParts.length > 0 ? ` · ${scopeParts.join(" / ")}` : "";

  const posMatchedCount = rows.filter((r) => r.adjustedRegisterUnits != null).length;
  const needsDecision = rows.filter(
    (r) => Boolean(r.recommendationSummary || r.recommendationId) && !r.currentActionType,
  );
  const totalObserved = rows.reduce((sum, r) => sum + (r.repObservedUnits ?? 0), 0);

  const lines: string[] = [
    `${brand} — Buyer Store Summary & Action Brief (${meta.periodStart} to ${meta.periodEnd}${scopeLabel})`,
    `Overview: ${rows.length} door${rows.length === 1 ? "" : "s"} · ${meta.totalVisits.toLocaleString("en-US")} visits · ${totalObserved.toLocaleString("en-US")} observed units · $${meta.totalSupportedCost} supported spend · ${posMatchedCount} POS-matched`,
  ];

  const priorityRows = (needsDecision.length > 0 ? needsDecision : rows)
    .slice(0, 6);
  if (priorityRows.length > 0) {
    lines.push("");
    lines.push(
      needsDecision.length > 0
        ? `Doors with open recommendations (${needsDecision.length} needing decision):`
        : "Top doors in this window:",
    );
    for (const r of priorityRows) {
      const posPart =
        r.adjustedRegisterUnits != null
          ? ` · ${r.adjustedRegisterUnits} adj. POS units`
          : "";
      const recPart = r.recommendationSummary
        ? ` — ${r.recommendationSummary}`
        : "";
      lines.push(
        `• ${r.storeLabel} (${r.market || r.retailerBanner || "—"}): ${r.visitCount ?? 0} visits · ${r.repObservedUnits ?? 0} observed units${posPart}${recPart}`,
      );
    }
  }

  return lines.join("\n");
}
