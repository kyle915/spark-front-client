import { extractRetailerBannerName } from "@/store/buyerPackStore";

export interface NextMonthWindow {
  startDate: string;
  endDate: string;
  monthLabel: string;
}

export interface TopStoreWaveCandidate {
  label: string;
  sold?: number | null;
  unitsPerHour?: number | null;
  sampled?: number | null;
  kind?: string | null;
  venue?: boolean;
  context?: boolean;
}

const EXCLUDED_STORE_LABELS = new Set([
  "other",
  "unassigned",
  "unknown",
  "no store",
  "no store on the event",
  "no store recorded",
  "—",
]);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Compute the full calendar date window for next month (YYYY-MM-01 -> YYYY-MM-DD)
 * so "Turn Top Stores into Next Month's Wave" prefills clean monthly boundaries.
 */
export function computeNextMonthWindow(now: Date = new Date()): NextMonthWindow {
  const year = now.getFullYear();
  const nextMonthIdx = now.getMonth() + 1;
  const firstOfNext = new Date(year, nextMonthIdx, 1);
  const lastOfNext = new Date(
    firstOfNext.getFullYear(),
    firstOfNext.getMonth() + 1,
    0,
  );
  const y = firstOfNext.getFullYear();
  const m = firstOfNext.getMonth() + 1;
  const startDate = `${y}-${pad2(m)}-01`;
  const endDate = `${y}-${pad2(m)}-${pad2(lastOfNext.getDate())}`;
  const monthLabel = firstOfNext.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  return { startDate, endDate, monthLabel };
}

/**
 * Rank and pick up to `maxCount` real retail store names suitable for re-booking
 * into a demo wave or campaign plan (excluding venues, "Other", and unlinked rows).
 */
export function pickTopStoresForWave(
  rows: ReadonlyArray<TopStoreWaveCandidate>,
  maxCount = 8,
): string[] {
  const limit = Math.max(1, Math.min(25, Math.round(maxCount)));
  const eligible = rows.filter((r) => {
    if (r.venue || r.context) return false;
    const kind = (r.kind ?? "").toLowerCase();
    if (kind === "missing" || kind === "venue" || kind === "other") return false;
    const label = (r.label ?? "").trim();
    if (!label || EXCLUDED_STORE_LABELS.has(label.toLowerCase())) return false;
    return true;
  });

  const sorted = [...eligible].sort((a, b) => {
    const aUph = a.unitsPerHour ?? 0;
    const bUph = b.unitsPerHour ?? 0;
    if (bUph !== aUph) return bUph - aUph;
    const aSold = a.sold ?? 0;
    const bSold = b.sold ?? 0;
    if (bSold !== aSold) return bSold - aSold;
    const aSampled = a.sampled ?? 0;
    const bSampled = b.sampled ?? 0;
    if (bSampled !== aSampled) return bSampled - aSampled;
    return a.label.localeCompare(b.label);
  });

  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of sorted) {
    const label = row.label.trim();
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Build an Account Map URL that auto-selects the given top stores and opens
 * WaveScheduleSheet pre-filled with next month's window.
 */
export function buildRebookWaveHref(
  storeNames: ReadonlyArray<string>,
  window: NextMonthWindow = computeNextMonthWindow(),
  storeKeys: Readonly<Record<string, string | null | undefined>> = {},
): string {
  const clean = storeNames.map((s) => s.trim()).filter(Boolean).slice(0, 15);
  // A key picks the exact location. A chain's name would match any branch, so
  // it is only sent for stores that have no key.
  const keys = clean.map((s) => storeKeys[s]).filter((k): k is string => Boolean(k));
  const names = clean.filter((s) => !storeKeys[s]);
  const qs = new URLSearchParams({ wave: "1" });
  if (keys.length > 0) qs.set("waveStores", keys.join(","));
  if (names.length > 0) qs.set("waveNames", names.join("|"));
  qs.set("waveStart", window.startDate);
  qs.set("waveEnd", window.endDate);
  return `/account-map?${qs.toString()}`;
}

/** Name to exact-location key, for the stores that have one. */
export function storeKeysByLabel(
  rows: ReadonlyArray<{ label: string; storeKey?: string | null }>,
): Record<string, string> {
  return Object.fromEntries(
    rows
      // Only keys the map knows; an address or "name|TX" fallback is neither.
      .filter((r) => /^[a-z]\d+$/i.test(r.storeKey ?? ""))
      .map((r) => [r.label.trim(), r.storeKey as string]),
  );
}

/**
 * Build a Plans URL that auto-opens PlanFormSheet pre-filled as next month's
 * repeat campaign plan across these top-converting doors & banners.
 */
export function buildTopStoresPlanHref(opts: {
  storeNames: ReadonlyArray<string>;
  window?: NextMonthWindow;
}): string {
  const win = opts.window ?? computeNextMonthWindow();
  const clean = opts.storeNames.map((s) => s.trim()).filter(Boolean).slice(0, 15);
  const banners = Array.from(
    new Set(
      clean
        .map((name) => extractRetailerBannerName(name) || name)
        .filter(Boolean),
    ),
  ).slice(0, 8);
  const preview = clean.slice(0, 6).join(", ");
  const more = clean.length > 6 ? ` (+${clean.length - 6} more)` : "";
  const brief = clean.length
    ? `Repeat demo wave across top-converting stores: ${preview}${more}.`
    : `Repeat demo wave across top-converting doors for ${win.monthLabel}.`;

  const qs = new URLSearchParams({
    newPlan: "1",
    planName: `${win.monthLabel} Top Stores Wave`,
    startDate: win.startDate,
    endDate: win.endDate,
    targetCount: String(Math.max(1, clean.length)),
    brief,
  });
  if (banners.length > 0) {
    qs.set("retailers", banners.join(", "));
  }
  return `/plans?${qs.toString()}`;
}
