import { US_STATES } from "./usStateList";

/**
 * Which chain a written store name belongs to.
 *
 * Mirrors `spark-api/recaps/chain_names.py`, so a list filtered here shows the
 * stores the same chain's row counts in a report. Change both together.
 *
 * - "H-E-B #614", "Total Wine & More (Sarasota)" and "Walmart - Austin" join
 *   their chain. So do a place, a format or a store code typed right after the
 *   name: "Whole Foods Lamar", "Target Express", "Target T-1045", "ShopRite
 *   Supermarket".
 * - Words that name another business keep it apart: "Target Liquor", "Total
 *   Wine Bar", "Kroger Field".
 * - The names in `COMMON_NAMES` start other shops' names too, so after those
 *   only the store's own town counts: "Giant York" in York.
 * - A name that is no known chain is its own chain, without its store number
 *   and bracketed location.
 *
 * Names staff joined by hand come from the server as `RetailerRenames`.
 */

/** Chain -> its spellings, as `chainKey` gives them. */
const CHAINS: Record<string, readonly string[]> = {
  "H-E-B": ["heb", "hebplus", "hebgrocery", "hebfoodstore"],
  "Whole Foods Market": ["wholefoods", "wholefoodsmarket", "wholefood", "wholefoodmarket"],
  "Kroger": ["kroger", "krogers", "krogermarketplace", "krogerfoodandpharmacy"],
  "Albertsons": ["albertsons", "albertson"],
  "Vons": ["vons"],
  "Safeway": ["safeway"],
  "Ralphs": ["ralphs", "ralph", "ralphsgrocery", "ralphsfreshfare"],
  "Pavilions": ["pavilions"],
  "Sprouts Farmers Market": ["sprouts", "sproutsfarmersmarket", "sproutsfarmers"],
  "Trader Joe's": ["traderjoes", "traderjoe"],
  "Publix": ["publix", "publixsupermarket", "publixsupermarkets"],
  "Wegmans": ["wegmans", "wegmansfoodmarket", "wegmansfoodmarkets"],
  "Harris Teeter": ["harristeeter"],
  "Meijer": ["meijer"],
  "Target": ["target", "supertarget"],
  "Walmart": [
    "walmart",
    "walmartsupercenter",
    "walmartsuper",
    "walmartneighborhoodmarket",
    "walmartneighborhood",
  ],
  "Costco": ["costco", "costcowholesale", "costcobusinesscenter"],
  "Sam's Club": ["samsclub"],
  "BJ's Wholesale Club": ["bjs", "bjswholesale", "bjswholesaleclub"],
  "Total Wine & More": [
    "totalwine",
    "totalwineandmore",
    "totalwinemore",
    "totalwines",
    "totalwinesandmore",
    "totalwinesmore",
    "totalofallon",
    "totalwinespiritsbeerandmore",
  ],
  "BevMo!": ["bevmo"],
  "Spec's": [
    "specs",
    "specswinesspirits",
    "specswinesandspirits",
    "specswinespirits",
    "specswineandspirits",
    "specsliquor",
    "specsliquors",
  ],
  "Binny's Beverage Depot": ["binnys", "binnysbeveragedepot", "binnysbeverage"],
  "ABC Fine Wine & Spirits": ["abcfinewine", "abcfinewineandspirits", "abcfinewinespirits"],
  "Twin Liquors": ["twinliquors", "twinliquorsfinewineandspirits"],
  "Central Market": ["centralmarket"],
  "CVS": ["cvs", "cvspharmacy"],
  "Walgreens": ["walgreens", "walgreen", "walgreenspharmacy", "walgreenpharmacy"],
  "7-Eleven": ["7eleven", "seveneleven"],
  "Circle K": ["circlek"],
  "Food Lion": ["foodlion"],
  "Giant Eagle": ["gianteagle"],
  "Hy-Vee": ["hyvee"],
  "Stater Bros.": ["staterbros", "staterbrothers"],
  "Smart & Final": ["smartandfinal", "smartfinal"],
  "The Fresh Market": ["thefreshmarket", "freshmarket"],
  "Gelson's": ["gelsons"],
  "Bristol Farms": ["bristolfarms"],
  "Erewhon": ["erewhon"],
  "Jewel-Osco": ["jewelosco", "jewel"],
  "King Soopers": ["kingsoopers"],
  "Fry's Food Stores": ["frysfood", "frysfoodstores", "frysmarketplace"],
  "Fred Meyer": ["fredmeyer"],
  "Market of Choice": ["marketofchoice"],
  "Winn-Dixie": ["winndixie"],
  "ShopRite": ["shoprite"],
  "Stop & Shop": ["stopandshop", "stopshop", "superstopandshop"],
  "Hannaford": ["hannaford"],
  "Raley's": ["raleys"],
  "WinCo Foods": ["winco", "wincofoods"],
  "Lowes Foods": ["lowesfoods"],
  "Ingles": ["ingles", "inglesmarkets", "inglesmarket"],
  "Giant": [
    "giantfood",
    "giantfoodstore",
    "giantfoodstores",
    "giantcompany",
    "thegiantcompany",
    "giantheirloommarket",
  ],
  "Food 4 Less": ["food4less", "foodforless"],
  "Cardenas Markets": ["cardenas", "cardenasmarkets", "cardenasmarket"],
  // A key has no accented letters: "González" is "gonzlez".
  "Northgate Market": [
    "northgate",
    "northgatemarket",
    "northgategonzalez",
    "northgategonzalezmarket",
    "northgategonzlez",
    "northgategonzlezmarket",
  ],
};

