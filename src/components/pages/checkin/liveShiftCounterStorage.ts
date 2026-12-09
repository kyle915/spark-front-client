import type { StorageLike } from "./offlineClock";
import { liveStorage } from "./offlineRecap";
import { draftTokenTail } from "./recapDraft";

export type LiveShiftQuote = {
  id: string;
  text: string;
  savedAt: number;
};

export type LiveShiftSkuCounts = {
  samples: number;
  sold: number;
};

export type LiveShiftLastSynced = {
  samples: Record<string, string>;
  engagements: string;
  values: Record<string, string | string[]>;
};

export type LiveShiftCounterState = {
  v: 1;
  updatedAt: number;
  consumersSampled: number;
  skus: Record<string, LiveShiftSkuCounts>;
  quotes: LiveShiftQuote[];
  lastSynced?: LiveShiftLastSynced;
};

export type CounterSkuItem = {
  id: string;
  name: string;
  category: string | null;
  /** Option string when synthesized from a multiselect field with no catalog rows. */
  optionValue?: string;
};

export const liveCounterStorageKey = (code: string, token: string): string =>
  `@spark.checkin.liveCounter/${code}/${draftTokenTail(token)}`;

function storeOf(storage?: StorageLike): StorageLike {
  return storage ?? liveStorage();
}

export function clampNonNegInt(n: unknown): number {
  const num = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(99999, Math.round(num));
}

export function emptyLiveShiftCounter(): LiveShiftCounterState {
  return {
    v: 1,
    updatedAt: 0,
    consumersSampled: 0,
    skus: {},
    quotes: [],
  };
}

function parseQuote(raw: unknown): LiveShiftQuote | null {
  if (!raw || typeof raw !== "object") return null;
  const q = raw as Partial<LiveShiftQuote>;
  const text = typeof q.text === "string" ? q.text.trim() : "";
  if (!text) return null;
  return {
    id:
      typeof q.id === "string" && q.id.trim()
        ? q.id
        : `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text,
    savedAt:
      typeof q.savedAt === "number" && Number.isFinite(q.savedAt) ? q.savedAt : 0,
  };
}

export function asLiveShiftCounter(raw: unknown): LiveShiftCounterState | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<LiveShiftCounterState>;
  if (d.v != null && d.v !== 1) return null;

  const skus: Record<string, LiveShiftSkuCounts> = {};
  if (d.skus && typeof d.skus === "object" && !Array.isArray(d.skus)) {
    for (const [key, val] of Object.entries(d.skus)) {
      if (!val || typeof val !== "object") continue;
      const entry = val as Partial<LiveShiftSkuCounts>;
      const samples = clampNonNegInt(entry.samples);
      const sold = clampNonNegInt(entry.sold);
      if (samples > 0 || sold > 0) {
        skus[key] = { samples, sold };
      }
    }
  }

  const quotes: LiveShiftQuote[] = Array.isArray(d.quotes)
    ? d.quotes.map(parseQuote).filter((q): q is LiveShiftQuote => q !== null)
    : [];

  let lastSynced: LiveShiftLastSynced | undefined;
  if (d.lastSynced && typeof d.lastSynced === "object") {
    const ls = d.lastSynced as Partial<LiveShiftLastSynced>;
    lastSynced = {
      samples:
        ls.samples && typeof ls.samples === "object" ? { ...ls.samples } : {},
      engagements: typeof ls.engagements === "string" ? ls.engagements : "",
      values:
        ls.values && typeof ls.values === "object" ? { ...ls.values } : {},
    };
  }

  return {
    v: 1,
    updatedAt:
      typeof d.updatedAt === "number" && Number.isFinite(d.updatedAt)
        ? d.updatedAt
        : 0,
    consumersSampled: clampNonNegInt(d.consumersSampled),
    skus,
    quotes,
    ...(lastSynced ? { lastSynced } : {}),
  };
}

export function readLiveShiftCounter(
  code: string,
  token: string,
  storage?: StorageLike,
): LiveShiftCounterState {
  if (!code || !token) return emptyLiveShiftCounter();
  try {
    const raw = storeOf(storage).getItem(liveCounterStorageKey(code, token));
    if (!raw) return emptyLiveShiftCounter();
    return asLiveShiftCounter(JSON.parse(raw) as unknown) ?? emptyLiveShiftCounter();
  } catch {
    return emptyLiveShiftCounter();
  }
}

export function writeLiveShiftCounter(
  code: string,
  token: string,
  next: Omit<LiveShiftCounterState, "v" | "updatedAt">,
  storage?: StorageLike,
): LiveShiftCounterState {
  const cleanedSkus: Record<string, LiveShiftSkuCounts> = {};
  for (const [k, v] of Object.entries(next.skus || {})) {
    const samples = clampNonNegInt(v?.samples);
    const sold = clampNonNegInt(v?.sold);
    if (samples > 0 || sold > 0) {
      cleanedSkus[k] = { samples, sold };
    }
  }
  const payload: LiveShiftCounterState = {
    v: 1,
    updatedAt: Date.now(),
    consumersSampled: clampNonNegInt(next.consumersSampled),
    skus: cleanedSkus,
    quotes: (next.quotes || [])
      .map((q) => ({ ...q, text: q.text.trim() }))
      .filter((q) => Boolean(q.text)),
    ...(next.lastSynced ? { lastSynced: next.lastSynced } : {}),
  };
  if (!code || !token) return payload;
  try {
    storeOf(storage).setItem(
      liveCounterStorageKey(code, token),
      JSON.stringify(payload),
    );
  } catch {
    /* storage quota / private mode */
  }
  return payload;
}

export function clearLiveShiftCounter(
  code: string,
  token: string,
  storage?: StorageLike,
): void {
  if (!code || !token) return;
  try {
    storeOf(storage).removeItem(liveCounterStorageKey(code, token));
  } catch {
    /* disposable */
  }
}

export function liveCounterTotals(state: LiveShiftCounterState): {
  totalSamples: number;
  totalSold: number;
  consumersSampled: number;
  quoteCount: number;
} {
  let totalSamples = 0;
  let totalSold = 0;
  for (const entry of Object.values(state.skus || {})) {
    totalSamples += clampNonNegInt(entry.samples);
    totalSold += clampNonNegInt(entry.sold);
  }
  return {
    totalSamples,
    totalSold,
    consumersSampled: clampNonNegInt(state.consumersSampled),
    quoteCount: (state.quotes || []).length,
  };
}

export function hasLiveCounterActivity(state: LiveShiftCounterState | null | undefined): boolean {
  if (!state) return false;
  const totals = liveCounterTotals(state);
  return (
    totals.totalSamples > 0 ||
    totals.totalSold > 0 ||
    totals.consumersSampled > 0 ||
    totals.quoteCount > 0
  );
}

export function hasSavedLiveCounterActivity(
  code: string,
  token: string,
  storage?: StorageLike,
): boolean {
  return hasLiveCounterActivity(readLiveShiftCounter(code, token, storage));
}
