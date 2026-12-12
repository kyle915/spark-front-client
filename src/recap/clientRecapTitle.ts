/**
 * Client-facing recap title hygiene helper.
 *
 * Strips internal Ignite operational prefixes, bracketed/parenthetical tags,
 * redundant workspace brand prefixes, and boilerplate template suffixes so
 * brand partners see clean store / venue / activation titles on cards, detail
 * pages, and shared public leave-behinds.
 *
 * Internal Ignite admin/ops views should NOT call this helper — ops keeps the
 * raw operational title intact.
 */

export type FormatClientSafeRecapTitleOptions = {
  brandName?: string | null;
  retailerName?: string | null;
  locationLabel?: string | null;
};

const PLACEHOLDER_VALUES = new Set(["-", "–", "—", "n/a", "none", "tbd"]);

function cleanCandidate(value: string | null | undefined): string {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return "";
  return trimmed;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeBrandCompare(value: string): string {
  return value
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const INTERNAL_TAG_CONTENT_RE =
  /^(?:walk[\s-]?up|walk[\s-]?in|no[\s-]?clock(?:\s*[-–—]?\s*in)?|internal(?:\s+only)?|ops(?:\s+only)?|rescheduled|test|qa|draft|wip|3p|3rd\s+party|third\s+party|agency|import(?:ed)?(?:\s+from\s+connecteam)?|connecteam|staff(?:\s+only)?|admin(?:\s+only)?|manual|backfill|offline|dup(?:licate)?|mab|ign|ighn|ignite|(?:ops|op|ign|ighn|mab|req|evt|rec|task|tkt|wo)[-_\s#]*\d+[a-z0-9-]*)$/i;

function stripBracketedInternalTags(input: string): string {
  // Strip square-bracketed internal tags like [WALKUP], [OPS-123], [INTERNAL], [MAB], [RESCHEDULED], [TEST]
  let out = input.replace(/\[([^\]]+)\]/g, (match, inner: string) =>
    INTERNAL_TAG_CONTENT_RE.test(inner.trim()) ? " " : match,
  );
  // Strip parenthetical internal markers like (Internal), (Walk-up), (Walk-in), (No-Clock)
  // while preserving genuine location details like (Austin, TX) or (Westheimer).
  out = out.replace(/\(([^)]+)\)/g, (match, inner: string) =>
    INTERNAL_TAG_CONTENT_RE.test(inner.trim()) ? " " : match,
  );
  return out;
}

const LEADING_INTERNAL_PREFIX_RES: readonly RegExp[] = [
  // Leading raw date prefixes (e.g. "12/10/2026 - ", "2026-12-10 — ", "Dec 10, 2026 · ")
  // that truncate venue names right above the structured Event Date line.
  /^\d{1,2}\/\d{1,2}\/\d{2,4}\s*[-–—|·:]\s+/i,
  /^\d{4}-\d{2}-\d{2}\s*[-–—|·:]\s+/i,
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:,\s*\d{4})?\s*[-–—|·:]\s+/i,
  // Walk-up / walk-in prefixes: WALKUP:, WALK-UP:, WALK-UP -, WALK-IN:
  /^(?:walk[\s-]?up|walk[\s-]?in)(?:\s*[:\-–—|·]\s*|\s+)/i,
  // Numbered ops/Ignite ID prefixes: IGN-412 - , IGHN-77 | , OP-1234 - , OPS-123:
  /^(?:ign|ighn|ops?|req|evt)[-_\s#]*\d+[a-z0-9-]*(?:\s*[:\-–—|·/]\s*|\s+)/i,
  // Bare IGN- / IGHN- prefixes directly before a title
  /^(?:ign|ighn)-\s*/i,
  // Ignite / Ignite Productions prefixes
  /^ignite(?:\s+productions)?\s*[:\-–—|·/]\s*/i,
  // Connecteam import boilerplate
  /^imported\s+from\s+connecteam(?:\s*[:\-–—|·/]\s*|$)/i,
  // Leading activation / template type prefixes when separated by a delimiter
  /^(?:retail\s+sampling(?:\s+recap)?|event\s+activation(?:\s+recap)?|event\s+recap|field\s+recap|custom\s+recap|sampling\s+recap|activation\s+recap|demo\s+recap|on[\s-]?premise(?:\s+recap)?|product\s+seeding(?:\s+recap)?|guer+illa(?:\s+sampling|\s+recap)?|walk[\s-]?up\s+recap|demo)\s*[:\-–—|·]\s*/i,
];

function stripLeadingInternalPrefixes(input: string): string {
  let out = input;
  for (const re of LEADING_INTERNAL_PREFIX_RES) {
    out = out.replace(re, "");
  }
  return out;
}

function stripLeadingBrandPrefix(
  input: string,
  brandName: string | null | undefined,
): string {
  const brand = cleanCandidate(brandName);
  if (!brand) return input;
  const tokens = brand.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return input;
  const brandPattern = tokens
    .map((token) => {
      const bare = token.replace(/\.+$/, "");
      return `${escapeRegExp(bare)}\\.?`;
    })
    .join("\\s+");
  const re = new RegExp(`^${brandPattern}\\s*(?:[-–—|·:]|/)\\s*`, "i");
  const next = input.replace(re, "");
  return next !== input && trimOrphanDelimiters(next).length > 0 ? next : input;
}

const TRAILING_TEMPLATE_SUFFIX_RE =
  /\s*[-–—|·:]\s*(?:(?:retail\s+sampling|event\s+activation|on[\s-]?premise|product\s+seeding|seeding|guer+illa(?:\s+sampling)?|event|field|custom|sampling|activation|demo|walk[\s-]?up|walk[\s-]?in|costco\s+roadshow|roadshow)\s+recap|retail\s+sampling|event\s+activation|on[\s-]?premise|product\s+seeding|recap|demo)\s*$/i;

function stripTrailingTemplateSuffix(input: string): string {
  return input.replace(TRAILING_TEMPLATE_SUFFIX_RE, "");
}

function trimOrphanDelimiters(input: string): string {
  return input
    .replace(/\s+/g, " ")
    .replace(/\s*([-–—|·:])\s*(?:[-–—|·:]\s*)+/g, " $1 ")
    .replace(/^[\s\-–—|·:/]+/, "")
    .replace(/[\s\-–—|·:/]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const BARE_BOILERPLATE_TITLE_RE =
  /^(?:(?:retail\s+sampling|event\s+activation|on[\s-]?premise|product\s+seeding|seeding|guer+illa(?:\s+sampling)?|event|field|custom|sampling|activation|demo|walk[\s-]?up|walk[\s-]?in|costco\s+roadshow|roadshow)\s+recap|retail\s+sampling|event\s+activation|on[\s-]?premise|product\s+seeding|recap|demo|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})$/i;

export function formatClientSafeRecapTitle(
  rawTitle: string | null | undefined,
  opts?: FormatClientSafeRecapTitleOptions,
): string {
  const fallbackRetailer = cleanCandidate(opts?.retailerName);
  const fallbackLocation = cleanCandidate(opts?.locationLabel);
  const rawTrimmed = (rawTitle ?? "").replace(/\s+/g, " ").trim();

  if (!rawTrimmed) {
    return fallbackRetailer || fallbackLocation || "";
  }

  let current = rawTrimmed;
  for (let pass = 0; pass < 6; pass += 1) {
    const prev = current;
    current = stripBracketedInternalTags(current);
    current = trimOrphanDelimiters(current);
    current = stripLeadingInternalPrefixes(current);
    current = trimOrphanDelimiters(current);
    current = stripTrailingTemplateSuffix(current);
    current = trimOrphanDelimiters(current);
    current = stripLeadingBrandPrefix(current, opts?.brandName);
    current = trimOrphanDelimiters(current);
    if (current === prev) break;
  }

  // If stripping boilerplate left only the brand name itself or a generic
  // recap label (e.g. "Liquid Death — Event Recap" → "Liquid Death"), prefer
  // a specific store or location label when one is available.
  const brandClean = cleanCandidate(opts?.brandName);
  const isBareBrand =
    Boolean(current && brandClean) &&
    normalizeBrandCompare(current) === normalizeBrandCompare(brandClean);
  const isBareBoilerplate = Boolean(current) && BARE_BOILERPLATE_TITLE_RE.test(current);
  if ((isBareBrand || isBareBoilerplate) && (fallbackRetailer || fallbackLocation)) {
    return fallbackRetailer || fallbackLocation;
  }

  if (!current) {
    return fallbackRetailer || fallbackLocation || rawTrimmed;
  }

  return current;
}
