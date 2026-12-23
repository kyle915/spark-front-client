/**
 * One home for "are these two names the same place?". Mirrors spelling_key,
 * place_key and best_spelling in the API (recaps/catalog_hygiene.py): change
 * both together.
 *
 * Only case, spacing, punctuation, apostrophes and "&" / "and" are ignored.
 * Plurals and shortened names stay apart until staff accept a suggestion.
 * Total Wine is the one named exception.
 */

const CITY_ACRONYMS = new Set(["LA", "NYC", "SF", "DC", "SLC"]);
const SMALL_WORDS = new Set(["of", "the", "and", "on", "by", "de", "del"]);

/** "POMONA" → "Pomona". A city already in mixed case is left alone. */
export function cityCase(city: string): string {
  if (CITY_ACRONYMS.has(city)) return city;
  if (city !== city.toUpperCase() && city !== city.toLowerCase()) return city;
  return city
    .toLowerCase()
    .replace(/[a-z]+/g, (word, at: number, all: string) => {
      if (at > 0 && all[at - 1] === "'" && word === "s") return word;
      if (at > 0 && SMALL_WORDS.has(word)) return word;
      const cap = word[0].toUpperCase() + word.slice(1);
      return /^Mc[a-z]{3}/.test(cap)
        ? `Mc${cap[2].toUpperCase()}${cap.slice(3)}`
        : cap;
    });
}

/** Lower case, "&" as "and", no apostrophes or periods, single spaces. */
function plainWords(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’‘`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** "HEB #725", "Kroger Store 12": a number that is marked as a store number. */
const MARKED_NUMBER =
  /^(.*?[A-Za-z].*?)[\s,-]*(?:#|\bno\.?|\bstore\b|\bstr\.?|\bunit\b)\s*#?\s*0*(\d{1,6})\s*$/i;
const LOCATION = /^(.*?)\s*\(([^()]+)\)\s*$/;

const TOTAL_WINE = "Total Wine & More";
const TOTAL_WINE_WORDS = /^(?:total ?wines?(?: and more)?|total o ?fallon)$/;

/** A store name in parts: the chain, then the location or number that sets it apart. */
function storeParts(name: string): { base: string; location: string; number: string } {
  const cleaned = name.replace(/\s+/g, " ").trim();
  const numbered = MARKED_NUMBER.exec(cleaned);
  const named = numbered?.[1].replace(/[\s,#-]+$/, "") ? numbered : null;
  const rest = named ? named[1].replace(/[\s,#-]+$/, "") : cleaned;
  const number = named ? named[2] : "";
  const located = LOCATION.exec(rest);
  return located && TOTAL_WINE_WORDS.test(plainWords(located[1]))
    ? { base: located[1], location: located[2].trim(), number }
    : { base: rest, location: "", number };
}

/** Two store names with the same key are one store or chain. */
export function spellingKey(name: string): string {
  const { base, location, number } = storeParts(name);
  const words = plainWords(base);
  const key = [
    TOTAL_WINE_WORDS.test(words) ? plainWords(TOTAL_WINE) : words,
    plainWords(location),
  ]
    .filter(Boolean)
    .join(" ");
  if (!key) return name.replace(/\s+/g, " ").trim().toLowerCase();
  return number ? `${key}#${number}` : key;
}

/** Two cities with the same key are one city. The state always counts. */
export function placeKey(city: string, state: string): string {
  const words = plainWords(city);
  const code = state.trim().toUpperCase();
  return words || code ? `${words}|${code}` : "";
}

/** Upper and lower case together, or a short all-capitals name such as HEB. */
const wellCased = (name: string): boolean =>
  (/[a-z]/.test(name) && /[A-Z]/.test(name)) || /^[A-Z]{1,4}$/.test(name);

/**
 * The spelling to show for one group: properly cased first, then the one
 * most records use, then alphabetical. Total Wine written several ways shows
 * its full name; one spelling on its own is left as staff or the API set it.
 */
export function bestSpelling(counts: ReadonlyMap<string, number>): string {
  const best = [...counts].sort(
    ([a, aCount], [b, bCount]) =>
      Number(wellCased(b)) - Number(wellCased(a)) ||
      bCount - aCount ||
      a.localeCompare(b),
  )[0]?.[0];
  if (!best) return "";
  if (counts.size < 2) return best;
  const { base, location, number } = storeParts(best);
  if (!TOTAL_WINE_WORDS.test(plainWords(base))) return best;
  return `${TOTAL_WINE}${location ? ` (${location})` : ""}${number ? ` #${number}` : ""}`;
}

/** `placeKey` for a written market: "Pomona, CA" and "POMONA, CA" are one. */
export function marketLabelKey(market: string): string {
  const comma = market.lastIndexOf(",");
  return comma < 0
    ? placeKey(market, "")
    : placeKey(market.slice(0, comma), market.slice(comma + 1));
}

/** Names folded by `key`: one row each, in its best spelling, with how many there were. */
export function labelCounts(
  values: ReadonlyArray<string>,
  key: (value: string) => string,
): Array<{ key: string; name: string; count: number }> {
  const groups = new Map<string, Map<string, number>>();
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const id = key(value);
    if (!id) continue;
    const spellings = groups.get(id) ?? new Map<string, number>();
    spellings.set(value, (spellings.get(value) ?? 0) + 1);
    groups.set(id, spellings);
  }
  return [...groups].map(([id, spellings]) => ({
    key: id,
    name: bestSpelling(spellings),
    count: [...spellings.values()].reduce((sum, n) => sum + n, 0),
  }));
}

/** Names folded by `key`, each shown once in its best spelling, sorted. */
export function foldLabels(
  values: ReadonlyArray<string>,
  key: (value: string) => string,
): string[] {
  return labelCounts(values, key)
    .map((row) => row.name)
    .sort((a, b) => a.localeCompare(b));
}
