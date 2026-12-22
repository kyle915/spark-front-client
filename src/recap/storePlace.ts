import { formatClientSafeRecapTitle } from "./clientRecapTitle";
import { toStateCode } from "./recapListHelpers";

/**
 * Reads the store and the place out of the retailer, title and address a
 * recap carries, so every list and caption can show "Store" over "City, ST".
 *
 * A store name is only ever text that is in the data: the retailer, the
 * title, or the words in brackets after a street address. With none of
 * those the street itself is the name.
 */
export type StorePlace = {
  name: string;
  /** "City, ST", or whichever half is known; null when the name says it. */
  place: string | null;
};

export type StorePlaceInput = {
  retailerName?: string | null;
  title?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  /** The workspace brand; a "(Brand)" tag is not a store. */
  brandName?: string | null;
};

const PLACEHOLDER = /^(?:[-–—]|n\/a|none|tbd|unknown)$/i;
const DATE =
  "(?:\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?|\\d{4}-\\d{2}-\\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+\\d{1,2}(?:,\\s*\\d{4})?)";
const LEADING_DATE = new RegExp(`^${DATE}\\s*[-–—|·:]\\s+`, "i");
const DATE_ONLY = new RegExp(`^${DATE}$`, "i");
const TRAILING_PAREN = /\s*\(([^()]+)\)\s*$/;
const COUNTRY = /,?\s*(?:usa|united states(?: of america)?)\.?\s*$/i;
const ZIP = "(?:\\s+(\\d{5})(?:-\\d{4})?)?";
/** "…, City, ST 12345" and "…, City ST 12345". */
const CITY_STATE = [
  new RegExp(`^(.*),\\s*([^,\\d]+?)\\s*,\\s*([A-Za-z][A-Za-z ]*?)${ZIP}\\s*$`),
  new RegExp(`^(.*),\\s*([^,\\d]+?)\\s+([A-Z]{2})${ZIP}\\s*$`),
  // "Costco · Highland, CA"
  new RegExp(`^(.*?)\\s+[·|–—-]\\s+([^,\\d·|]+?)\\s*,\\s*([A-Za-z]{2})${ZIP}\\s*$`),
];
const BARE_CITY_STATE = /^([^,\d]+?)\s*,\s*([A-Za-z]{2})$/;
const STREET_WORD =
  /\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|hwy|highway|pkwy|parkway|way|ct|court|pl|place|cir|circle|ter|terrace|sq|square|trl|trail|pike|loop|fwy|freeway|expwy|expressway|route|rte)\b/i;
const LEADING_NUMBER = /^\d+[A-Za-z]?(?:-\d+)?\s+\S/;

const CITY_ACRONYMS = new Set(["LA", "NYC", "SF", "DC", "SLC"]);
const SMALL_WORDS = new Set(["of", "the", "and", "on", "by", "de", "del"]);

/** "POMONA" → "Pomona". A city already in mixed case is left alone. */
function cityCase(city: string): string {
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

function clean(value: string | null | undefined): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  return PLACEHOLDER.test(text) ? "" : text;
}

const norm = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function isBrand(text: string, brandName: string): boolean {
  const brand = norm(brandName);
  const tag = norm(text);
  return Boolean(brand && tag) && (brand === tag || brand.startsWith(`${tag} `));
}

type Parsed = {
  store: string;
  street: string;
  city: string;
  state: string | null;
};

function parse(value: string | null | undefined, brandName: string): Parsed {
  const out: Parsed = { store: "", street: "", city: "", state: null };
  let text = clean(value).replace(LEADING_DATE, "").trim();
  if (!text || DATE_ONLY.test(text)) return out;

  let bracket = "";
  for (let m = TRAILING_PAREN.exec(text); m; m = TRAILING_PAREN.exec(text)) {
    const before = text.slice(0, m.index).trim();
    if (!before) break;
    const inner = m[1].trim();
    const cityState = BARE_CITY_STATE.exec(inner);
    const state = cityState ? toStateCode(cityState[2]) : null;
    if (cityState && state) {
      out.city = cityState[1];
      out.state = state;
    } else if (!isBrand(inner, brandName)) {
      bracket = inner;
    }
    text = before;
  }

  text = text.replace(COUNTRY, "").trim();
  let zip = "";
  for (const pattern of CITY_STATE) {
    const m = pattern.exec(text);
    const state = m ? toStateCode(m[3]) : null;
    if (!m || !state || !m[1].trim()) continue;
    text = m[1].trim();
    out.city = m[2].trim();
    out.state = state;
    zip = m[4] ?? "";
    break;
  }

  const isStreet = (part: string, zipped: boolean) =>
    LEADING_NUMBER.test(part) && (zipped || STREET_WORD.test(part));
  if (isStreet(text, Boolean(zip))) {
    out.street = text;
    out.store = bracket;
    return out;
  }
  // "Costco, 123 Main St" keeps only the part before the street.
  const parts = text.split(/\s*,\s*/);
  const streetAt = parts.findIndex((p, i) => i > 0 && isStreet(p, Boolean(zip)));
  out.store = streetAt > 0 ? parts.slice(0, streetAt).join(", ") : text;
  // Off an address, a bracket is part of the store's own name.
  if (bracket) out.store = `${out.store} (${bracket})`;
  return out;
}

export function storePlace(input: StorePlaceInput): StorePlace {
  const brand = clean(input.brandName);
  const title = formatClientSafeRecapTitle(clean(input.title), {
    brandName: brand || null,
  });
  const retailer = parse(input.retailerName, brand);
  const named = parse(title, brand);
  const address = parse(input.address, brand);

  // The title wins over the retailer when it is the same store said more
  // exactly ("Kroger #318" over "Kroger").
  const titleIsFuller =
    Boolean(retailer.store && named.store) &&
    norm(named.store).startsWith(`${norm(retailer.store)} `);
  const name =
    (titleIsFuller ? named.store : retailer.store) ||
    named.store ||
    address.store ||
    named.street ||
    retailer.street ||
    address.street ||
    title ||
    clean(input.title);

  const explicitCity = clean(input.city);
  const city =
    explicitCity.replace(/,\s*[A-Za-z]{2}$/, "") ||
    address.city ||
    named.city ||
    retailer.city;
  const state =
    toStateCode(clean(input.state)) ??
    address.state ??
    named.state ??
    retailer.state;
  const place = [city ? cityCase(city) : "", state ?? ""]
    .filter(Boolean)
    .join(", ");
  const said = place
    ? new RegExp(`(?:^| )${norm(place)}$`).test(norm(name))
    : true;
  return { name, place: said ? null : place };
}

/** One line for captions and accessible names: "Store · City, ST". */
export function storePlaceLine(input: StorePlaceInput): string {
  const { name, place } = storePlace(input);
  return [name, place].filter(Boolean).join(" · ");
}