/** Words that do not tell two chains apart. */
const GENERIC_WORDS = [
  "and", "more", "the", "inc", "llc", "co", "company", "corp", "store",
  "stores", "market", "markets", "marketplace", "supermarket", "supermarkets",
  "grocery", "grocers", "food", "foods", "liquor", "liquors", "wine", "wines",
  "spirits", "beverage", "beverages", "pharmacy", "supercenter", "superstore",
  "wholesale", "fine", "shop", "shops",
];
const GENERIC = new Set(GENERIC_WORDS);

/** What people type when they do not know the store. */
const NON_ANSWERS = new Set([
  "null", "none", "unknown", "n a", "na", "not specified", "unspecified",
  "not provided", "not available", "no retailer", "undefined", "tbd", "tba",
  "test", "other", "various", "multiple", "store", "retailer",
]);

/** Text after a name that makes it another business, not a place. */
const TRADE_WORDS = [
  ...GENERIC_WORDS,
  "bar", "bars", "bistro", "cafe", "deli", "field", "fuel", "gas", "grill",
  "kitchen", "lounge", "pub", "restaurant", "stadium", "tavern", "arena",
];

/** Chains whose name is a word other shops start with too. */
const COMMON_NAMES = new Set([
  "BJ's Wholesale Club", "Cardenas Markets", "Central Market", "Giant", "Ingles",
  "Jewel-Osco", "Northgate Market", "Pavilions", "Ralphs", "The Fresh Market",
]);

const squash = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
const longestFirst = (a: string, b: string) => b.length - a.length;

const words = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’'`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const chainKey = (name: string) => words(name).replace(/ /g, "");

