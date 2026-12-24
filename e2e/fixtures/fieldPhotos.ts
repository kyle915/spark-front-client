import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/**
 * Made-up demo photos that look like what comes off a phone: upright, wide,
 * dark, washed out, blurred, very tall, and one that does not load. The
 * pictures in ./field-photos were made from the sandbox's own artwork.
 */
export const PHONE_PHOTOS = [
  "upright-table",
  "dark-aisle",
  "wide-table",
  "does-not-load",
  "washed-out",
  "very-tall",
  "crooked-endcap",
  "blurred-shelf",
  "table-half-cut",
  "cold-case",
  "wide-shelf",
  "can-too-close",
  "far-away",
] as const;
export const FAILED_PHOTO = PHONE_PHOTOS.indexOf("does-not-load");

const STORES: ReadonlyArray<[name: string, state: string, address: string]> = [
  ["Whole Foods #104", "TX", "100 Example St, Austin, TX 78701"],
  ["Harris Teeter Neighborhood Food & Pharmacy #88 — SouthPark, Charlotte", "NC", "200 Example St, Charlotte, NC 28202"],
  ["Publix #412", "FL", "300 Example St, Tampa, FL 33602"],
  // Not every recap has its address.
  ["Sprouts #218", "CO", ""],
  ["Kroger #31", "TX", "500 Example St, Dallas, TX 75201"],
  ["Safeway #1204", "AZ", "600 Example St, Phoenix, AZ 85004"],
  ["Central Market #2", "TX", "700 Example St, Houston, TX 77002"],
  ["Sprouts #51", "AZ", "800 Example St, Tucson, AZ 85701"],
  ["Whole Foods #322", "FL", "900 Example St, Orlando, FL 32801"],
  ["Kroger #19", "TN", "150 Example St, Nashville, TN 37203"],
];
const WORDS = [
  "Sampling table at the front of the store",
  "Cold case with the new flavor on the second shelf from the top",
  "",
];

/** The day the made-up dashboard is opened on. */
export const TODAY = new Date("2026-12-23T18:00:00Z");
const dayBefore = (n: number) =>
  new Date(TODAY.getTime() - n * 86_400_000).toISOString().slice(0, 10);

export interface FieldPhoto {
  id: string;
  url: string;
  category: string;
  recapUuid: string;
  store: string;
  state: string;
  eventDate: string;
  isPick: boolean;
  caption: string;
  leadLast: boolean;
}

/** `recaps` demos, one each day back from two days ago, with `perRecap` photos each. */
export function fieldPhotos(recaps: number, perRecap = 3): FieldPhoto[] {
  return Array.from({ length: recaps * perRecap }, (_, i) => {
    const recap = Math.floor(i / perRecap);
    const [store, state] = STORES[recap % STORES.length];
    const first = i % perRecap === 0;
    // Each demo leads with the next picture in the list; the rest follow on.
    const picture = PHONE_PHOTOS[(recap + (i % perRecap) * 5) % PHONE_PHOTOS.length];
    return {
      id: `ph-${i}`,
      url: `https://storage.googleapis.com/spark-e2e-assets/field-${i}/${picture}.jpg`,
      category: first ? "Sampling" : "Other",
      recapUuid: `rc-${recap}`,
      store,
      state,
      eventDate: dayBefore(recap + 2),
      isPick: first,
      caption: first ? WORDS[recap % WORDS.length] : "",
      leadLast: false,
    };
  });
}

/** The recaps those photos came from, which carry the address. */
export const photoRecaps = (photos: FieldPhoto[], first = 10) => ({
  customRecaps: {
    edges: [...new Map(photos.map((photo) => [photo.recapUuid, photo])).values()]
      .slice(0, first)
      .map((photo) => ({
        node: {
          id: `CustomRecap:${photo.recapUuid}`,
          uuid: photo.recapUuid,
          eventDate: photo.eventDate,
          eventAddress: STORES.find(([name]) => name === photo.store)?.[2] || null,
          eventRetailer: photo.store,
          eventState: photo.state,
          customRecapFiles: photos
            .filter((other) => other.recapUuid === photo.recapUuid)
            .map((other) => ({
              url: other.url,
              displayUrl: other.url,
              leadLast: other.leadLast,
              fileType: { name: "image" },
              fileRecapCategory: { name: other.category },
            })),
        },
      })),
  },
});

/** What the server says for one page of photos. */
export const photoGallery = (photos: FieldPhoto[], total = photos.length) => ({
  tenantPhotoGallery: {
    total,
    categories: ["Sampling", "Other"],
    states: [...new Set(photos.map((photo) => photo.state))],
    photos,
  },
});

/** Serves the pictures, small or full size, and turns down the one that fails. */
export async function serveFieldPhotos(page: Page): Promise<void> {
  await page.route(/spark-e2e-assets(?:\/|%2F)(?:thumbs\/w\d+\/)?field-/, (route) => {
    const name = /([\w-]+)\.jpg/.exec(decodeURIComponent(route.request().url()))?.[1];
    if (!name || name === PHONE_PHOTOS[FAILED_PHOTO]) return route.fulfill({ status: 404 });
    return route.fulfill({
      contentType: "image/jpeg",
      body: readFileSync(`e2e/fixtures/field-photos/${name}.jpg`),
    });
  });
}
