import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle";

export type EventDisplayTitleInput = {
  rawName?: string | null;
  retailerName?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  brandName?: string | null;
  forClient?: boolean;
};

export type EventDisplayTitleResult = {
  title: string;
  subtitle: string | null;
  originalName: string;
};

const PLACEHOLDER_VALUES = new Set(["-", "–", "—", "n/a", "none", "tbd"]);

const US_STATE_CODES: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
};

const VALID_STATE_CODES = new Set(Object.values(US_STATE_CODES));

const LEADING_DATE_RE =
  /^(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:,\s*\d{4})?)\s*[-–—|·:]\s+/i;

const TRAILING_COUNTRY_RE = /,?\s*(?:usa|united states(?: of america)?)\.?\s*$/i;

const STREET_ADDRESS_RE =
  /^\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9'.\s-]+?\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|hwy|highway|pkwy|parkway|way|ct|court|pl|place|cir|circle|ter|terrace|sq|square|ste|suite|trl|trail|pike|loop|fwy|freeway|expwy|route|rte)\b\.?(?:\s*(?:#|apt|ste|suite|unit|fl|bldg)\.?\s*[A-Za-z0-9-]+)?$/i;

const TRAILING_CITY_STATE_ZIP_RE =
  /^(.*?),\s*([^,]+?)\s*,\s*([A-Za-z][A-Za-z\s]*?)(?:\s+(\d{5}(?:-\d{4})?))?\s*$/;

const TRAILING_PAREN_RE = /\s*\(([^)]+)\)\s*$/;

function clean(value: string | null | undefined): string {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return "";
  return trimmed;
}

function normalizeStateCode(raw: string | null | undefined): string | null {
  const cleaned = clean(raw);
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();
  if (upper.length === 2 && VALID_STATE_CODES.has(upper)) return upper;
  const mapped = US_STATE_CODES[cleaned.toLowerCase()];
  if (mapped) return mapped;
  return null;
}

function normalizeCompare(value: string): string {
  return value.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
}

function stripLeadingDate(value: string): string {
  return value.replace(LEADING_DATE_RE, "").trim();
}

function stripTrailingBrandTag(
  value: string,
  brandName: string | null | undefined,
): string {
  let current = value.trim();
  const brandNorm = brandName ? normalizeCompare(brandName) : "";

  for (let i = 0; i < 3; i += 1) {
    const match = TRAILING_PAREN_RE.exec(current);
    if (!match) break;
    const inner = match[1].trim();
    const before = current.slice(0, match.index).trim();
    if (!before) break;

    const innerNorm = normalizeCompare(inner);
    const matchesBrand = Boolean(brandNorm) && innerNorm === brandNorm;
    // Walk-up event names often end with "... Deerfield Beach, FL 33064 (Total Wireless)".
    // Only strip an unmatched parenthetical when it sits directly after a 5-digit ZIP code
    // and is not a "City, ST" location marker.
    const afterZipTag = /\b\d{5}(?:-\d{4})?$/.test(before) && !inner.includes(",");

    if (matchesBrand || afterZipTag) {
      current = before;
      continue;
    }
    break;
  }

  return current;
}

type ParsedLocationString = {
  head: string;
  city: string | null;
  state: string | null;
};

function parseLocationString(value: string): ParsedLocationString {
  const noCountry = value.replace(TRAILING_COUNTRY_RE, "").trim();
  const match = TRAILING_CITY_STATE_ZIP_RE.exec(noCountry);
  if (match) {
    const stateCode = normalizeStateCode(match[3]);
    if (stateCode) {
      const head = match[1].trim().replace(/[,;\s]+$/, "").trim();
      const city = match[2].trim();
      return {
        head,
        city: city || null,
        state: stateCode,
      };
    }
  }
  return { head: noCountry, city: null, state: null };
}

function isStreetAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return STREET_ADDRESS_RE.test(trimmed);
}