const SEP = "[^a-z0-9]*";
const MARK = "(?:store|str|unit|number|num|no)";
const TRADE = `(?:${[...TRADE_WORDS].sort(longestFirst).join("|")})`;
const PAREN = `\\s*\\((?!${SEP}(?:${TRADE}[^a-z0-9)]*)+\\))[^()]+\\)`;
const REST = `(?!${SEP}(?:${TRADE}[^a-z0-9]*)+$)[^()]*[a-z0-9][^()]*`;
const DASH = `(?:\\s+[-–—]\\s*|\\s*[-–—]\\s+|\\s*[,|/·•@]\\s*)${REST}`;
/** The mark is not the end of a word: "Plano #12" is not "Pla" and "No #12". */
const MARKED = `${SEP}(?:#|(?<![a-z0-9])${MARK}${SEP})\\s*\\d{1,6}(?!\\d)`;
const NUMBER = `${SEP}(?:${MARK}${SEP})?\\d{1,6}(?!\\d)`;
/** "#903 Palm Beach Gardens": after a marked store number the rest is a place. */
const MARKED_PLACE = `${MARKED}[^a-z0-9()]+(?=[a-z])${REST}`;
const KNOWN_TAIL =
  `[!.]?(?:(?:${PAREN})?(?:${NUMBER})?(?:${PAREN}|${DASH}(?:${PAREN})?)?` +
  `|${MARKED_PLACE}(?:${PAREN})?)`;
/** One of these among the words after a chain's name makes it another business. */
const BUSINESS =
  "(?:amp|amphitheat(?:er|re)|arena|bars?|beers?|beverages?|bistro|brewery|" +
  "brewing|cafe|deli|field|fuel|gas|grill|jewelers|kitchen|liquors?|lounge|" +
  "optical|package|pharmacy|pub|restaurant|smoke|spirits|stadium|tavern|" +
  "tobacco|vapes?|wines?)";
/**
 * What may follow a chain's name when it is not a common one: "Lamar",
 * "/ Park Lane", "T-1045", "Express", "Supermarket". "Target Center" is an
 * arena.
 */
const PLACE =
  `[!.]?(?:${NUMBER})?[^a-z0-9'’\`]+` +
  `(?!${SEP}cent(?:er|re)${SEP}$)` +
  `(?!(?:.*[^a-z0-9])?${BUSINESS}(?![a-z0-9])).*`;

const keyPattern = (key: string) =>
  key
    .split(/(and)/)
    .filter(Boolean)
    .map((part) => (part === "and" ? "(?:and|&)" : [...part].join(SEP)))
    .join(SEP);

const spellingsOf = (chain: string) =>
  [...new Set([chainKey(chain), ...CHAINS[chain]])].sort(longestFirst);

function headPattern(chain: string): string {
  const keys = spellingsOf(chain);
  // "Giant - Eagle" is Giant Eagle, never a Giant in a town called Eagle.
  const longer = Object.keys(CHAINS)
    .filter((other) => other !== chain)
    .flatMap(spellingsOf)
    .filter((other) => keys.some((key) => other.startsWith(key)));
  const guard = longer.length
    ? `(?!(?:${longer.map(keyPattern).join("|")})(?![a-z0-9]))`
    : "";
  return `${guard}(?:${keys.map(keyPattern).join("|")})`;
}

interface ChainPatterns {
  chain: string;
  whole: RegExp;
  beforeTown: RegExp;
}

let compiled: ChainPatterns[] | null = null;
function chainPatterns(): ChainPatterns[] {
  compiled ??= Object.keys(CHAINS).map((chain) => {
    const head = headPattern(chain);
    const tail = COMMON_NAMES.has(chain) ? KNOWN_TAIL : `(?:${KNOWN_TAIL}|${PLACE})`;
    return {
      chain,
      whole: new RegExp(`^${SEP}(?:${head})${tail}${SEP}$`, "i"),
      beforeTown: new RegExp(`^${SEP}(?:${head})(?:${NUMBER})?[^a-z0-9()]+`, "i"),
    };
  });
  return compiled;
}

const STATES = US_STATES.flatMap((s) => [s.code, s.name])
  .sort(longestFirst)
  .join("|");

