import type { TalentSource } from "./talentDisplay";
import type { AmbassadorReadiness } from "./talentReadinessClient";

export type TalentTier = "CAPTAIN" | "TOP" | "RISING" | "NEW";

export const TIER_LABEL: Record<TalentTier, string> = {
  CAPTAIN: "Captain",
  TOP: "Top",
  RISING: "Rising",
  NEW: "New",
};

export const TIER_CHIP: Record<TalentTier, string> = {
  CAPTAIN: "chip chip-lime",
  TOP: "chip chip-lime",
  RISING: "chip chip-sky",
  NEW: "chip chip-muted",
};

export type TalentDirectoryView = "table" | "cards";

export type TalentSegment =
  | "all"
  | "ready"
  | "missing_compliance"
  | "brand_certified"
  | "in_college";

export interface TalentDirectoryRow {
  id: string;
  uuid: string;
  name: string;
  /** Contactable email only — "" for a walk-up placeholder. */
  email: string;
  phone: string;
  source: TalentSource;
  homeCity: string;
  /** Unparsed address string preserved for deterministic state/timezone lookup. */
  rawAddress: string;
  initials: string;
  location: string;
  college: string;
  inCollege: boolean;
  headshotUrl: string | null;
  rating: number | null;
  jobs: number | null;
  tier: TalentTier;
  isActive: boolean;
  isWalkup: boolean;
}

export const TALENT_VIEW_STORAGE_KEY = "@spark.talent.view";

/**
 * Resolve initial Table / Cards view preference:
 * respects `@spark.talent.view` in localStorage when set, otherwise defaults
 * to `"table"` on desktop (`>= 1024px`) and `"cards"` on narrower screens.
 */
export function getInitialTalentView(
  viewportWidth?: number,
): TalentDirectoryView {
  if (typeof localStorage !== "undefined") {
    try {
      const saved = localStorage.getItem(TALENT_VIEW_STORAGE_KEY);
      if (saved === "table" || saved === "cards") return saved;
    } catch {
      /* ignore storage errors */
    }
  }
  const width =
    typeof viewportWidth === "number"
      ? viewportWidth
      : typeof window !== "undefined"
        ? window.innerWidth
        : 1280;
  return width >= 1024 ? "table" : "cards";
}

export function persistTalentView(view: TalentDirectoryView): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(TALENT_VIEW_STORAGE_KEY, view);
  } catch {
    /* ignore storage errors */
  }
}

export type UsTimezoneAbbr = "PT" | "MT" | "CT" | "ET" | "AKT" | "HT";

const STATE_CODE_TO_TZ: Record<string, UsTimezoneAbbr> = {
  // Pacific
  CA: "PT",
  NV: "PT",
  OR: "PT",
  WA: "PT",
  // Mountain
  AZ: "MT",
  CO: "MT",
  ID: "MT",
  MT: "MT",
  NM: "MT",
  UT: "MT",
  WY: "MT",
  // Central
  AL: "CT",
  AR: "CT",
  IA: "CT",
  IL: "CT",
  KS: "CT",
  LA: "CT",
  MN: "CT",
  MO: "CT",
  MS: "CT",
  ND: "CT",
  NE: "CT",
  OK: "CT",
  SD: "CT",
  TN: "CT",
  TX: "CT",
  WI: "CT",
  // Eastern
  CT: "ET",
  DC: "ET",
  DE: "ET",
  FL: "ET",
  GA: "ET",
  IN: "ET",
  KY: "ET",
  MA: "ET",
  MD: "ET",
  ME: "ET",
  MI: "ET",
  NC: "ET",
  NH: "ET",
  NJ: "ET",
  NY: "ET",
  OH: "ET",
  PA: "ET",
  RI: "ET",
  SC: "ET",
  VA: "ET",
  VT: "ET",
  WV: "ET",
  // Alaska & Hawaii
  AK: "AKT",
  HI: "HT",
};

