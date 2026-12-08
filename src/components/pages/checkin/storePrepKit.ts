/**
 * Store Prep Kit & Store Playbook Cheat Sheet payload helpers for BA shift cards.
 */

import type { CheckinResource } from "./checkinTypes";

export type StorePrepKitLastShelf = {
  eventDate: string;
  productOnShelf: string;
  priceTagVisible: string;
  storeName: string;
};

export type StorePrepKitStockRisk = {
  level: "none" | "watch" | "high";
  reason: string;
};

export type StorePlaybookTopSku = {
  name: string;
  samples: number;
  sold: number | null;
};

export type StorePlaybook = {
  priorVisits: number;
  lastVisitDate: string;
  avgConsumers: number | null;
  avgUnitsSold: number | null;
  conversionPct: number | null;
  topSkuSummary: string;
  topSkus: StorePlaybookTopSku[];
  tips: string[];
};

export type StorePrepKitFaq = {
  question: string;
  answer: string;
};

export type StorePrepManager = {
  name: string | null;
  phone: string | null;
};

export type StorePrepDemoKit = {
  uuid: string;
  kitCode: string;
  kitName: string;
  contents?: string;
  status: string;
  confirmedAt: string | null;
  returnDueAt: string | null;
  trackingNumber?: string;
  carrier?: string;
};

export type StorePrepKit = {
  logisticsNotes: string;
  lastShelfVisit: StorePrepKitLastShelf | null;
  skus: string[];
  resources: CheckinResource[];
  stockRisk: StorePrepKitStockRisk | null;
  talkingPoints?: string;
  targetMsrp?: string | null;
  shopperFaqs?: StorePrepKitFaq[];
  storePlaybook?: StorePlaybook | null;
  storeManager?: StorePrepManager | null;
  demoKits?: StorePrepDemoKit[];
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNullableInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function asNullableFloat(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseLastShelf(raw: unknown): StorePrepKitLastShelf | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  return {
    eventDate: asString(row.eventDate),
    productOnShelf: asString(row.productOnShelf) || "unclear",
    priceTagVisible: asString(row.priceTagVisible) || "unclear",
    storeName: asString(row.storeName),
  };
}

function parseStockRisk(raw: unknown): StorePrepKitStockRisk | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const level = asString(row.level);
  if (level !== "none" && level !== "watch" && level !== "high") return null;
  return { level, reason: asString(row.reason) };
}

function parseResources(raw: unknown): CheckinResource[] {
  if (!Array.isArray(raw)) return [];
  const out: CheckinResource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = asString(row.label);
    const url = asString(row.url);
    const kind = asString(row.kind) || "link";
    if (!label || !url) continue;
    const note = asString(row.note);
    out.push(
      note
        ? { label, kind: kind as CheckinResource["kind"], url, note }
        : { label, kind: kind as CheckinResource["kind"], url },
    );
  }
  return out;
}

export function normalizeStorePlaybook(raw: unknown): StorePlaybook | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const priorVisits = Math.max(0, asNullableInt(row.priorVisits) ?? 0);
  const lastVisitDate = asString(row.lastVisitDate).trim();
  const avgConsumers = asNullableInt(row.avgConsumers);
  const avgUnitsSold = asNullableInt(row.avgUnitsSold);
  const conversionPct = asNullableFloat(row.conversionPct);
  const topSkuSummary = asString(row.topSkuSummary).trim();
  const topSkus: StorePlaybookTopSku[] = Array.isArray(row.topSkus)
    ? row.topSkus
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          name: asString(item.name).trim(),
          samples: Math.max(0, asNullableInt(item.samples) ?? 0),
          sold: asNullableInt(item.sold),
        }))
        .filter((item) => item.name.length > 0)
    : [];
  const tips = Array.isArray(row.tips)
    ? row.tips
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim())
    : [];

  if (
    priorVisits === 0 &&
    !topSkuSummary &&
    tips.length === 0 &&
    avgConsumers === null &&
    avgUnitsSold === null
  ) {
    return null;
  }

  return {
    priorVisits,
    lastVisitDate,
    avgConsumers,
    avgUnitsSold,
    conversionPct,
    topSkuSummary,
    topSkus,
    tips,
  };
}

function parseFaqs(raw: unknown): StorePrepKitFaq[] {
  if (!Array.isArray(raw)) return [];
  const out: StorePrepKitFaq[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const question = asString(row.question).trim();
    const answer = asString(row.answer).trim();
    if (question && answer) out.push({ question, answer });
  }
  return out;
}

function parseStoreManager(raw: unknown): StorePrepManager | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const name = asString(row.name).trim() || null;
  const phone = asString(row.phone).trim() || null;
  if (!name && !phone) return null;
  return { name, phone };
}

function parseDemoKits(raw: unknown): StorePrepDemoKit[] {
  if (!Array.isArray(raw)) return [];
  const out: StorePrepDemoKit[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const uuid = asString(row.uuid).trim();
    const kitCode = asString(row.kitCode).trim();
    const kitName = asString(row.kitName).trim();
    if (!uuid || (!kitCode && !kitName)) continue;
    out.push({
      uuid,
      kitCode,
      kitName: kitName || kitCode,
      contents: asString(row.contents).trim(),
      status: asString(row.status).trim() || "shipped",
      confirmedAt: asString(row.confirmedAt).trim() || null,
      returnDueAt: asString(row.returnDueAt).trim() || null,
      trackingNumber: asString(row.trackingNumber).trim(),
      carrier: asString(row.carrier).trim(),
    });
  }
  return out;
}

