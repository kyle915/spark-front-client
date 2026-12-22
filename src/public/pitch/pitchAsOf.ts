type Dated = { createdAt?: string | null; periodStart?: string; periodEnd?: string };

const day = (d: Date, timeZone?: string) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });

/** Dates like 2026-09-23 have no time, so read them in UTC or they slip a day. */
const plainDay = (iso: string) => day(new Date(`${iso.slice(0, 10)}T00:00:00Z`), "UTC");

/**
 * A readout keeps the results it was made with. Shelf photos and lift can still
 * refresh, so this only speaks for the results.
 */
export function pitchAsOfLabel(deck: Dated): string {
  const made = deck.createdAt ? new Date(deck.createdAt) : null;
  if (!made || Number.isNaN(made.getTime())) return "";
  const asOf = `Results as of ${day(made)}`;
  return deck.periodStart && deck.periodEnd
    ? `${asOf}, for demos ${plainDay(deck.periodStart)} to ${plainDay(deck.periodEnd)}. These numbers do not change.`
    : `${asOf}. These numbers do not change.`;
}
