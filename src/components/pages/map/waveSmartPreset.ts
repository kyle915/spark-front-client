import type { WaveTargetStore } from "./waveSchedule";

export interface HeatmapCellInput {
  weekday: string;
  daypart: string;
  recaps: number;
  sampled: number;
  sold: number;
  hours: number;
  unitsPerHour?: number | null;
  conversionPct?: number | null;
  avgUnitsPerVisit?: number | null;
}

export interface QuadrantSkuInput {
  productId: string;
  productName: string;
  quadrant: string;
  conversionPct?: number | null;
  unitsSold?: number | null;
}

export interface MatrixStoreInput {
  storeKey: string;
  storeName: string;
  bucket: string;
  oosCount?: number | null;
  inStockPct?: number | null;
  reason?: string | null;
}

export interface SignalStoreInput {
  storeKey: string;
  storeName: string;
  address?: string | null;
  eventDate?: string | null;
  stockoutRisk?: string | null;
  distributorName?: string | null;
}

export interface SmartShiftRecommendation {
  weekdays: number[];
  weekdaySummary: string;
  startTime: string;
  endTime: string;
  timeRangeLabel: string;
  conversionPct: number | null;
  unitsPerHour: number | null;
  topSkuIds: string[];
  topSkuNames: string[];
  summaryText: string;
}

export interface WaveStoreStockWarning {
  storeKey: string;
  storeName: string;
  address: string;
  detail: string;
  distributorName: string;
}

const WEEKDAY_MAP: Record<string, { num: number; short: string }> = {
  sun: { num: 0, short: "Sun" },
  sunday: { num: 0, short: "Sun" },
  mon: { num: 1, short: "Mon" },
  monday: { num: 1, short: "Mon" },
  tue: { num: 2, short: "Tue" },
  tues: { num: 2, short: "Tue" },
  tuesday: { num: 2, short: "Tue" },
  wed: { num: 3, short: "Wed" },
  wednesday: { num: 3, short: "Wed" },
  thu: { num: 4, short: "Thu" },
  thur: { num: 4, short: "Thu" },
  thurs: { num: 4, short: "Thu" },
  thursday: { num: 4, short: "Thu" },
  fri: { num: 5, short: "Fri" },
  friday: { num: 5, short: "Fri" },
  sat: { num: 6, short: "Sat" },
  saturday: { num: 6, short: "Sat" },
};

function daypartToWindow(rawDaypart: string): {
  startTime: string;
  endTime: string;
  label: string;
} {
  const dp = rawDaypart.trim().toLowerCase();
  if (dp.includes("morn") || dp.includes("open")) {
    return { startTime: "09:00", endTime: "13:00", label: "9:00 AM–1:00 PM" };
  }
  if (dp.includes("mid") || dp.includes("lunch") || dp.includes("noon")) {
    return { startTime: "11:00", endTime: "15:00", label: "11:00 AM–3:00 PM" };
  }
  if (dp.includes("even") || dp.includes("late") || dp.includes("night")) {
    return { startTime: "16:00", endTime: "20:00", label: "4:00 PM–8:00 PM" };
  }
  return { startTime: "13:00", endTime: "17:00", label: "1:00 PM–5:00 PM" };
}

function extractRawId(globalOrRawId: string): string {
  const trimmed = globalOrRawId.trim();
  if (!trimmed) return "";
  if (/^\d+$/.test(trimmed)) return trimmed;
  if (trimmed.includes(":")) return trimmed.split(":").pop() ?? trimmed;
  try {
    if (typeof atob === "function") {
      const decoded = atob(trimmed);
      if (decoded.includes(":")) {
        return decoded.split(":").pop() ?? trimmed;
      }
    }
  } catch {
    /* keep raw id */
  }
  return trimmed;
}

