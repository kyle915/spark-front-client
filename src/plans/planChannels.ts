import { isPlottable, type LatLng } from "@/shared/map/mapFit";
import type { SparkIllustrationKind } from "@/shared/sparkIllustrationRegistry";

/**
 * Multi-channel activation metadata, client-side channel classifier,
 * case-count parser, and plain-math campaign run-rate callout helpers.
 */

export type PlanChannelKey =
  | "retail"
  | "event_activation"
  | "field_sampling"
  | "product_seeding";

export type PlanStageKey = "draft" | "proposed" | "active" | "completed";

export interface PlanChannelMeta {
  key: PlanChannelKey;
  label: string;
  shortLabel: string;
  description: string;
  venuePlaceholder: string;
  targetCountLabel: string;
  illustration: SparkIllustrationKind;
  pinColor: string;
  badgeBg: string;
  badgeText: string;
}

export const PLAN_CHANNEL_ORDER: readonly PlanChannelKey[] = [
  "retail",
  "event_activation",
  "field_sampling",
  "product_seeding",
] as const;

export const PLAN_CHANNELS: Record<PlanChannelKey, PlanChannelMeta> = {
  retail: {
    key: "retail",
    label: "Retail Sampling",
    shortLabel: "Retail",
    description: "In-store demos & sampling shifts with brand ambassadors",
    venuePlaceholder: "Whole Foods Market — South Lamar",
    targetCountLabel: "Target retail demos",
    illustration: "channel-retail",
    pinColor: "#00795c",
    badgeBg: "var(--spark-ok-bg)",
    badgeText: "var(--spark-ok-ink)",
  },
  event_activation: {
    key: "event_activation",
    label: "Event Activations",
    shortLabel: "Events",
    description: "Festivals, sponsorships, run clubs & on-premise events",
    venuePlaceholder: "ACL Run Club / Zilker Park",
    targetCountLabel: "Target events",
    illustration: "channel-event",
    pinColor: "#1f5fa8",
    badgeBg: "var(--spark-info-bg)",
    badgeText: "var(--spark-info-ink)",
  },
  field_sampling: {
    key: "field_sampling",
    label: "Field Sampling",
    shortLabel: "Field Sampling",
    description: "Street teams, guerilla drops & high-traffic sampling",
    venuePlaceholder: "Venice Beach Boardwalk",
    targetCountLabel: "Target field drops",
    illustration: "channel-field",
    pinColor: "#a16207",
    badgeBg: "var(--spark-warn-badge-bg)",
    badgeText: "var(--spark-warn-badge-ink)",
  },
  product_seeding: {
    key: "product_seeding",
    label: "Product Seeding / Case Drops",
    shortLabel: "Case Drops",
    description: "Account, buyer & office case drops — no BA staffing needed",
    venuePlaceholder: "Equinox Venice / Buyer Office",
    targetCountLabel: "Target case drops",
    illustration: "channel-seeding",
    pinColor: "#c8501a",
    badgeBg: "rgba(239, 90, 42, 0.13)",
    badgeText: "var(--spark-flag-ink)",
  },
};

export interface PlanStageMeta {
  key: PlanStageKey;
  label: string;
  color: string;
  bg: string;
}

export const PLAN_STAGES: Record<PlanStageKey, PlanStageMeta> = {
  draft: {
    key: "draft",
    label: "Draft",
    color: "var(--spark-text-meta)",
    bg: "rgba(var(--spark-ink-rgb), 0.06)",
  },
  proposed: {
    key: "proposed",
    label: "Proposed",
    color: "var(--spark-flag-ink)",
    bg: "rgba(239, 90, 42, 0.13)",
  },
  active: {
    key: "active",
    label: "Active",
    color: "var(--spark-ok-ink)",
    bg: "var(--spark-ok-bg)",
  },
  completed: {
    key: "completed",
    label: "Completed",
    color: "var(--spark-text-meta)",
    bg: "rgba(var(--spark-ink-rgb), 0.08)",
  },
};