/** Is `tail` the town in `address`, i.e. the words before its state? */
function isOwnTown(tail: string, address: string): boolean {
  const town = tail.replace(/[^a-z0-9]+$/i, "");
  if (!/^[a-z][a-z .'’-]*$/i.test(town)) return false;
  // Only letters, spaces and . ' - are left, and the server uses them as they are.
  return new RegExp(`(?:^|[^a-z0-9])${town}[\\s,.]+(?:${STATES})(?![a-z])`, "i").test(address);
}

/** A list filtered here asks about the same few hundred names over and over. */
const MEMO_LIMIT = 5000;
const memo = new Map<string, string | null>();

function findChain(name: string, address: string): string | null {
  for (const { chain, whole } of chainPatterns()) {
    if (whole.test(name)) return chain;
  }
  if (!address) return null;
  for (const { chain, beforeTown } of chainPatterns()) {
    const hit = beforeTown.exec(name);
    if (hit && isOwnTown(name.slice(hit[0].length), address)) return chain;
  }
  return null;
}

/** The known chain a written store name belongs to, else null. */
export function knownChain(
  name: string | null | undefined,
  address?: string | null,
): string | null {
  const cleaned = squash(name);
  if (!cleaned) return null;
  const place = address ?? "";
  const key = `${cleaned}\n${place}`;
  const kept = memo.get(key);
  if (kept !== undefined) return kept;
  if (memo.size >= MEMO_LIMIT) memo.clear();
  const chain = findChain(cleaned, place);
  memo.set(key, chain);
  return chain;
}

/** A name nobody can group a store by: "N/A", "Store", "12". */
function isJunkName(name: string): boolean {
  if (name.length < 2 || name.length > 80 || !/[a-z]/i.test(name)) return true;
  const plain = words(name);
  return !plain || NON_ANSWERS.has(plain) || plain.split(" ").every((w) => GENERIC.has(w));
}

const TRAILING_PAREN = new RegExp(`${PAREN}\\s*$`, "i");
const NAME_THEN_PLACE = new RegExp(`^(.*?[a-z].*?[^a-z0-9])${MARKED_PLACE}$`, "i");
const MARKED_NUMBER =
  /^(.*?[a-z].*?)[\s,-]*(?:#|\bno\.?|\bstore\b|\bstr\.?|\bunit\b)\s*#?\s*0*\d{1,6}\s*$/i;
const BARE_NUMBER = /^(.*?[a-z].*?)[\s,-]+0*(\d{2,6})\s*$/i;
/** The number of "T-1045" does not come off without its "T". */
const STORE_CODE = /[^a-z0-9][a-z]-\d{3,6}$/i;
const trimEdges = (text: string) => text.replace(/^[ ,#-]+|[ ,#-]+$/g, "");

/** "Kroger #5" -> "Kroger", "" when the name carries no marked store number. */
const withoutMarkedNumber = (name: string) => trimEdges(MARKED_NUMBER.exec(name)?.[1] ?? "");

/** A name that is no known chain, without its store number and bracketed location. */
function chainBase(name: string): string {
  const withoutParen = (text: string) => text.replace(TRAILING_PAREN, "").trim();
  let base = withoutParen(name);
  const placed = NAME_THEN_PLACE.exec(base);
  if (placed) base = trimEdges(placed[1]);
  const marked = withoutMarkedNumber(base);
  const bare = BARE_NUMBER.exec(base);
  if (marked) base = marked;
  else if (bare && bare[2].length >= 3 && trimEdges(bare[1]) && !STORE_CODE.test(base)) {
    base = trimEdges(bare[1]);
  }
  base = withoutParen(base);
  return isJunkName(base) ? name : base;
}

/** The chain row a store name is counted in: "Whole Foods #104" -> "Whole Foods Market". */
export function chainLabel(
  name: string | null | undefined,
  address?: string | null,
): string {
  let cleaned = squash(name);
  for (let i = 0; cleaned && i < 2; i += 1) {
    const known = knownChain(cleaned, address);
    if (known) return known;
    const base = chainBase(cleaned);
    if (base === cleaned) break;
    cleaned = base;
  }
  return cleaned;
}

/** Two names with the same key are counted in one row: "HEB" = "H-E-B #614". */
export const chainRowKey = (name: string | null | undefined, address?: string | null) =>
  chainKey(chainLabel(name, address));

/** The retailer row each name staff combined counts under, for one brand. */
export interface RetailerRenames {
  /** By the name in lower case. */
  readonly byName: ReadonlyMap<string, string>;
  /** By its words, so "Total-Vine" is "Total Vine" too. */
  readonly byWords: ReadonlyMap<string, string>;
  /** By known chain, when staff call the whole chain something else. */
  readonly byChain: ReadonlyMap<string, string>;
}

const nameKey = (name: string) => squash(name).toLowerCase();

/** The server's list as `RetailerRenames`; undefined when nothing is combined. */
export function toRetailerRenames(
  rows: readonly { name: string; retailer: string; wholeChain: boolean }[],
): RetailerRenames | undefined {
  if (rows.length === 0) return undefined;
  const byName = new Map<string, string>();
  const byWords = new Map<string, string>();
  const byChain = new Map<string, string>();
  for (const { name, retailer, wholeChain } of rows) {
    if (wholeChain) {
      byChain.set(name, retailer);
      continue;
    }
    byName.set(nameKey(name), retailer);
    const spelled = words(name);
    if (spelled && !byWords.has(spelled)) byWords.set(spelled, retailer);
  }
  return { byName, byWords, byChain };
}

const renamed = (name: string, renames: RetailerRenames) =>
  renames.byName.get(nameKey(name)) ?? renames.byWords.get(words(name));

/** The row a chosen retailer has now: "Total Vine" once it counts under another. */
export function currentRetailer(
  name: string | null | undefined,
  renames?: RetailerRenames,
  address?: string | null,
): string {
  const label = chainLabel(name, address);
  if (!renames || !label) return label;
  if (knownChain(label)) return renames.byChain.get(label) ?? label;
  return renamed(label, renames) ?? label;
}

/** The row a store name is counted in, with what staff combined. */
export const retailerOfStore = (
  name: string | null | undefined,
  renames?: RetailerRenames,
  address?: string | null,
): string =>
  (renames && renamed(name ?? "", renames)) ?? currentRetailer(name, renames, address);

/** Is a store in one of the chosen chains? No chains chosen means every store. */
export function inChains(
  name: string | null | undefined,
  chains: readonly string[],
  address?: string | null,
  renames?: RetailerRenames,
): boolean {
  if (chains.length === 0) return true;
  const row = chainKey(retailerOfStore(name, renames, address));
  return Boolean(row) && chains.some((c) => chainKey(currentRetailer(c, renames)) === row);
}

const WALKIN_DATE = /^\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*/;

/** The place a walk-in title names: "8/16/2026 - 1 Main St (Kroger #5) · Demo" -> "Kroger #5". */
export function walkinPlace(title: string | null | undefined): string {
  const text = squash(title);
  if (!WALKIN_DATE.test(text)) return "";
  return text
    .replace(WALKIN_DATE, "")
    .replace(/\s+·\s[^()]*$/, "")
    .replace(/^[^()]*\((.*)\)$/, "$1")
    .replace(/\s+·\s.*$/, "")
    .trim();
}

/**
 * The first of these that is a real store name, else "". A walk-in title gives
 * its place, and "Store #12" names no store.
 */
export function storeNameOf(names: readonly (string | null | undefined)[]): string {
  for (const raw of names) {
    const name = walkinPlace(raw) || squash(raw);
    const unnumbered = withoutMarkedNumber(name);
    if (!isJunkName(name) && !(unnumbered && isJunkName(unnumbered))) return name;
  }
  return "";
}

/** Does free text name one of the chains, as whole words? For rows with no store name. */
export function textNamesChain(
  text: string | null | undefined,
  chains: readonly string[],
): boolean {
  const said = ` ${words(text ?? "")} `;
  return chains.some((chain) => {
    const known = knownChain(chain);
    return [chain, ...(known ? [known] : [])].some((name) => {
      const plain = words(name);
      return Boolean(plain) && said.includes(` ${plain} `);
    });
  });
}