export function matchWinningCatalogSkus(
  quadrantItems: ReadonlyArray<QuadrantSkuInput>,
  catalogProducts: ReadonlyArray<{ id: string; name: string }>,
  maxSkus = 5,
): { ids: string[]; names: string[] } {
  if (quadrantItems.length === 0 || catalogProducts.length === 0) {
    return { ids: [], names: [] };
  }
  const winners = quadrantItems.filter(
    (i) => i.quadrant === "workhorse_winner" || i.quadrant === "hidden_gem",
  );
  const pool = winners.length > 0 ? winners : quadrantItems.slice(0, 3);

  const byRawId = new Map<string, { id: string; name: string }>();
  const byName = new Map<string, { id: string; name: string }>();
  for (const p of catalogProducts) {
    byRawId.set(p.id, p);
    const raw = extractRawId(p.id);
    if (raw) byRawId.set(raw, p);
    byName.set(p.name.trim().toLowerCase(), p);
  }

  const ids: string[] = [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    const rawKey = extractRawId(item.productId);
    const matched =
      byRawId.get(item.productId) ||
      (rawKey ? byRawId.get(rawKey) : undefined) ||
      byName.get(item.productName.trim().toLowerCase());
    if (matched && !seen.has(matched.id)) {
      seen.add(matched.id);
      ids.push(matched.id);
      names.push(matched.name);
      if (ids.length >= maxSkus) break;
    }
  }
  return { ids, names };
}

export function buildSmartShiftRecommendation(
  heatmap: ReadonlyArray<HeatmapCellInput>,
  quadrantItems: ReadonlyArray<QuadrantSkuInput>,
  catalogProducts: ReadonlyArray<{ id: string; name: string }>,
): SmartShiftRecommendation | null {
  const validCells = heatmap.filter((cell) => {
    const wk = WEEKDAY_MAP[cell.weekday.trim().toLowerCase()];
    return Boolean(wk) && cell.recaps >= 1 && ((cell.conversionPct ?? 0) > 0 || (cell.unitsPerHour ?? 0) > 0);
  });
  const matchedSkus = matchWinningCatalogSkus(quadrantItems, catalogProducts);

  if (validCells.length === 0 && matchedSkus.ids.length === 0) {
    return null;
  }

  let weekdays = [5, 6];
  let weekdaySummary = "Fri/Sat";
  let startTime = "11:00";
  let endTime = "15:00";
  let timeRangeLabel = "11:00 AM–3:00 PM";
  let conversionPct: number | null = null;
  let unitsPerHour: number | null = null;

  if (validCells.length > 0) {
    const reliable = validCells.filter((c) => c.recaps >= 2);
    const pool = reliable.length > 0 ? reliable : validCells;
    const score = (c: HeatmapCellInput) =>
      (c.conversionPct ?? 0) * 100 + (c.unitsPerHour ?? 0) * 10 + (c.avgUnitsPerVisit ?? 0);
    const sorted = [...pool].sort((a, b) => score(b) - score(a));
    const best = sorted[0];
    const bestWk = WEEKDAY_MAP[best.weekday.trim().toLowerCase()]!;
    const win = daypartToWindow(best.daypart);
    startTime = win.startTime;
    endTime = win.endTime;
    timeRangeLabel = win.label;
    conversionPct = best.conversionPct ?? null;
    unitsPerHour = best.unitsPerHour ?? null;

    const companion = sorted.find((c) => {
      if (c === best) return false;
      const wk = WEEKDAY_MAP[c.weekday.trim().toLowerCase()];
      if (!wk || wk.num === bestWk.num) return false;
      const sameWindow = daypartToWindow(c.daypart).startTime === win.startTime;
      if (!sameWindow) return false;
      if (best.conversionPct && c.conversionPct) {
        return c.conversionPct >= best.conversionPct * 0.82;
      }
      return score(c) >= score(best) * 0.82;
    });

    if (companion) {
      const compWk = WEEKDAY_MAP[companion.weekday.trim().toLowerCase()]!;
      const ordered = [bestWk, compWk].sort((a, b) =>
        ((a.num + 6) % 7) - ((b.num + 6) % 7),
      );
      weekdays = ordered.map((w) => w.num);
      weekdaySummary = ordered.map((w) => w.short).join("/");
    } else {
      weekdays = [bestWk.num];
      weekdaySummary = bestWk.short;
    }
  }

  const perfBits: string[] = [];
  if (conversionPct != null) {
    perfBits.push(`${conversionPct.toFixed(1).replace(/\.0$/, "")}% conversion`);
  }
  if (unitsPerHour != null) {
    perfBits.push(`${unitsPerHour.toFixed(1)} units/hr`);
  }
  const windowPhrase =
    validCells.length > 0
      ? `${weekdaySummary} ${timeRangeLabel}${perfBits.length > 0 ? ` averages ${perfBits.join(" · ")}` : ""}`
      : "";
  const skuPhrase =
    matchedSkus.names.length > 0
      ? `Top SKUs: ${matchedSkus.names.slice(0, 3).join(", ")}${matchedSkus.names.length > 3 ? ` +${matchedSkus.names.length - 3}` : ""}`
      : "";
  const summaryText = [windowPhrase, skuPhrase].filter(Boolean).join(" · ");

  return {
    weekdays,
    weekdaySummary,
    startTime,
    endTime,
    timeRangeLabel,
    conversionPct,
    unitsPerHour,
    topSkuIds: matchedSkus.ids,
    topSkuNames: matchedSkus.names,
    summaryText,
  };
}

