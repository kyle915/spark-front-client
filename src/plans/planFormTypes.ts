import type { PlanChannelKey, PlanStageKey } from "./planChannels";

export interface PlanFormInitialValues {
  name?: string;
  conceptBrief?: string;
  startDate?: string;
  endDate?: string;
  markets?: readonly string[];
  activationTypes?: readonly string[];
  stage?: string;
  targetCount?: number | null;
  targetSamples?: number | null;
  targetUnitsSold?: number | null;
  targetCases?: number | null;
  budgetDollars?: number | null;
  focusRetailers?: readonly string[];
  focusSkus?: readonly string[];
  ownerId?: string | null;
  templateKey?: string;
}

export type PlanDatePresetKey =
  | "next_30d"
  | "next_60d"
  | "this_month"
  | "next_month"
  | "next_quarter";

export interface PlanDatePresetOption {
  key: PlanDatePresetKey;
  label: string;
}

export const PLAN_DATE_PRESETS: readonly PlanDatePresetOption[] = [
  { key: "next_30d", label: "Next 30d" },
  { key: "next_60d", label: "Next 60d" },
  { key: "this_month", label: "This month" },
  { key: "next_month", label: "Next month" },
  { key: "next_quarter", label: "Next quarter" },
] as const;

function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computePlanDatePreset(
  key: PlanDatePresetKey,
  baseDate: Date = new Date(),
): { startDate: string; endDate: string } {
  const y = baseDate.getFullYear();
  const m = baseDate.getMonth();
  const day = baseDate.getDate();

  switch (key) {
    case "next_30d":
      return {
        startDate: formatLocalIsoDate(new Date(y, m, day)),
        endDate: formatLocalIsoDate(new Date(y, m, day + 30)),
      };
    case "next_60d":
      return {
        startDate: formatLocalIsoDate(new Date(y, m, day)),
        endDate: formatLocalIsoDate(new Date(y, m, day + 60)),
      };
    case "this_month":
      return {
        startDate: formatLocalIsoDate(new Date(y, m, 1)),
        endDate: formatLocalIsoDate(new Date(y, m + 1, 0)),
      };
    case "next_month":
      return {
        startDate: formatLocalIsoDate(new Date(y, m + 1, 1)),
        endDate: formatLocalIsoDate(new Date(y, m + 2, 0)),
      };
    case "next_quarter": {
      const nextQStartMonth = Math.floor(m / 3) * 3 + 3;
      return {
        startDate: formatLocalIsoDate(new Date(y, nextQStartMonth, 1)),
        endDate: formatLocalIsoDate(new Date(y, nextQStartMonth + 3, 0)),
      };
    }
  }
}

const ISO_DATE_PARAM_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse `/plans?newPlan=1&planName=...&startDate=...&endDate=...&targetCount=...&retailers=...&brief=...`
 * used by "Turn Top Stores into Next Month's Wave" CTAs to open PlanFormSheet pre-filled.
 */
export function parseNewPlanPrefillParams(
  searchParams: URLSearchParams,
): PlanFormInitialValues | null {
  if (searchParams.get("newPlan") !== "1") return null;
  const planName = (searchParams.get("planName") ?? "").trim();
  const startDate = (searchParams.get("startDate") ?? "").trim();
  const endDate = (searchParams.get("endDate") ?? "").trim();
  const brief = (searchParams.get("brief") ?? "").trim();
  const rawCount = Number(searchParams.get("targetCount") ?? "");
  const retailers = (searchParams.get("retailers") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    name: planName || undefined,
    conceptBrief: brief || undefined,
    startDate: ISO_DATE_PARAM_RE.test(startDate) ? startDate : undefined,
    endDate: ISO_DATE_PARAM_RE.test(endDate) ? endDate : undefined,
    targetCount:
      Number.isFinite(rawCount) && rawCount >= 1 ? Math.round(rawCount) : undefined,
    focusRetailers: retailers.length > 0 ? retailers : undefined,
    activationTypes: ["retail"],
  };
}

export function stripNewPlanPrefillParams(
  searchParams: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(searchParams);
  next.delete("newPlan");
  next.delete("planName");
  next.delete("startDate");
  next.delete("endDate");
  next.delete("targetCount");
  next.delete("retailers");
  next.delete("brief");
  return next;
}

export interface PlanTemplatePreset {
  key: string;
  label: string;
  description: string;
  values: PlanFormInitialValues;
}

export const PLAN_TEMPLATE_PRESETS: readonly PlanTemplatePreset[] = [
  {
    key: "retail_push",
    label: "Retail Demo Wave",
    description: "In-store demos with sample & conversion goals",
    values: {
      name: "",
      conceptBrief:
        "High-velocity retail demo push across priority grocery accounts.",
      activationTypes: ["retail"],
      stage: "active",
      targetCount: 20,
      targetSamples: 4000,
      targetUnitsSold: 600,
    },
  },
  {
    key: "case_drop_blitz",
    label: "Buyer & Office Case Drops",
    description: "Unstaffed product seeding & case drops with delivery tracking",
    values: {
      name: "",
      conceptBrief:
        "Targeted case drops to retail buyers, studios, and VIP offices.",
      activationTypes: ["product_seeding"],
      stage: "active",
      targetCount: 25,
      targetCases: 50,
    },
  },
  {
    key: "event_field_launch",
    label: "Market Launch (Events + Field)",
    description: "Run clubs, sponsorships, and street-team sampling",
    values: {
      name: "",
      conceptBrief:
        "Multi-channel market launch pairing anchor events with street-team sampling.",
      activationTypes: ["event_activation", "field_sampling"],
      stage: "proposed",
      targetCount: 12,
      targetSamples: 8000,
    },
  },
  {
    key: "omnichannel",
    label: "Full Multi-Channel Campaign",
    description: "Retail demos, events, field sampling, and case drops together",
    values: {
      name: "",
      conceptBrief:
        "Coordinated retail, event, field, and case-drop blitz for maximum velocity.",
      activationTypes: [
        "retail",
        "event_activation",
        "field_sampling",
        "product_seeding",
      ],
      stage: "proposed",
      targetCount: 30,
      targetSamples: 10000,
      targetCases: 60,
    },
  },
] as const;

export function parseCsvValues(csv: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of csv.split(",")) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizeFormChannels(
  raw?: readonly string[],
): PlanChannelKey[] {
  const valid = (raw ?? []).filter(
    (c): c is PlanChannelKey =>
      c === "retail" ||
      c === "event_activation" ||
      c === "field_sampling" ||
      c === "product_seeding",
  );
  return valid.length > 0 ? valid : ["retail"];
}

export function normalizeFormStage(raw?: string | null): PlanStageKey {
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
