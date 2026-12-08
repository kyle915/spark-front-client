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
