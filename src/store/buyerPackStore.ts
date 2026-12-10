import { create } from "zustand";

export interface BuyerPackTarget {
  retailer?: string;
  market?: string;
  startDate?: string;
  endDate?: string;
  tenantId?: string | null;
  brandName?: string;
  /** Optional SKU names to pre-populate the Pitch Deck Builder's SKU Focus filter. */
  skuFocus?: string[];
  /** When true + retailer is non-empty, immediately packages the chain's Buyer Pack on open. */
  autoGenerate?: boolean;
}

interface BuyerPackState {
  target: BuyerPackTarget | null;
  openBuyerPack: (target: BuyerPackTarget) => void;
  closeBuyerPack: () => void;
}

const BRANCH_SUFFIX_RE = /\s+(?:—|–|-|@)\s+[^—–@-]+$/;
const STORE_NUM_RE = /\s*(?:#|store\s*#?|unit\s*#?|no\.?\s*#?)\s*[a-z0-9-]+\s*$/i;
const PAREN_SUFFIX_RE = /\s*\([^)]*\)\s*$/;

/**
 * Derive a clean retailer chain banner name from a store row label such as
 * "Whole Foods Market #104", "H-E-B — South Congress", or "Total Wine (Austin)".
 */
export function extractRetailerBannerName(raw: string | null | undefined): string {
  let clean = (raw ?? "").trim();
  if (!clean || clean === "—") return "";
  clean = clean.replace(PAREN_SUFFIX_RE, "").trim();
  clean = clean.replace(STORE_NUM_RE, "").trim();
  // Strip location branch after em/en-dash or spaced hyphen (preserving hyphenated names like H-E-B / Wal-Mart).
  clean = clean.replace(BRANCH_SUFFIX_RE, "").trim();
  clean = clean.replace(STORE_NUM_RE, "").trim();
  return clean;
}

export const useBuyerPackStore = create<BuyerPackState>((set) => ({
  target: null,
  openBuyerPack: (target) => set({ target }),
  closeBuyerPack: () => set({ target: null }),
}));
