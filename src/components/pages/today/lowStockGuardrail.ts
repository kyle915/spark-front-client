import { cleanEventName, formatTimelineDay } from "@/utils/eventLabel";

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

const LEADING_ACTIVITY_PREFIX_RE =
  /^(?:retail\s+sampling|retail\s+activation|in-store\s+demo|store\s+demo|field\s+sampling|event\s+activation|sampling|demo)\s*[-–—:]\s*/i;

const KEEP_UPPER_WORDS = new Set([
  "HEB",
  "H-E-B",
  "NYC",
  "ABC",
  "USA",
  "II",
  "III",
  "IV",
  "VIP",
  "NW",
  "NE",
  "SW",
  "SE",
  "AL",
  "AK",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "HI",
  "ID",
  "IL",
  "IN",
  "IA",
  "KS",
  "KY",
  "LA",
  "ME",
  "MD",
  "MA",
  "MI",
  "MN",
  "MS",
  "MO",
  "MT",
  "NE",
  "NV",
  "NH",
  "NJ",
  "NM",
  "NY",
  "NC",
  "ND",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VT",
  "VA",
  "WA",
  "WV",
  "WI",
  "WY",
  "DC",
]);

const LOWER_CONNECTORS = new Set(["and", "of", "the", "at", "in", "on", "by"]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function titleCaseShoutyName(raw: string): string {
  const lettersOnly = raw.replace(/[^A-Za-z]/g, "");
  if (lettersOnly.length < 5 || raw !== raw.toUpperCase()) return raw;
  const words = raw.split(/(\s+)/);
  let wordIdx = 0;
  return words
    .map((part) => {
      if (/^\s+$/.test(part) || !part) return part;
      const idx = wordIdx++;
      const cleanToken = part.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, "");
      if (KEEP_UPPER_WORDS.has(cleanToken)) return part;
      const lower = part.toLowerCase();
      if (idx > 0 && LOWER_CONNECTORS.has(lower)) return lower;
      return part.replace(/[A-Za-z]+/g, (seg) => {
        if (KEEP_UPPER_WORDS.has(seg)) return seg;
        return seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase();
      });
    })
    .join("");
}

/**
 * Clean up raw event titles ("Retail Sampling - Total Wine & More (Fort Myers)",
 * "TOTAL WINE & MORE") into a calm, scannable door name without repeating the
 * city already displayed beside it.
 */
export function formatLowStockDoorLabel(
  item: Pick<LowStockShiftItem, "store" | "retailerName" | "city">,
): string {
  let label = cleanEventName(item.store || item.retailerName || "Store");
  label = label.replace(LEADING_ACTIVITY_PREFIX_RE, "").trim();
  const city = (item.city ?? "").trim();
  if (city) {
    const trailingCityRe = new RegExp(
      `\\s*\\(\\s*${escapeRegExp(city)}\\s*\\)\\s*$`,
      "i",
    );
    const stripped = label.replace(trailingCityRe, "").trim();
    if (stripped) label = stripped;
  }
  label = titleCaseShoutyName(label);
  return label || (item.retailerName ?? "").trim() || "Store";
}

