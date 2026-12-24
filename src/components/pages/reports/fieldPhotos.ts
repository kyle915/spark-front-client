/** Pure helpers for the program report's "From the field" photos. */
import { spellingKey } from "@/lib/placeNames";
import { formatEventDisplayTitle } from "@/utils/eventDisplayTitle";
import { formatEventDate } from "@/utils/eventLabel";
import { thumbUrl } from "@/utils/thumb";

export type FieldPhotoView = "best" | "all";

type BestPhoto = {
  caption: string;
  store: string;
  state: string;
  eventDate: string;
};

const shortDay = (iso: string): string => {
  const [y, m, d] = (iso || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/** Walk-up events are named "11/8/2026 - <address>"; drop the date. */
const cleanStore = (store: string): string =>
  store.trim().replace(/^\d{1,2}\/\d{1,2}\/\d{2,4}\s*[-–—]\s*/, "");

/**
 * "Sampling table at the store entrance · Costco, CA · Oct 11". The
 * description comes first when there is one; the place and day follow.
 */
export const bestPhotoCaption = (p: BestPhoto): string => {
  const where = [cleanStore(p.store), p.state.trim()].filter(Boolean).join(", ");
  return [p.caption.trim(), where, shortDay(p.eventDate)].filter(Boolean).join(" · ");
};

/** One photo as the report's Photos section shows it, with its words under it. */
export type ReportPhoto = {
  id: string;
  /** The size the card shows. The viewer opens on the same one, so it is there at once. */
  url: string;
  store: string;
  /** "TX" and "Dec 21, 2026" */
  place: string[];
  /** What the photo shows, when Spark has a line on it. */
  about: string;
  /** All of it in one line, for the viewer. */
  caption: string;
};

export const photoCount = (n: number): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? "photo" : "photos"}`;

export const reportPhoto = (p: BestPhoto & { id: string; url: string }): ReportPhoto => ({
  id: p.id,
  url: thumbUrl(p.url, 800) || p.url,
  store:
    formatEventDisplayTitle({
      rawName: p.store,
      retailerName: p.store,
      state: p.state,
      forClient: true,
    }).title || "Field activation",
  place: [p.state.trim(), formatEventDate(p.eventDate)],
  about: p.caption.trim(),
  caption: bestPhotoCaption(p),
});

export type StopPhoto = {
  url: string;
  store: string;
  state: string;
  eventDate: string;
};

/**
 * One frame per store, state and date for Best photos. Later frames of the same
 * stop are returned separately so All photos can show them.
 * A photo with no store is its own stop.
 */
export function onePhotoPerStop<T extends StopPhoto>(
  photos: readonly T[],
): { best: T[]; rest: T[] } {
  const seen = new Set<string>();
  const best: T[] = [];
  const rest: T[] = [];
  photos.forEach((photo, index) => {
    const store = spellingKey(cleanStore(photo.store));
    const day = (photo.eventDate || "").slice(0, 10);
    const key = store
      ? `${store}|${photo.state.trim().toUpperCase()}|${day}`
      : `nostore:${photo.url || index}`;
    if (seen.has(key)) rest.push(photo);
    else {
      seen.add(key);
      best.push(photo);
    }
  });
  return { best, rest };
}