const STATE_NAME_TO_TZ: ReadonlyArray<readonly [RegExp, UsTimezoneAbbr]> = [
  [/\b(?:california|nevada|oregon|washington)\b/i, "PT"],
  [/\b(?:arizona|colorado|idaho|montana|new mexico|utah|wyoming)\b/i, "MT"],
  [
    /\b(?:alabama|arkansas|iowa|illinois|kansas|louisiana|minnesota|missouri|mississippi|north dakota|nebraska|oklahoma|south dakota|tennessee|texas|wisconsin)\b/i,
    "CT",
  ],
  [
    /\b(?:connecticut|district of columbia|delaware|florida|georgia|indiana|kentucky|massachusetts|maryland|maine|michigan|north carolina|new hampshire|new jersey|new york|ohio|pennsylvania|rhode island|south carolina|virginia|vermont|west virginia)\b/i,
    "ET",
  ],
  [/\balaska\b/i, "AKT"],
  [/\bhawaii\b/i, "HT"],
];

const CITY_OR_METRO_TO_TZ: ReadonlyArray<readonly [RegExp, UsTimezoneAbbr]> = [
  [
    /\b(?:los angeles|san francisco|san diego|san jose|sacramento|oakland|seattle|tacoma|portland|las vegas|reno|socal|norcal|bay area|orange county|santa monica|beverly hills|anaheim)\b/i,
    "PT",
  ],
  [
    /\b(?:denver|boulder|colorado springs|phoenix|scottsdale|tempe|tucson|salt lake city|albuquerque|boise|santa fe)\b/i,
    "MT",
  ],
  [
    /\b(?:austin|dallas|houston|san antonio|fort worth|dfw|chicago|nashville|memphis|new orleans|minneapolis|st\.?\s*paul|kansas city|st\.?\s*louis|milwaukee|madison|oklahoma city|tulsa|omaha|des moines|birmingham|baton rouge|little rock)\b/i,
    "CT",
  ],
  [
    /\b(?:new york|nyc|brooklyn|manhattan|queens|bronx|miami|orlando|tampa|jacksonville|fort lauderdale|atlanta|boston|cambridge|philadelphia|pittsburgh|charlotte|raleigh|durham|detroit|cleveland|columbus|cincinnati|indianapolis|baltimore|richmond|charleston|savannah|washington\s*d\.?c\.?|dmv|tri-state)\b/i,
    "ET",
  ],
  [/\b(?:honolulu|maui|oahu|kauai)\b/i, "HT"],
  [/\b(?:anchorage|fairbanks|juneau)\b/i, "AKT"],
];

function inferTimezoneFromSingleString(raw: string): UsTimezoneAbbr | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip trailing "· Brand Name" so brand names never confuse state detection.
  const placeSegment = trimmed.split("·")[0]?.trim() || trimmed;

  // 1) Comma-preceded 2-letter state code (handles both "Austin, TX" and "Austin, tx 78701").
  const commaMatches = Array.from(
    placeSegment.matchAll(/,\s*([A-Za-z]{2})(?=$|[\s,.)/-]|(?:\s+\d{5}))/g),
  );
  for (let i = commaMatches.length - 1; i >= 0; i--) {
    const code = commaMatches[i]?.[1]?.toUpperCase() ?? "";
    if (code in STATE_CODE_TO_TZ) {
      return STATE_CODE_TO_TZ[code];
    }
  }

  // 2) Uppercase standalone 2-letter state code (scan right-to-left so "LA, CA" -> CA).
  const upperMatches = Array.from(
    placeSegment.matchAll(/(?:^|[\s,(/])([A-Z]{2})(?=$|[\s,.)/-])/g),
  );
  for (let i = upperMatches.length - 1; i >= 0; i--) {
    const code = upperMatches[i]?.[1] ?? "";
    if (code === "US") continue;
    if (code in STATE_CODE_TO_TZ) {
      return STATE_CODE_TO_TZ[code];
    }
  }

  // 3) Full US state names (Washington DC checked before Washington state).
  if (/\bwashington[\s,]+d\.?c\.?\b/i.test(placeSegment)) {
    return "ET";
  }
  for (const [pattern, tz] of STATE_NAME_TO_TZ) {
    if (pattern.test(placeSegment)) return tz;
  }

  // 4) Major US metro / city names as deterministic fallback.
  for (const [pattern, tz] of CITY_OR_METRO_TO_TZ) {
    if (pattern.test(placeSegment)) return tz;
  }

  return null;
}