function formatCityState(
  city: string | null | undefined,
  state: string | null | undefined,
): string | null {
  const cleanCity = clean(city);
  const cleanStateRaw = clean(state);
  const stateCode = normalizeStateCode(cleanStateRaw) ?? (cleanStateRaw || null);
  if (cleanCity && stateCode) {
    if (cleanCity.toLowerCase().endsWith(`, ${stateCode.toLowerCase()}`)) {
      return cleanCity;
    }
    return `${cleanCity}, ${stateCode}`;
  }
  if (cleanCity) return cleanCity;
  if (stateCode) return stateCode;
  return null;
}

function subtitleAlreadyInTitle(title: string, subtitle: string): boolean {
  const t = normalizeCompare(title);
  const s = normalizeCompare(subtitle);
  if (!t || !s) return false;
  if (t.includes(s)) return true;
  // Bare 2-letter state code already appearing at the end (e.g. "Austin, TX" / "TX").
  if (s.length === 2) {
    return new RegExp(`(?:,\\s*|\\s+)${s}$`).test(t);
  }
  return false;
}

/**
 * Formats an event/recap name for human-readable display while preserving the
 * raw stored string in `originalName`.
 *
 * Title precedence:
 * 1. Explicit store name (`retailerName`, stripped of leading date / address tail)
 * 2. Parsed non-address store portion from `rawName`
 * 3. Street address fallback (from `rawName` or `address`)
 * 4. Original name
 *
 * Subtitle: `"City, ST"` from explicit `city`/`state` or parsed from `address` /
 * `rawName`, omitted when already present in `title`.
 */
export function formatEventDisplayTitle(
  input: EventDisplayTitleInput,
): EventDisplayTitleResult {
  const originalName = (input.rawName ?? "").replace(/\s+/g, " ").trim();
  const brandName = clean(input.brandName) || null;
  const rawRetailer = clean(input.retailerName);
  const rawAddress = clean(input.address);
  const explicitCity = clean(input.city) || null;
  const explicitState =
    normalizeStateCode(input.state) ?? (clean(input.state) || null);

  const clientSafeRaw =
    input.forClient && originalName
      ? formatClientSafeRecapTitle(originalName, {
          brandName,
          retailerName: rawRetailer || null,
          locationLabel: rawAddress || null,
        })
      : originalName;

  const cleanedRaw = stripTrailingBrandTag(
    stripLeadingDate(clean(clientSafeRaw)),
    brandName,
  );
  const parsedRaw = parseLocationString(cleanedRaw);

  const cleanedAddress = rawAddress
    ? stripTrailingBrandTag(stripLeadingDate(rawAddress), brandName)
    : "";
  const parsedAddress = cleanedAddress
    ? parseLocationString(cleanedAddress)
    : { head: "", city: null, state: null };

  const cleanedRetailer = rawRetailer
    ? stripTrailingBrandTag(stripLeadingDate(rawRetailer), brandName)
    : "";
  const parsedRetailer = cleanedRetailer
    ? parseLocationString(cleanedRetailer)
    : { head: "", city: null, state: null };

  const retailerHead = parsedRetailer.head;
  const rawHead = parsedRaw.head;
  const addressHead = parsedAddress.head;

  let title = "";
  if (retailerHead && !isStreetAddress(retailerHead)) {
    title = retailerHead;
  } else if (rawHead && !isStreetAddress(rawHead)) {
    title = rawHead;
  } else if (addressHead && !isStreetAddress(addressHead)) {
    title = addressHead;
  } else if (retailerHead) {
    title = retailerHead;
  } else if (rawHead) {
    title = rawHead;
  } else if (addressHead) {
    title = addressHead;
  } else {
    title = cleanedRaw || clientSafeRaw || originalName;
  }

  const resolvedCity =
    explicitCity ??
    parsedAddress.city ??
    parsedRaw.city ??
    parsedRetailer.city ??
    null;
  const resolvedState =
    explicitState ??
    parsedAddress.state ??
    parsedRaw.state ??
    parsedRetailer.state ??
    null;

  const candidateSubtitle = formatCityState(resolvedCity, resolvedState);
  const subtitle =
    candidateSubtitle && !subtitleAlreadyInTitle(title, candidateSubtitle)
      ? candidateSubtitle
      : null;

  return {
    title,
    subtitle,
    originalName,
  };
}
