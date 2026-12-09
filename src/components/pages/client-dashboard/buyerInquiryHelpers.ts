export type BuyerInquiryStatus = "new" | "contacted" | "wave_booked" | "won";

export const BUYER_INQUIRY_STATUS_OPTIONS: ReadonlyArray<{
  value: BuyerInquiryStatus;
  label: string;
}> = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "wave_booked", label: "Wave Booked" },
  { value: "won", label: "Won" },
];

export function normalizeBuyerInquiryStatus(
  raw: string | null | undefined,
): BuyerInquiryStatus {
  const clean = (raw ?? "").trim().toLowerCase();
  if (
    clean === "new" ||
    clean === "contacted" ||
    clean === "wave_booked" ||
    clean === "won"
  ) {
    return clean;
  }
  return "new";
}

export function buyerInquiryStatusLabel(
  raw: string | null | undefined,
): string {
  const normalized = normalizeBuyerInquiryStatus(raw);
  return (
    BUYER_INQUIRY_STATUS_OPTIONS.find((opt) => opt.value === normalized)
      ?.label ?? "New"
  );
}

export function buyerInquiryStatusStyle(raw: string | null | undefined): {
  background: string;
  color: string;
  border: string;
} {
  const status = normalizeBuyerInquiryStatus(raw);
  if (status === "won") {
    return {
      background: "var(--spark-ok-bg)",
      color: "var(--spark-ok-ink)",
      border: "1px solid var(--spark-ok-border)",
    };
  }
  if (status === "wave_booked") {
    return {
      background: "color-mix(in srgb, var(--spark-accent) 14%, transparent)",
      color: "var(--spark-accent-ink, var(--spark-text))",
      border: "1px solid color-mix(in srgb, var(--spark-accent) 34%, transparent)",
    };
  }
  if (status === "contacted") {
    return {
      background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.12))",
      color: "var(--spark-warn-ink, #ef5a2a)",
      border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.3))",
    };
  }
  return {
    background: "var(--spark-surface-2)",
    color: "var(--spark-text-secondary)",
    border: "1px solid var(--spark-border)",
  };
}

export interface BuyerInquiryRow {
  uuid: string;
  sourceKind: string;
  deckUuid: string;
  deckTitle: string;
  token: string;
  retailer: string;
  market: string;
  buyerName: string;
  buyerEmail: string;
  company: string;
  intent: string;
  intentLabel: string;
  storesCount: string;
  note: string;
  createdAt: string;
  status?: string | null;
  statusUpdatedAt?: string | null;
  statusNote?: string | null;
}

export function parseInquiryExpansionCount(rawStoresCount: string | null | undefined): number {
  const text = (rawStoresCount ?? "").trim();
  if (!text) return 10;
  const nums = Array.from(text.matchAll(/\d+/g)).map((m) => Number(m[0]));
  const valid = nums.filter((n) => Number.isFinite(n) && n >= 1);
  if (valid.length === 0) return 10;
  return Math.min(100, Math.max(1, Math.round(valid[valid.length - 1])));
}

export function buildBuyerInquiryExpansionWaveUrl(inquiry: {
  retailer?: string | null;
  company?: string | null;
  storesCount?: string | null;
  market?: string | null;
}): string {
  const params = new URLSearchParams();
  const retailer = (inquiry.retailer || inquiry.company || "").trim();
  if (retailer) {
    params.set("retailer", retailer);
  }
  const market = (inquiry.market || "").trim();
  if (/^[A-Za-z]{2}$/.test(market)) {
    params.set("state", market.toUpperCase());
  }
  params.set("planWave", "1");
  params.set("count", String(parseInquiryExpansionCount(inquiry.storesCount)));
  params.set("openSheet", "1");
  return `/account-map?${params.toString()}`;
}