/**
 * Deterministically derive a US timezone abbreviation (`PT`, `MT`, `CT`, `ET`,
 * `AKT`, `HT`) from a city/state market label or free-text address.
 */
export function inferUsTimezoneFromLocation(
  location: string | null | undefined,
  fallbackAddress?: string | null,
): UsTimezoneAbbr | null {
  if (location) {
    const fromLocation = inferTimezoneFromSingleString(location);
    if (fromLocation) return fromLocation;
  }
  if (fallbackAddress) {
    return inferTimezoneFromSingleString(fallbackAddress);
  }
  return null;
}

/**
 * Filter a loaded talent roster by the active segment tab.
 */
export function filterTalentBySegment(
  rows: readonly TalentDirectoryRow[],
  segment: TalentSegment,
  readinessById: ReadonlyMap<string, AmbassadorReadiness>,
): TalentDirectoryRow[] {
  switch (segment) {
    case "ready":
      return rows.filter(
        (r) => readinessById.get(r.id)?.isComplianceReady === true,
      );
    case "missing_compliance":
      return rows.filter(
        (r) => readinessById.get(r.id)?.isComplianceReady === false,
      );
    case "in_college":
      return rows.filter((r) => r.inCollege);
    case "brand_certified":
      return [...rows];
    case "all":
    default:
      return [...rows];
  }
}

export interface TalentSegmentCounts {
  all: number;
  ready: number | null;
  missing_compliance: number | null;
  brand_certified: number | null;
  in_college: number;
}

/**
 * Compute live counts for each segment tab on the currently loaded roster.
 * Returns `null` for compliance counts while readiness hasn't resolved yet so
 * tabs don't flash misleading zeros.
 */
export function computeTalentSegmentCounts(
  rows: readonly TalentDirectoryRow[],
  readinessById: ReadonlyMap<string, AmbassadorReadiness>,
  options: {
    readinessLoaded: boolean;
    brandCertifiedOnly: boolean;
    hasTenant: boolean;
  },
): TalentSegmentCounts {
  let readyCount = 0;
  let missingCount = 0;
  let inCollegeCount = 0;
  let resolvedCount = 0;
  let noMissingCertCount = 0;

  for (const row of rows) {
    if (row.inCollege) inCollegeCount += 1;
    const rd = readinessById.get(row.id);
    if (rd) {
      resolvedCount += 1;
      if (rd.isComplianceReady) readyCount += 1;
      else missingCount += 1;
      if (!rd.missingBrandCert) noMissingCertCount += 1;
    }
  }

  const hasReadinessCounts =
    rows.length === 0 || options.readinessLoaded || resolvedCount > 0;

  return {
    all: rows.length,
    ready: hasReadinessCounts ? readyCount : null,
    missing_compliance: hasReadinessCounts ? missingCount : null,
    brand_certified: options.brandCertifiedOnly
      ? rows.length
      : options.hasTenant && hasReadinessCounts && resolvedCount > 0
        ? noMissingCertCount
        : null,
    in_college: inCollegeCount,
  };
}

export interface ComplianceBadgeItem {
  key: string;
  label: string;
  tone: "ready" | "warn";
}

export interface ComplianceBadgeSummary {
  badges: ComplianceBadgeItem[];
  tooltip: string;
}

/**
 * Turn an `AmbassadorReadiness` record into concise scannable badges plus a
 * full tooltip listing every item in `readinessMissing`.
 */