export function isPlanChannelKey(value: string): value is PlanChannelKey {
  return (PLAN_CHANNEL_ORDER as readonly string[]).includes(value);
}

export function normalizeStageKey(raw?: string | null): PlanStageKey {
  const clean = (raw ?? "").trim().toLowerCase();
  if (
    clean === "draft" ||
    clean === "proposed" ||
    clean === "active" ||
    clean === "completed"
  ) {
    return clean;
  }
  return "active";
}

export function parseCasesCount(raw?: string | number | null): number {
  if (raw == null) return 0;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  }
  const m = String(raw).match(/(\d+)/);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Mirror of backend `classify_request_channel`: maps a Request's requestType name
 * (plus optional `casesToBeShipped`) onto one of the 4 canonical plan channels.
 */
export function classifyRequestChannelClient(
  requestTypeName?: string | null,
  casesToBeShipped?: string | null,
): PlanChannelKey {
  const low = (requestTypeName ?? "").trim().toLowerCase();
  if (
    low.includes("seed") ||
    low.includes("case drop") ||
    low.includes("case_drop") ||
    low.includes("drop") ||
    low.includes("gift") ||
    low.includes("influencer") ||
    low.includes("wholesale")
  ) {
    return "product_seeding";
  }
  if (
    low.includes("field") ||
    low.includes("guerilla") ||
    low.includes("street") ||
    low.includes("merchandis")
  ) {
    return "field_sampling";
  }
  if (
    low.includes("event") ||
    low.includes("festival") ||
    low.includes("sponsor") ||
    low.includes("on-premise") ||
    low.includes("on premise") ||
    low.includes("trade show") ||
    low.includes("tradeshow")
  ) {
    return "event_activation";
  }
  if (
    low.includes("retail") ||
    low.includes("demo") ||
    low.includes("store") ||
    low.includes("tasting") ||
    low.includes("sampling")
  ) {
    return "retail";
  }
  if (parseCasesCount(casesToBeShipped) > 0) {
    return "product_seeding";
  }
  return "retail";
}

export function channelIllustrationForKey(
  channel: PlanChannelKey,
): SparkIllustrationKind {
  return PLAN_CHANNELS[channel].illustration;
}

export function channelIllustrationForActivationType(
  requestTypeName?: string | null,
  casesToBeShipped?: string | null,
): SparkIllustrationKind {
  return PLAN_CHANNELS[
    classifyRequestChannelClient(requestTypeName, casesToBeShipped)
  ].illustration;
}

export function targetUnitLabelForChannels(
  channels: readonly string[],
): string {
  const valid = channels.filter(isPlanChannelKey);
  if (valid.length === 1) {
    switch (valid[0]) {
      case "retail":
        return "demos";
      case "event_activation":
        return "events";
      case "field_sampling":
        return "field activations";
      case "product_seeding":
        return "case drops";
    }
  }
  return "activations";
}

export function targetInputLabelForChannels(
  channels: readonly string[],
): string {
  const valid = channels.filter(isPlanChannelKey);
  if (valid.length === 1) {
    return PLAN_CHANNELS[valid[0]].targetCountLabel;
  }
  return "Target activations";
}

export interface PlanRunRateCallout {
  headline: string;
  detail: string;
  tone: "ok" | "warn" | "neutral";
  /** Stops to book each week to reach the goal by the end date. */
  perWeek?: number;
}

