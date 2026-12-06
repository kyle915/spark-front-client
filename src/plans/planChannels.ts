import { isPlottable, type LatLng } from "@/shared/map/mapFit";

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
  venuePlaceholder: string;
  targetCountLabel: string;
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
    venuePlaceholder: "Whole Foods Market — South Lamar",
    targetCountLabel: "Target retail demos",
    pinColor: "#00795c",
    badgeBg: "rgba(0, 121, 92, 0.12)",
    badgeText: "#00795c",
  },
  event_activation: {
    key: "event_activation",
    label: "Event Activations",
    shortLabel: "Events",
    venuePlaceholder: "ACL Run Club / Zilker Park",
    targetCountLabel: "Target events",
    pinColor: "#1f5fa8",
    badgeBg: "rgba(31, 95, 168, 0.12)",
    badgeText: "#1f5fa8",
  },
  field_sampling: {
    key: "field_sampling",
    label: "Field Sampling",
    shortLabel: "Field Sampling",
    venuePlaceholder: "Venice Beach Boardwalk",
    targetCountLabel: "Target field drops",
    pinColor: "#a16207",
    badgeBg: "rgba(161, 98, 7, 0.13)",
    badgeText: "#a16207",
  },
  product_seeding: {
    key: "product_seeding",
    label: "Product Seeding / Case Drops",
    shortLabel: "Case Drops",
    venuePlaceholder: "Equinox Venice / Buyer Office",
    targetCountLabel: "Target case drops",
    pinColor: "#c8501a",
    badgeBg: "rgba(200, 80, 26, 0.12)",
    badgeText: "#c8501a",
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
    color: "var(--spark-orange, #c8501a)",
    bg: "rgba(200, 80, 26, 0.12)",
  },
  active: {
    key: "active",
    label: "Active",
    color: "var(--spark-ok-ink, #00795c)",
    bg: "rgba(0, 121, 92, 0.12)",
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
    low.includes("drop")
  ) {
    return "product_seeding";
  }
  if (
    low.includes("field") ||
    low.includes("guerilla") ||
    low.includes("street")
  ) {
    return "field_sampling";
  }
  if (
    low.includes("event") ||
    low.includes("festival") ||
    low.includes("sponsor") ||
    low.includes("on-premise") ||
    low.includes("on premise")
  ) {
    return "event_activation";
  }
  if (
    low.includes("retail") ||
    low.includes("demo") ||
    low.includes("store")
  ) {
    return "retail";
  }
  if (parseCasesCount(casesToBeShipped) > 0) {
    return "product_seeding";
  }
  return "retail";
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
}

function parseIsoDayMs(iso?: string | null): number | null {
  if (!iso) return null;
  const clean = iso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = Date.parse(`${clean}T12:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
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
    parseIsoDayMs(new Date().toISOString().slice(0, 10)) ??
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
