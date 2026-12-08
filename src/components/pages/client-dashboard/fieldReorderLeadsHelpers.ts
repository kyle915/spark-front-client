import { formatEventDate } from "@/utils/eventLabel";

export type FieldLeadFilterKey = "all" | "reorder" | "stockout" | "competitor";

export interface FieldSignalLeadRow {
  recapUuid: string;
  storeKey: string;
  storeName: string;
  chain: string;
  address: string;
  city: string;
  stateCode: string;
  eventDate: string;
  stockoutRisk: string;
  reorderOpportunity: string;
  managerContact: string;
  managerNote: string;
  competitorBrand: string;
  competitorPromo: string;
  rmmEmail: string;
  distributorName: string;
  photoUrl: string;
}

export function filterFieldSignalLeads(
  rows: ReadonlyArray<FieldSignalLeadRow>,
  filter: FieldLeadFilterKey,
  territory?: { states: ReadonlyArray<string>; chains: ReadonlyArray<string> },
): FieldSignalLeadRow[] {
  const statesSet = new Set(
    (territory?.states ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean),
  );
  const chainsLow = (territory?.chains ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  return rows.filter((row) => {
    if (statesSet.size > 0 && row.stateCode) {
      if (!statesSet.has(row.stateCode.trim().toUpperCase())) return false;
    }
    if (chainsLow.length > 0) {
      const hay = `${row.chain} ${row.storeName}`.toLowerCase();
      if (!chainsLow.some((c) => hay.includes(c))) return false;
    }

    const hasReorder = Boolean(
      row.reorderOpportunity.trim() ||
        row.managerContact.trim() ||
        row.managerNote.trim(),
    );
    const hasStockout = Boolean(row.stockoutRisk.trim());
    const hasCompetitor = Boolean(
      row.competitorPromo.trim() || row.competitorBrand.trim(),
    );

    if (filter === "reorder") return hasReorder;
    if (filter === "stockout") return hasStockout;
    if (filter === "competitor") return hasCompetitor;
    return hasReorder || hasStockout || hasCompetitor;
  });
}

export function formatBrokerReorderLeadNote(
  row: FieldSignalLeadRow,
  brandName?: string | null,
): string {
  const headerBrand = (brandName || "").trim();
  const loc = [row.city, row.stateCode].filter(Boolean).join(", ");
  const storeHeading = loc ? `${row.storeName} (${loc})` : row.storeName;
  const dateLabel = formatEventDate(row.eventDate) || row.eventDate;
  const lines: string[] = [
    headerBrand
      ? `${headerBrand} — Field Store Action Note`
      : "Field Store Action Note",
    `Store: ${storeHeading}${row.address ? ` · ${row.address}` : ""}`,
  ];
  if (dateLabel) {
    lines.push(`Activation date: ${dateLabel}`);
  }
  if (row.reorderOpportunity.trim()) {
    lines.push(`Reorder signal: ${row.reorderOpportunity.trim()}`);
  }
  if (row.stockoutRisk.trim()) {
    lines.push(`Stockout / OOS alert: ${row.stockoutRisk.trim()}`);
  }
  if (row.managerContact.trim() || row.managerNote.trim()) {
    const mgr = [row.managerContact.trim(), row.managerNote.trim()]
      .filter(Boolean)
      .join(" — ");
    lines.push(`Store contact: ${mgr}`);
  }
  if (row.competitorBrand.trim() || row.competitorPromo.trim()) {
    const comp = [row.competitorBrand.trim(), row.competitorPromo.trim()]
      .filter(Boolean)
      .join(": ");
    lines.push(`Competitor activity: ${comp}`);
  }
  if (row.distributorName.trim()) {
    lines.push(`Distributor: ${row.distributorName.trim()}`);
  }
  if (row.rmmEmail.trim()) {
    lines.push(`Territory RMM: ${row.rmmEmail.trim()}`);
  }
  if (row.photoUrl.trim()) {
    lines.push(`Shelf photo: ${row.photoUrl.trim()}`);
  }
  return lines.join("\n");
}