function parseIsoDayMs(iso?: string | null): number | null {
  if (!iso) return null;
  const clean = iso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = Date.parse(`${clean}T12:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** Today where the viewer is, as YYYY-MM-DD. The UTC day flips in the afternoon out west. */
export function localDayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function computePlanRunRateCallout(args: {
  planned: number;
  verified: number;
  targetCount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  todayIso?: string;
  unitLabel?: string;
}): PlanRunRateCallout | null {
  const target = args.targetCount ?? null;
  if (!target || target <= 0) return null;

  const unit = args.unitLabel ?? "activations";
  const planned = Math.max(0, args.planned);
  const verified = Math.max(0, args.verified);

  if (verified >= target) {
    return {
      headline: `Goal hit · ${verified} of ${target} ${unit} verified`,
      detail: "All targeted stops have verified field recaps.",
      tone: "ok",
    };
  }

  const remainingToSchedule = Math.max(0, target - planned);
  const todayMs =
    parseIsoDayMs(args.todayIso) ??
    parseIsoDayMs(localDayKey()) ??
    Date.now();
  const endMs = parseIsoDayMs(args.endDate);
  const dayMs = 86_400_000;

  if (remainingToSchedule === 0) {
    const remainingVerify = Math.max(0, target - verified);
    return {
      headline: `Fully scheduled · ${planned} of ${target} ${unit} on the books`,
      detail: `${verified} verified so far, ${remainingVerify} left to execute and recap.`,
      tone: "ok",
    };
  }

  if (endMs !== null) {
    const daysLeft = Math.ceil((endMs - todayMs) / dayMs);
    if (daysLeft <= 0) {
      return {
        headline: `${remainingToSchedule} ${unit} short of ${target} goal`,
        detail: `Plan window ended ${args.endDate?.slice(0, 10)} with ${planned} scheduled (${verified} verified).`,
        tone: "warn",
      };
    }
    const weeksLeft = Math.max(1, Math.ceil(daysLeft / 7));
    const perWeek = Math.ceil(remainingToSchedule / weeksLeft);
    const startMs = parseIsoDayMs(args.startDate);
    let expectedPct = 0;
    if (startMs !== null && endMs > startMs && todayMs > startMs) {
      expectedPct = Math.min(1, (todayMs - startMs) / (endMs - startMs));
    }
    const actualPct = planned / target;
    const behind = expectedPct > 0.25 && actualPct + 0.12 < expectedPct;
    return {
      headline: `Need ${perWeek}/wk over the next ${weeksLeft} wk${weeksLeft === 1 ? "" : "s"} to hit ${target} ${unit}`,
      detail: `${planned} scheduled (${verified} verified) · ${remainingToSchedule} more to book before ${args.endDate?.slice(0, 10)}.`,
      tone: behind ? "warn" : "neutral",
      perWeek,
    };
  }

  return {
    headline: `${remainingToSchedule} ${unit} left to schedule toward ${target} goal`,
    detail: `${planned} on the slate (${verified} verified). Add an end date to calculate weekly pace.`,
    tone: "neutral",
  };
}

export function extractLatLng(
  coords?: readonly number[] | null,
): LatLng | null {
  if (!coords || coords.length < 2) return null;
  const a = Number(coords[0]);
  const b = Number(coords[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  // Standard Spark storage is [lat, lng]; guard against legacy [lng, lat].
  const lat = Math.abs(a) > 90 && Math.abs(b) <= 90 ? b : a;
  const lng = Math.abs(a) > 90 && Math.abs(b) <= 90 ? a : b;
  if (!isPlottable(lat, lng)) return null;
  return { lat, lng };
}

const TRACKING_TAG_RE = /\[Tracking:\s*([^\]]+)\]/i;
const TRACKING_LINE_STRIP_RE = /^\s*\[Tracking:[^\]]*\]\s*$/gim;
const DELIVERY_PROOF_LINE_STRIP_RE = /^\s*\[DeliveryProof:[^\n]*\]\s*$/gim;

export function extractTrackingNote(notes?: string | null): string | null {
  if (!notes) return null;
  const m = notes.match(TRACKING_TAG_RE);
  if (!m) return null;
  const clean = m[1].trim();
  return clean.length > 0 ? clean : null;
}

export function stripTrackingNote(notes?: string | null): string {
  if (!notes) return "";
  return notes
    .replace(TRACKING_LINE_STRIP_RE, "")
    .replace(DELIVERY_PROOF_LINE_STRIP_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface ParsedBulkStopRow {
  venueName: string;
  address: string;
  city: string;
  stateCode: string;
  date: string;
  casesToDrop: number | null;
  onsitePoc: string;
  channel: PlanChannelKey;
  baCount: number | null;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter !== ",") {
    return line.split(delimiter).map((part) => part.trim());
  }
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeParsedDate(raw: string | undefined, fallback: string): string {
  const clean = (raw ?? "").trim();
  if (!clean) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const slash = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slash) {
    const mm = slash[1].padStart(2, "0");
    const dd = slash[2].padStart(2, "0");
    const yyyy = slash[3].length === 2 ? `20${slash[3]}` : slash[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return fallback;
}

const US_STATE_FROM_ADDR_RE = /,\s*([A-Z]{2})(?:\s+\d{5})?\s*$/;

/**
 * Parse spreadsheet/CSV/TSV/pipe lines into structured plan stops.
 * Accepted column order: Venue, Address[, City, State, Date, Cases, POC].
 * Header rows and blank lines are skipped gracefully.
 */
export function parseBulkStopsInput(
  raw: string,
  defaults: {
    fallbackDate: string;
    defaultChannel: PlanChannelKey;
    defaultCases?: number | null;
    defaultBaCount?: number | null;
  },
): { rows: ParsedBulkStopRow[]; skippedLines: number } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: ParsedBulkStopRow[] = [];
  let skippedLines = 0;

  for (const line of lines) {
    const delimiter = line.includes("\t")
      ? "\t"
      : line.includes("|")
        ? "|"
        : ",";
    const cols = splitDelimitedLine(line, delimiter);
    const firstLower = (cols[0] ?? "").toLowerCase();
    const secondLower = (cols[1] ?? "").toLowerCase();
    if (
      (firstLower === "venue" ||
        firstLower === "store" ||
        firstLower === "recipient" ||
        firstLower === "account" ||
        firstLower === "name" ||
        firstLower === "venue name") &&
      (secondLower.includes("address") || secondLower.includes("street"))
    ) {
      continue;
    }

    const venueName = (cols[0] ?? "").trim();
    const address = (cols[1] ?? "").trim();
    if (!venueName || !address) {
      skippedLines += 1;
      continue;
    }

    let city = (cols[2] ?? "").trim();
    let stateCode = (cols[3] ?? "").trim().toUpperCase().slice(0, 2);
    let dateRaw = cols[4];
    let casesRaw = cols[5];
    let pocRaw = cols[6];

    // If user entered only `Venue, Address, Date, Cases` (col[2] looks like a date)
    if (
      city &&
      (/^\d{4}-\d{2}-\d{2}$/.test(city) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(city))
    ) {
      dateRaw = city;
      casesRaw = cols[3];
      pocRaw = cols[4];
      city = "";
      stateCode = "";
    }

    if (!stateCode) {
      const m = address.match(US_STATE_FROM_ADDR_RE);
      if (m) stateCode = m[1];
    }

    const parsedCases =
      casesRaw !== undefined && casesRaw.trim() !== ""
        ? parseCasesCount(casesRaw)
        : (defaults.defaultCases ?? null);

    rows.push({
      venueName,
      address,
      city,
      stateCode,
      date: normalizeParsedDate(dateRaw, defaults.fallbackDate),
      casesToDrop:
        parsedCases && parsedCases > 0
          ? parsedCases
          : defaults.defaultChannel === "product_seeding"
            ? (defaults.defaultCases ?? 1)
            : null,
      onsitePoc: (pocRaw ?? "").trim(),
      channel: defaults.defaultChannel,
      baCount:
        defaults.defaultBaCount !== undefined
          ? defaults.defaultBaCount
          : defaults.defaultChannel === "product_seeding"
            ? 0
            : 1,
    });
  }

  return { rows, skippedLines };
}