/** "2026-11-08" → "Nov 8" (or "Nov 8, 2025" when year differs from reference). */
export function formatShortAuditDate(
  iso: string | null | undefined,
  referenceYear?: number,
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((iso ?? "").trim());
  if (!m) return "";
  const yr = Number(m[1]);
  const d = new Date(yr, Number(m[2]) - 1, Number(m[3]));
  const refYr = referenceYear ?? new Date().getFullYear();
  return d.toLocaleDateString(
    "en-US",
    yr === refYr
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
}

/** "2026-12-10" → "Thu, Dec 10". */
export function formatShiftDayShort(localDate: string | null | undefined): string {
  const raw = (localDate ?? "").trim();
  if (!raw) return "";
  return formatTimelineDay(raw);
}

export interface LowStockSignalSummary {
  statusLabel: string;
  detailLabel: string;
  auditLabel: string;
  tone: "urgent" | "watch";
}

/**
 * Convert raw backend risk prose ("Latest shelf photo (2026-11-08) flagged an
 * out-of-stock gap · 17 facings remaining.") into crisp, non-contradictory
 * ledger columns with human dates.
 */
export function summarizeLowStockSignal(
  item: Pick<
    LowStockShiftItem,
    "riskSource" | "riskDetail" | "lastAuditDate" | "latestFacings" | "localDate"
  >,
): LowStockSignalSummary {
  const refYearMatch = /^(\d{4})/.exec((item.localDate ?? "").trim());
  const refYear = refYearMatch ? Number(refYearMatch[1]) : new Date().getFullYear();
  const detail = (item.riskDetail ?? "").trim();

  const embeddedDate = /\((\d{4}-\d{2}-\d{2})\)/.exec(detail)?.[1] ?? "";
  const auditIso = (item.lastAuditDate ?? "").trim() || embeddedDate;
  const shortAudit = formatShortAuditDate(auditIso, refYear);
  const auditLabel = shortAudit ? `Audited ${shortAudit}` : "";

  const parsedFacingsMatch = /(\d+)\s+facings?\s+remaining/i.exec(detail);
  const facings =
    item.latestFacings != null
      ? item.latestFacings
      : parsedFacingsMatch
        ? Number(parsedFacingsMatch[1])
        : null;

  if (/off shelf|out of stock\)/i.test(detail) || facings === 0) {
    return {
      statusLabel: "Off shelf",
      detailLabel: "0 facings on prior check",
      auditLabel,
      tone: "urgent",
    };
  }

  if (/out-of-stock gap/i.test(detail)) {
    if (facings != null && facings > 4) {
      return {
        statusLabel: "SKU gap",
        detailLabel: `${facings} facings stocked · missing slot`,
        auditLabel,
        tone: "watch",
      };
    }
    if (facings != null && facings > 0) {
      return {
        statusLabel: "Running low",
        detailLabel: `${facings} ${facings === 1 ? "facing" : "facings"} + shelf gap`,
        auditLabel,
        tone: "urgent",
      };
    }
    return {
      statusLabel: "Shelf gap",
      detailLabel: "Empty SKU slot on prior check",
      auditLabel,
      tone: "watch",
    };
  }

  const cleanedNote = detail
    .replace(/^Latest shelf photo\s*\([^)]*\)\s*/i, "")
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso) => formatShortAuditDate(iso, refYear) || iso)
    .trim();

  return {
    statusLabel: "Field note",
    detailLabel: cleanedNote || "Low stock noted on prior visit",
    auditLabel,
    tone: "watch",
  };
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
  const door = formatLowStockDoorLabel(item);
  const place = [item.address, item.city, item.state].filter(Boolean).join(", ");
  const dist = item.distributorName ? ` (Distributor: ${item.distributorName})` : "";
  const whenIso = item.localDate || item.startLocal?.slice(0, 10) || "";
  const when = formatShiftDayShort(whenIso) || "upcoming shift";
  const brand = item.brandName ? `${item.brandName} ` : "";
  return `Hi team — please confirm distributor drop / shelf restock before our ${brand}demo at ${door}${place ? ` (${place})` : ""}${dist} on ${when}. Prior visit note: ${item.riskDetail}`;
}

export function buildBatchLowStockBrokerNote(
  items: ReadonlyArray<LowStockShiftItem>,
): string {
  if (items.length === 0) return "";
  if (items.length === 1) return buildSingleShiftBrokerNote(items[0]);
  const lines = items.map((item) => {
    const door = formatLowStockDoorLabel(item);
    const place = [item.city, item.state].filter(Boolean).join(", ");
    const whenIso = item.localDate || item.startLocal?.slice(0, 10) || "";
    const when = formatShiftDayShort(whenIso) || "next 72h";
    const dist = item.distributorName ? ` [${item.distributorName}]` : "";
    return `• ${door}${place ? ` (${place})` : ""}${dist} — demo ${when}: ${item.riskDetail}`;
  });
  return [
    "Hi team — please confirm distributor drop / backstock replenishment ahead of these upcoming 72-hour demos:",
    ...lines,
  ].join("\n");
}
