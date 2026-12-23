/**
 * Edit retailer: pure helpers for the panel that counts one retailer under
 * another in reports. No Relay imports, so this file is unit-tested alone.
 */
import { chainRowKey } from "@/shared/chainNames";
import { nameKey, plural } from "./storeNames";

export type TypedName = {
  name: string;
  /** Every way it was typed, the most used first. */
  spellings: readonly string[];
  events: number;
  recaps: number;
  /** The listed name it goes along with ("Total Vine" for "Total Vine #12"). */
  movesWith: string;
};

export type CombinedName = {
  uuid: string;
  name: string;
  canonicalName: string;
  events: number;
  recaps: number;
};

export type RetailerChoice = { name: string; events: number; recaps: number };

export type RetailerNames = {
  /** "" when no retailer was asked for, or it is no row of its own any more. */
  retailer: string;
  events: number;
  recaps: number;
  /** Spark counts every way of writing it as one name: move all of it. */
  movesAsOne: boolean;
  typedNames: readonly TypedName[];
  combined: readonly CombinedName[];
  retailers: readonly RetailerChoice[];
};

/** Counts for every date on record, unlike the numbers on the page. */
export const coverage = (row: { events: number; recaps: number }): string =>
  `${plural(row.events, "event")}, ${plural(row.recaps, "approved recap")}`;

const letters = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The retailers whose name holds every word typed, in the order given (the
 * server puts the closest spelling first). "heb" finds "H-E-B".
 */
export function matchRetailers<T extends { name: string }>(
  retailers: readonly T[],
  search: string,
): T[] {
  const words = search.split(/\s+/).map(letters).filter(Boolean);
  if (words.length === 0) return [...retailers];
  return retailers.filter((r) => {
    const name = letters(r.name);
    return words.every((word) => name.includes(word));
  });
}

/** The other ways a name was typed, for the line under it. */
export const otherSpellings = (typed: TypedName): string[] =>
  typed.spellings.filter((s) => s !== typed.name);

/** Whether the person chooses which typed names move, or the row moves whole. */
export const canChooseNames = (names: RetailerNames): boolean =>
  !names.movesAsOne && names.typedNames.length > 1;

/** Its numbered stores go along with a name, so they follow its tick. */
const leader = (names: RetailerNames, typed: TypedName): TypedName | undefined =>
  typed.movesWith ? names.typedNames.find((n) => n.name === typed.movesWith) : undefined;

export function isTicked(
  names: RetailerNames,
  typed: TypedName,
  unticked: ReadonlySet<string>,
): boolean {
  return isLocked(names, typed, unticked) || !unticked.has(typed.name);
}

/** A numbered store cannot be left behind while the name it follows moves. */
export function isLocked(
  names: RetailerNames,
  typed: TypedName,
  unticked: ReadonlySet<string>,
): boolean {
  const lead = leader(names, typed);
  return lead !== undefined && !unticked.has(lead.name);
}

/** The ticks after pressing one name. Names that follow it get the same tick. */
export function toggleName(
  names: RetailerNames,
  typed: TypedName,
  unticked: ReadonlySet<string>,
): Set<string> {
  const next = new Set(unticked);
  const off = !next.has(typed.name);
  for (const n of names.typedNames) {
    if (n.name !== typed.name && n.movesWith !== typed.name) continue;
    if (off) next.add(n.name);
    else next.delete(n.name);
  }
  return next;
}

/** What to send as `names`: null for the whole retailer, else the ticked ones. */
export function namesToMove(
  names: RetailerNames,
  unticked: ReadonlySet<string>,
): string[] | null {
  if (!canChooseNames(names)) return null;
  const ticked = names.typedNames.filter((n) => isTicked(names, n, unticked));
  return ticked.length === names.typedNames.length ? null : ticked.map((n) => n.name);
}

/** Why the ticked names cannot be saved, or null. The server checks the rest. */
export function namesBlocker(
  names: RetailerNames,
  unticked: ReadonlySet<string>,
): string | null {
  if (!canChooseNames(names)) return null;
  return names.typedNames.some((n) => isTicked(names, n, unticked))
    ? null
    : "Tick at least one name to move.";
}

/** A new name has letters or numbers and is not the name already shown. */
export const isNewName = (names: RetailerNames, typed: string): boolean =>
  letters(typed) !== "" && typed.trim().replace(/\s+/g, " ") !== names.retailer;

/**
 * A chain filter with the old retailer changed to its new name, or null when
 * the old one is not chosen in it.
 */
export function renamedChains(
  chains: readonly string[],
  from: string,
  to: string,
): string[] | null {
  const key = (name: string) => chainRowKey(name) || nameKey(name);
  const old = key(from);
  if (!to || old === key(to) || !chains.some((c) => key(c) === old)) return null;
  const renamed = chains.map((c) => (key(c) === old ? to : c));
  return renamed.filter((c, i) => renamed.findIndex((other) => key(other) === key(c)) === i);
}
