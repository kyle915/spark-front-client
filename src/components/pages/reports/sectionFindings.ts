/**
 * The one sentence a results section opens with. Each is put together from
 * figures the section already prints. Where they do not name one clear answer
 * there is no sentence: a tie, a single row, or a count that is not complete.
 */

const count = (n: number): string => Math.round(n).toLocaleString("en-US");
const some = (n: number, one: string, many = `${one}s`): string =>
  `${count(n)} ${n === 1 ? one : many}`;

/** The one row above all the others, or null when there is no such row. */
export function clearLeader<T>(
  rows: ReadonlyArray<T>,
  value: (row: T) => number | null | undefined,
): { row: T; value: number } | null {
  const known = rows.flatMap((row) => {
    const n = value(row);
    return typeof n === "number" && Number.isFinite(n) ? [{ row, value: n }] : [];
  });
  if (known.length < 2) return null;
  const top = known.reduce((best, next) => (next.value > best.value ? next : best));
  const alone = known.filter((next) => next.value === top.value).length === 1;
  return alone && top.value > 0 ? top : null;
}

export interface ProductFigures {
  readonly productName: string;
  readonly samplesCount: number;
  readonly unitsSold: number;
}

/** The server sends at most this many products, the best sellers first. */
export const MOST_PRODUCTS_SENT = 24;

/** "5 products", or "the top 24 products" when the brand may have more than were sent. */
export const listedProducts = (n: number): string =>
  n >= MOST_PRODUCTS_SENT ? `the top ${count(n)} products` : some(n, "product");

/**
 * "Peach Basil sold the most of 5 products: 46 units." With units that belong
 * to no product, who sold the most is not known, so it is about samples.
 */
export function productFinding(
  products: ReadonlyArray<ProductFigures>,
  soldCountsComplete: boolean,
): string | null {
  const all = listedProducts(products.length);
  const sold = soldCountsComplete ? clearLeader(products, (p) => p.unitsSold) : null;
  if (sold) {
    return `${sold.row.productName} sold the most of ${all}: ${some(sold.value, "unit")}.`;
  }
  if (soldCountsComplete && products.some((p) => p.unitsSold > 0)) return null;
  const sampled = clearLeader(products, (p) => p.samplesCount);
  return sampled
    ? `${sampled.row.productName} was sampled the most of ${all}: ${some(sampled.value, "sample")}.`
    : null;
}

export interface MapFigures {
  readonly name: string;
  readonly value: number;
  readonly events: number;
}

/** One event says little about a place, so a leader needs at least this many. */
export const LEAST_EVENTS = 2;

/**
 * "Texas leads 6 states with 1,126 consumers sampled." `figure` writes the value
 * the way the map does, and two states that print the same figure are a tie. A
 * rate is compared only between states with enough events, and says so.
 */
export function mapFinding(
  states: ReadonlyArray<MapFigures>,
  figure: (value: number) => string,
  isRate = false,
): string | null {
  const compared = isRate ? states.filter((s) => s.events >= LEAST_EVENTS) : states;
  const top = clearLeader(compared, (s) => s.value);
  if (!top || top.row.events < LEAST_EVENTS) return null;
  const printed = figure(top.value);
  if (compared.filter((s) => figure(s.value) === printed).length > 1) return null;
  return isRate
    ? `Of ${count(compared.length)} states with ${LEAST_EVENTS} or more events, ${top.row.name} leads with ${printed}.`
    : `${top.row.name} leads ${count(states.length)} states with ${printed}.`;
}

/** "Taste came up most, in 32 of 60 recaps." */
export function mentionFinding(
  bars: ReadonlyArray<{ readonly label: string; readonly value: number }>,
  recapCount: number | null | undefined,
): string | null {
  const top = clearLeader(bars, (b) => b.value);
  if (!top) return null;
  const of = recapCount && recapCount >= top.value ? ` of ${some(recapCount, "recap")}` : "";
  return `${top.row.label} came up most, in ${of ? `${count(top.value)}${of}` : some(top.value, "recap")}.`;
}

/** "The product was on the shelf at 34 of 42 retail visits with a shelf photo." */
export const shelfFinding = (onShelf: number, visits: number): string | null =>
  visits > 0 && onShelf >= 0 && onShelf <= visits
    ? `The product was on the shelf at ${count(onShelf)} of ${count(visits)} retail ${visits === 1 ? "visit" : "visits"} with a shelf photo.`
    : null;

/** "The week of Oct 12 was the busiest: 9 of 48 requests." */
export function weekFinding(
  labels: ReadonlyArray<string>,
  values: ReadonlyArray<number>,
): string | null {
  const weeks = labels.map((label, i) => ({ label, value: values[i] ?? 0 }));
  const top = clearLeader(weeks, (w) => w.value);
  if (!top || weeks.filter((w) => w.value > 0).length < 2) return null;
  const total = weeks.reduce((sum, w) => sum + w.value, 0);
  return `The week of ${top.row.label} was the busiest: ${count(top.value)} of ${some(total, "request")}.`;
}

/** "Retail demo is 31 of 41 events." With one event there is no mix to speak of. */
export function mixFinding(
  parts: ReadonlyArray<{ readonly label: string; readonly value: number }>,
  noun: string,
): string | null {
  const top = clearLeader(parts, (p) => p.value);
  if (!top) return null;
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  if (total < 2) return null;
  return `${top.row.label} is ${count(top.value)} of ${some(total, noun)}.`;
}

/**
 * "Of those with 3 or more demos, Sprouts sold the most per demo: 6.2 units over
 * 12 demos." Compared as printed, so two rows that both read 6.2 give no sentence.
 */
export function perDemoFinding(
  rows: ReadonlyArray<{
    readonly label: string;
    readonly visits: number;
    readonly avgUnitsPerDemo?: number | null;
  }>,
  leastDemos = 3,
): string | null {
  const top = clearLeader(
    rows.filter((r) => r.visits >= leastDemos),
    (r) => (typeof r.avgUnitsPerDemo === "number" ? Number(r.avgUnitsPerDemo.toFixed(1)) : null),
  );
  return top
    ? `Of those with ${count(leastDemos)} or more demos, ${top.row.label} sold the most per demo: ${top.value.toFixed(1)} units over ${some(top.row.visits, "demo")}.`
    : null;
}

/** "Peach Basil sold the most in 3 of 4 states." Needs one product to lead in two or more. */
export function regionFinding(
  states: ReadonlyArray<{
    readonly soldStatus: string;
    readonly soldProduct: string | null | undefined;
    readonly sampledStatus: string;
    readonly sampledProduct: string | null | undefined;
  }>,
  hasSold: boolean,
): string | null {
  const wins = new Map<string, number>();
  for (const state of states) {
    const product = hasSold ? state.soldProduct : state.sampledProduct;
    const status = hasSold ? state.soldStatus : state.sampledStatus;
    if (status === "ready" && product) wins.set(product, (wins.get(product) ?? 0) + 1);
  }
  const ranked = [...wins].sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  if (!top || top[1] < 2 || ranked[1]?.[1] === top[1]) return null;
  return `${top[0]} ${hasSold ? "sold" : "was sampled"} the most in ${count(top[1])} of ${count(states.length)} states.`;
}

/** "Each event sampled 45 consumers on average, up from 40." Both figures as printed. */
export const perEventFinding = (now: string, before: string, up: boolean): string | null =>
  now === before
    ? null
    : `Each event sampled ${now} ${now === "1" ? "consumer" : "consumers"} on average, ${up ? "up" : "down"} from ${before}.`;