export function describeComplianceBadges(
  readiness: AmbassadorReadiness,
): ComplianceBadgeSummary {
  if (readiness.isComplianceReady) {
    return {
      badges: [{ key: "ready", label: "Ready", tone: "ready" }],
      tooltip: "Compliance ready — cleared to book",
    };
  }

  const badges: ComplianceBadgeItem[] = [];
  if (readiness.missingIca) {
    badges.push({ key: "ica", label: "Missing ICA", tone: "warn" });
  }
  if (readiness.missingWingspan) {
    badges.push({ key: "wingspan", label: "No Wingspan", tone: "warn" });
  }
  if (readiness.missingBrandCert) {
    badges.push({ key: "cert", label: "Cert needed", tone: "warn" });
  }

  const flagCount = badges.length;
  const totalMissing = readiness.readinessMissing.length;
  if (flagCount === 0) {
    badges.push({
      key: "other",
      label: totalMissing === 1 ? "1 doc needed" : "Docs needed",
      tone: "warn",
    });
  } else if (totalMissing > flagCount) {
    const extra = totalMissing - flagCount;
    badges.push({
      key: "extra",
      label: `+${extra} more`,
      tone: "warn",
    });
  }

  const tooltip =
    totalMissing > 0
      ? `Missing compliance: ${readiness.readinessMissing.join(" · ")}`
      : `Missing compliance: ${badges.map((b) => b.label).join(" · ")}`;

  return { badges, tooltip };
}

/**
 * Format feedback toast copy after `sendBulkReadinessNudge` completes.
 */
export function formatReadinessNudgeToast(
  result: {
    success: boolean;
    message: string;
    sentCount: number;
    skippedCount: number;
  },
  knownReadyCount?: number,
): { message: string; tone: "success" | "info" | "error" } {
  if (!result.success) {
    return {
      message:
        result.message || "Could not send readiness reminders. Please try again.",
      tone: "error",
    };
  }
  if (result.sentCount > 0) {
    const ambNoun = result.sentCount === 1 ? "ambassador" : "ambassadors";
    const skipPart =
      result.skippedCount > 0
        ? knownReadyCount != null && knownReadyCount === result.skippedCount
          ? ` (${result.skippedCount} already ready)`
          : ` (${result.skippedCount} skipped)`
        : "";
    return {
      message: `Sent readiness reminders to ${result.sentCount} ${ambNoun}${skipPart}.`,
      tone: "success",
    };
  }
  return {
    message:
      result.message ||
      "No readiness reminders sent — selected ambassadors are already ready or lack contact info.",
    tone: "info",
  };
}

/** RFC-4180 CSV field escaping. */
export function escapeCsvCell(
  value: string | number | null | undefined,
): string {
  if (value == null) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const TALENT_CSV_HEADERS = [
  "Name",
  "Email",
  "Phone",
  "Location",
  "Timezone",
  "Tier",
  "Rating",
  "Gigs",
  "Compliance Status",
  "Missing Items",
] as const;

/**
 * Build RFC-4180 CSV content for the selected ambassadors.
 */
export function buildTalentCsv(
  rows: readonly TalentDirectoryRow[],
  readinessById: ReadonlyMap<string, AmbassadorReadiness>,
): string {
  const lines: string[] = [TALENT_CSV_HEADERS.join(",")];
  for (const row of rows) {
    const tz = inferUsTimezoneFromLocation(row.location, row.rawAddress) ?? "";
    const rd = readinessById.get(row.id);
    const complianceStatus = rd
      ? rd.isComplianceReady
        ? "Ready"
        : "Missing Compliance"
      : "Unknown";
    const missingItems = rd?.readinessMissing?.join("; ") ?? "";
    const ratingStr =
      row.rating != null && row.rating > 0 ? row.rating.toFixed(1) : "";
    const gigsStr = row.jobs != null ? String(row.jobs) : "";

    lines.push(
      [
        row.name,
        row.email,
        row.phone,
        row.location,
        tz,
        row.tier,
        ratingStr,
        gigsStr,
        complianceStatus,
        missingItems,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
}

/**
 * Trigger a pure client-side RFC-4180 CSV download of the selected ambassadors
 * and return the serialized CSV text.
 */
export function exportTalentCsv(
  rows: readonly TalentDirectoryRow[],
  readinessById: ReadonlyMap<string, AmbassadorReadiness>,
  filename?: string,
): string {
  const csv = buildTalentCsv(rows, readinessById);
  if (
    typeof document !== "undefined" &&
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    const today = new Date().toISOString().slice(0, 10);
    const outName = filename || `spark-talent-${today}.csv`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", outName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
  return csv;
}