export function parseStorePrepKit(raw: unknown): StorePrepKit | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const skus = Array.isArray(row.skus)
    ? row.skus.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const talkingPoints = asString(row.talkingPoints).trim();
  const targetMsrp =
    row.targetMsrp !== null && row.targetMsrp !== undefined && String(row.targetMsrp).trim()
      ? String(row.targetMsrp).trim()
      : null;
  const shopperFaqs = parseFaqs(row.shopperFaqs);
  const storeManager = parseStoreManager(row.storeManager);
  const demoKits = parseDemoKits(row.demoKits);
  return {
    logisticsNotes: asString(row.logisticsNotes).trim(),
    lastShelfVisit: parseLastShelf(row.lastShelfVisit),
    skus,
    resources: parseResources(row.resources),
    stockRisk: parseStockRisk(row.stockRisk),
    ...(talkingPoints ? { talkingPoints } : {}),
    ...(targetMsrp ? { targetMsrp } : {}),
    ...(shopperFaqs.length ? { shopperFaqs } : {}),
    storePlaybook: normalizeStorePlaybook(row.storePlaybook),
    ...(storeManager ? { storeManager } : {}),
    ...(demoKits.length ? { demoKits } : {}),
  };
}

export function storePrepKitHasContent(kit: StorePrepKit | null | undefined): boolean {
  if (!kit) return false;
  if ((kit.logisticsNotes ?? "").trim()) return true;
  if (kit.lastShelfVisit) return true;
  if (kit.skus?.length) return true;
  if (kit.resources?.length) return true;
  if ((kit.talkingPoints ?? "").trim()) return true;
  if ((kit.targetMsrp ?? "").trim()) return true;
  if (kit.shopperFaqs?.length) return true;
  if (kit.storeManager && (kit.storeManager.name || kit.storeManager.phone)) return true;
  if (kit.demoKits?.length) return true;
  if (normalizeStorePlaybook(kit.storePlaybook)) return true;
  if (kit.stockRisk && (kit.stockRisk.level === "high" || kit.stockRisk.level === "watch")) {
    return true;
  }
  return false;
}

/**
 * Open the secondary prep drawer by default when stock risk needs eyes before
 * the BA walks in. Quiet "none" / empty risk keeps the secondary drawer closed
 * while the compact Store Playbook Cheat Sheet stays pinned above the fold.
 */
export function storePrepKitShouldStartOpen(
  kit: StorePrepKit | null | undefined,
): boolean {
  if (!kit?.stockRisk) return false;
  return kit.stockRisk.level === "high" || kit.stockRisk.level === "watch";
}

/** True when the stock-risk line should stay visible above the fold. */
export function storePrepKitShowsPinnedRisk(
  kit: StorePrepKit | null | undefined,
): boolean {
  const risk = kit?.stockRisk;
  if (!risk?.reason.trim()) return false;
  return (
    risk.level === "high" || risk.level === "watch" || risk.level === "none"
  );
}

/**
 * True when a compact Store Playbook Cheat Sheet should auto-surface above the
 * fold immediately on check-in (no tap required).
 */
export function storePrepKitShowsPinnedPlaybook(
  kit: StorePrepKit | null | undefined,
): boolean {
  if (!kit) return false;
  if ((kit.logisticsNotes ?? "").trim()) return true;
  const playbook = normalizeStorePlaybook(kit.storePlaybook);
  if (!playbook) return false;
  return (
    playbook.tips.length > 0 ||
    Boolean(playbook.topSkuSummary) ||
    playbook.avgConsumers !== null ||
    playbook.avgUnitsSold !== null
  );
}

/** Short 1-line historical benchmark at this exact store, or "". */
export function formatStorePlaybookBenchmark(
  playbook: StorePlaybook | null | undefined,
): string {
  if (!playbook) return "";
  const parts: string[] = [];
  if (playbook.avgConsumers !== null) {
    parts.push(`${playbook.avgConsumers} sampled`);
  }
  if (playbook.avgUnitsSold !== null) {
    parts.push(`${playbook.avgUnitsSold} sold`);
  }
  if (playbook.conversionPct !== null) {
    parts.push(`${playbook.conversionPct}% conv`);
  }
  if (parts.length === 0) return "";
  const metricLine = `Store avg: ${parts.join(" · ")}`;
  if (!playbook.lastVisitDate) return metricLine;
  const d = new Date(`${playbook.lastVisitDate}T12:00:00Z`);
  const dayLabel = Number.isNaN(d.getTime())
    ? playbook.lastVisitDate
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
  return `${metricLine} · Last visit ${dayLabel}`;
}

export function shelfStatusLabel(productOnShelf: string): string {
  switch (productOnShelf) {
    case "yes":
      return "On shelf last visit";
    case "no":
      return "Not found last visit";
    default:
      return "Shelf status unclear";
  }
}
