import type { PlanChannelKey, PlanStageKey } from "./planChannels";

export interface PlanStaffingSpec {
  needsBas: boolean;
  basPerActivation: number | null;
  defaultStartTime: string;
  defaultEndTime: string;
  loadInTime: string;
  attireAndRequirements: string;
  assetsAndGear: string;
  staffingScope: string;
}

export const EMPTY_PLAN_STAFFING: PlanStaffingSpec = {
  needsBas: false,
  basPerActivation: null,
  defaultStartTime: "",
  defaultEndTime: "",
  loadInTime: "",
  attireAndRequirements: "",
  assetsAndGear: "",
  staffingScope: "",
};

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
  staffing?: Partial<PlanStaffingSpec> | null;
}

export function defaultStaffingForChannels(
  channels: readonly string[],
): PlanStaffingSpec {
  const valid = normalizeFormChannels(channels);
  const pureSeeding = valid.every((c) => c === "product_seeding");
  if (pureSeeding) {
    return { ...EMPTY_PLAN_STAFFING, needsBas: false };
  }
  const hasFieldOrEvent = valid.some(
    (c) => c === "field_sampling" || c === "event_activation",
  );
  return {
    ...EMPTY_PLAN_STAFFING,
    needsBas: true,
    basPerActivation: hasFieldOrEvent ? 2 : 1,
    defaultStartTime: hasFieldOrEvent ? "11:00" : "12:00",
    defaultEndTime: hasFieldOrEvent ? "15:00" : "16:00",
  };
}

const BA_STAFFING_BLOCK_RE =
  /\n?\[BA Staffing\]\s*\n([\s\S]*?)\n\[\/BA Staffing\]\s*$/i;
const HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function cleanInlineField(raw: string | null | undefined): string {
  return (raw ?? "")
    .replace(/\r?\n+/g, "; ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeHHMM(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim();
  const m = clean.match(HHMM_RE);
  if (!m) return "";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/**
 * Format 24-hour HH:MM shift window (e.g. "11:00", "15:00") as "11:00 AM – 3:00 PM".
 */
export function formatShiftWindowLabel(
  startHHMM?: string | null,
  endHHMM?: string | null,
): string {
  const formatOne = (raw?: string | null): string => {
    const clean = normalizeHHMM(raw);
    if (!clean) return "";
    const [hh, mm] = clean.split(":").map(Number);
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
  };
  const s = formatOne(startHHMM);
  const e = formatOne(endHHMM);
  if (s && e) return `${s} – ${e}`;
  return s || e || "";
}

/**
 * Extract structured `[BA Staffing] ... [/BA Staffing]` metadata from
 * `ActivationPlan.conceptBrief` while returning the clean narrative brief.
 */
export function parsePlanStaffingBrief(rawBrief?: string | null): {
  brief: string;
  staffing: PlanStaffingSpec | null;
} {
  const source = (rawBrief ?? "").trim();
  if (!source) return { brief: "", staffing: null };

  const match = source.match(BA_STAFFING_BLOCK_RE);
  if (!match) {
    return { brief: source, staffing: null };
  }

  const narrative = source.slice(0, match.index).trim();
  const body = match[1] ?? "";
  const spec: PlanStaffingSpec = { ...EMPTY_PLAN_STAFFING, needsBas: true };

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "required" || key === "needs bas" || key === "ignite bas") {
      const low = val.toLowerCase();
      spec.needsBas = !(
        low.startsWith("no") ||
        low === "false" ||
        low === "0" ||
        low.includes("unstaffed")
      );
    } else if (key === "bas per activation" || key === "bas per stop") {
      const n = Number(val.match(/\d+/)?.[0] ?? "");
      if (Number.isFinite(n) && n > 0) {
        spec.basPerActivation = Math.round(n);
      }
    } else if (key === "shift window" || key === "shift") {
      const parts = val.split(/[–-]/).map((p) => p.trim());
      if (parts[0]) spec.defaultStartTime = normalizeHHMM(parts[0]);
      if (parts[1]) spec.defaultEndTime = normalizeHHMM(parts[1]);
    } else if (key === "load-in" || key === "load in") {
      spec.loadInTime = val;
    } else if (
      key === "dress code & requirements" ||
      key === "attire & requirements" ||
      key === "dress code"
    ) {
      spec.attireAndRequirements = val;
    } else if (key === "gear & assets" || key === "assets & gear") {
      spec.assetsAndGear = val;
    } else if (key === "role & scope" || key === "scope") {
      spec.staffingScope = val;
    }
  }

  return { brief: narrative, staffing: spec };
}

