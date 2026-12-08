export interface LowStockShiftItem {
  eventUuid: string;
  brandName?: string;
  storeKey: string;
  store: string;
  retailerName?: string | null;
  address?: string;
  city?: string | null;
  state?: string | null;
  startTime?: string | null;
  startLocal?: string | null;
  localDate?: string | null;
  hoursUntilStart: number;
  riskSource: string;
  riskDetail: string;
  lastAuditDate?: string;
  latestFacings?: number | null;
  distributorName?: string;
}

export function formatShiftCountdown(hoursUntilStart: number): string {
  if (!Number.isFinite(hoursUntilStart) || hoursUntilStart <= 0.5) {
    return "Starting now";
  }
  if (hoursUntilStart < 24) {
    return `In ${Math.round(hoursUntilStart)}h`;
  }
  const days = Math.round(hoursUntilStart / 24);
  return `In ~${days}d (${Math.round(hoursUntilStart)}h)`;
}

export function buildSingleShiftBrokerNote(item: LowStockShiftItem): string {
  const place = [item.address, item.city, item.state].filter(Boolean).join(", ");
  const dist = item.distributorName ? ` (Distributor: ${item.distributorName})` : "";
  const when = item.localDate || item.startLocal?.slice(0, 10) || "upcoming shift";
  const brand = item.brandName ? `${item.brandName} ` : "";
  return `Hi team — please confirm distributor drop / shelf restock before our ${brand}demo at ${item.store}${place ? ` (${place})` : ""}${dist} on ${when}. Prior visit note: ${item.riskDetail}`;
}

export function buildBatchLowStockBrokerNote(
  items: ReadonlyArray<LowStockShiftItem>,
): string {
  if (items.length === 0) return "";
  if (items.length === 1) return buildSingleShiftBrokerNote(items[0]);
  const lines = items.map((item) => {
    const place = [item.city, item.state].filter(Boolean).join(", ");
    const when = item.localDate || item.startLocal?.slice(0, 10) || "next 72h";
    const dist = item.distributorName ? ` [${item.distributorName}]` : "";
    return `• ${item.store}${place ? ` (${place})` : ""}${dist} — demo ${when}: ${item.riskDetail}`;
  });
  return [
    "Hi team — please confirm distributor drop / backstock replenishment ahead of these upcoming 72-hour demos:",
    ...lines,
  ].join("\n");
}