function normText(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

export function findWaveLowStockWarnings(
  stores: ReadonlyArray<WaveTargetStore>,
  signals: ReadonlyArray<SignalStoreInput>,
  matrixRows: ReadonlyArray<MatrixStoreInput>,
): WaveStoreStockWarning[] {
  const sigByKey = new Map<string, SignalStoreInput>();
  const sigByName = new Map<string, SignalStoreInput>();
  for (const sig of signals) {
    if (!sig.stockoutRisk || !sig.stockoutRisk.trim()) continue;
    if (sig.storeKey) sigByKey.set(sig.storeKey, sig);
    if (sig.storeName) sigByName.set(normText(sig.storeName), sig);
  }

  const matByKey = new Map<string, MatrixStoreInput>();
  const matByName = new Map<string, MatrixStoreInput>();
  for (const row of matrixRows) {
    const isOos =
      row.bucket === "restock_first" ||
      ((row.oosCount ?? 0) > 0 && (row.inStockPct ?? 100) < 80);
    if (!isOos) continue;
    if (row.storeKey) matByKey.set(row.storeKey, row);
    if (row.storeName) matByName.set(normText(row.storeName), row);
  }

  const warnings: WaveStoreStockWarning[] = [];
  for (const store of stores) {
    const sig =
      sigByKey.get(store.key) || sigByName.get(normText(store.name));
    const mat =
      matByKey.get(store.key) || matByName.get(normText(store.name));
    if (!sig && !mat) continue;
    const detail =
      sig?.stockoutRisk?.trim() ||
      mat?.reason?.trim() ||
      "Shelf gaps or out-of-stock flagged on prior audit — confirm restock before demo.";
    warnings.push({
      storeKey: store.key,
      storeName: store.name,
      address: store.address || sig?.address || "",
      detail,
      distributorName: sig?.distributorName?.trim() || "",
    });
  }
  return warnings;
}

export function buildWaveRestockBrokerNote(
  warnings: ReadonlyArray<WaveStoreStockWarning>,
  windowStart?: string,
): string {
  if (warnings.length === 0) return "";
  const header = windowStart
    ? `Hi team — please confirm restock / distributor drop ahead of our upcoming demo wave starting ${windowStart}:`
    : "Hi team — please confirm restock / distributor drop ahead of our upcoming demo wave:";
  const lines = warnings.map((w) => {
    const addr = w.address ? ` (${w.address})` : "";
    const dist = w.distributorName ? ` [${w.distributorName}]` : "";
    return `• ${w.storeName}${addr}${dist}: ${w.detail}`;
  });
  return [header, ...lines].join("\n");
}