/**
 * Serialize clean narrative brief + optional structured `[BA Staffing]` block
 * back into `ActivationPlan.conceptBrief` (zero DB migration required).
 */
export function composePlanStaffingBrief(
  plainBrief: string,
  staffing: PlanStaffingSpec | null | undefined,
  options?: { includeUnstaffedMarker?: boolean },
): string {
  const cleanBrief = parsePlanStaffingBrief(plainBrief).brief;
  if (!staffing) return cleanBrief;

  if (!staffing.needsBas) {
    if (!options?.includeUnstaffedMarker) return cleanBrief;
    const block = ["[BA Staffing]", "Required: No", "[/BA Staffing]"].join(
      "\n",
    );
    return cleanBrief ? `${cleanBrief}\n\n${block}` : block;
  }

  const lines: string[] = ["[BA Staffing]", "Required: Yes"];
  if (
    staffing.basPerActivation != null &&
    Number.isFinite(staffing.basPerActivation) &&
    staffing.basPerActivation > 0
  ) {
    lines.push(
      `BAs per activation: ${Math.round(staffing.basPerActivation)}`,
    );
  }
  const start = normalizeHHMM(staffing.defaultStartTime);
  const end = normalizeHHMM(staffing.defaultEndTime);
  if (start || end) {
    lines.push(`Shift window: ${start || "12:00"}–${end || "16:00"}`);
  }
  const loadIn = cleanInlineField(staffing.loadInTime);
  if (loadIn) lines.push(`Load-in: ${loadIn}`);
  const attire = cleanInlineField(staffing.attireAndRequirements);
  if (attire) lines.push(`Dress code & requirements: ${attire}`);
  const gear = cleanInlineField(staffing.assetsAndGear);
  if (gear) lines.push(`Gear & assets: ${gear}`);
  const scope = cleanInlineField(staffing.staffingScope);
  if (scope) lines.push(`Role & scope: ${scope}`);
  lines.push("[/BA Staffing]");

  const block = lines.join("\n");
  return cleanBrief ? `${cleanBrief}\n\n${block}` : block;
}

/**
 * Combine plan-level attire/requirements and BA role scope into a concise
 * default string for a stop's `additionalTeamDetails` field.
 */
export function buildAdditionalTeamDetailsFromStaffing(
  staffing?: PlanStaffingSpec | null,
): string {
  if (!staffing || !staffing.needsBas) return "";
  const parts: string[] = [];
  const attire = staffing.attireAndRequirements.trim();
  const scope = staffing.staffingScope.trim();
  if (attire) parts.push(`Attire / requirements: ${attire}`);
  if (scope) parts.push(`Role & scope: ${scope}`);
  return parts.join("\n");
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
      staffing: {
        needsBas: true,
        basPerActivation: 1,
        defaultStartTime: "12:00",
        defaultEndTime: "16:00",
        loadInTime: "30 min prior",
        attireAndRequirements: "",
        assetsAndGear: "Folding demo table, branded tablecloth, sample cups",
        staffingScope:
          "Run in-store tastings, drive unit conversion, capture shelf & display photos",
      },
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
      staffing: {
        needsBas: false,
      },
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
      staffing: {
        needsBas: true,
        basPerActivation: 2,
        defaultStartTime: "11:00",
        defaultEndTime: "15:00",
        loadInTime: "45 min prior",
        attireAndRequirements:
          "Brand tee + black bottoms, closed-toe shoes",
        assetsAndGear:
          "10x10 branded tent, 6ft folding table, cooler + ice, sample cups",
        staffingScope:
          "High-energy cold sampling, crowd engagement, event photos & recap log",
      },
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
      staffing: {
        needsBas: true,
        basPerActivation: 2,
        defaultStartTime: "12:00",
        defaultEndTime: "16:00",
        loadInTime: "30 min prior",
        attireAndRequirements: "Brand attire + clean black bottoms",
        assetsAndGear:
          "Demo table, branded tablecloth, cooler + ice, sampling kit",
        staffingScope:
          "Staff retail demos, street-team sampling & anchor events alongside seeded case drops",
      },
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
