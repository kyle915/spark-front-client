export type ChipInputMode = "email" | "state" | "text";

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STATE_CODE_RE = /^[A-Za-z]{2}$/;

const US_STATE_NAME_TO_CODE: Readonly<Record<string, string>> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  "washington dc": "DC",
  "washington, dc": "DC",
  "washington d.c.": "DC",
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
  "puerto rico": "PR",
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

export function normalizeChipToken(token: string, mode: ChipInputMode): string {
  const trimmed = token.trim();
  if (!trimmed) return "";
  if (mode === "email") return trimmed.toLowerCase();
  if (mode === "state") {
    const collapsed = trimmed.replace(/\s+/g, " ").toLowerCase();
    const mapped = US_STATE_NAME_TO_CODE[collapsed];
    if (mapped) return mapped;
    return trimmed.toUpperCase();
  }
  return trimmed;
}

export function validateChipToken(
  token: string,
  mode: ChipInputMode,
): string | null {
  const clean = normalizeChipToken(token, mode);
  if (!clean) return null;
  if (mode === "email" && !SIMPLE_EMAIL_RE.test(clean)) {
    return `"${token.trim()}" doesn't look like a valid email`;
  }
  if (mode === "state" && !STATE_CODE_RE.test(clean)) {
    return `"${token.trim()}" must be a US state name or 2-letter code (e.g. TX or Texas)`;
  }
  return null;
}

export function splitCsvTokens(
  raw: string,
  mode: ChipInputMode = "text",
): string[] {
  if (!raw) return [];
  const parts =
    mode === "email" ? raw.split(/[,;\n\s]+/) : raw.split(/[,;\n]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const norm = normalizeChipToken(part, mode);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
  }
  return out;
}

export function joinCsvTokens(tokens: readonly string[]): string {
  return tokens.filter(Boolean).join(", ");
}
