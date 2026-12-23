import type { Context } from "./checkinTypes";

export const PHOTOS_ONLY_INTRO =
  "Check in, check out, and add your photos.";
export const PHOTOS_ONLY_CLOCKED_IN_HINT =
  "Your hours are running. Add photos anytime or check out when you finish.";
export const PHOTOS_ONLY_SAVED_CLOCKED_IN_HINT =
  "Photos saved. Check out when you finish.";
export const PHOTOS_ONLY_DONE_BODY =
  "Your hours and photos are saved. Thanks!";

/**
 * True only when the check-in brand metadata carries an actual brand identity
 * or logo asset. Blank unbranded payloads render zero TenantLogo / initials box.
 */
export function hasCheckinBrandBadge(
  brand: Context["brand"] | null | undefined,
): boolean {
  if (!brand) return false;
  return Boolean(
    brand.name?.trim() ||
      brand.image?.trim() ||
      brand.logoUrl?.trim() ||
      brand.requestUrlName?.trim(),
  );
}

/**
 * Scrub any leftover brand text from a cached session context when the live
 * API marks the check-in link as unbranded `photosOnly`.
 */
export function scrubPhotosOnlyEventName(
  name: string | null | undefined,
  fallbackAddress?: string | null,
): string {
  const clean = (raw: string | null | undefined): string =>
    (raw ?? "")
      .replace(/\(\s*[^()]*kalshi[^()]*\)/gi, "")
      .replace(/[A-Za-z0-9_.-]*kalshi[A-Za-z0-9_.-]*/gi, "")
      .replace(/(?:\s*[·\-–—:|]\s*){2,}/g, " - ")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s·\-–—:|,]+|[\s·\-–—:|,]+$/g, "")
      .trim();
  return clean(name) || clean(fallbackAddress) || "Shift";
}

export function sanitizePhotosOnlyContext(ctx: Context): Context {
  if (!ctx.photosOnly) return ctx;
  return {
    ...ctx,
    photosOnly: true,
    timesheetOnly: false,
    brand: {
      name: "",
      primaryColor: null,
      image: null,
      logoUrl: null,
      requestUrlName: null,
    },
    resources: [],
    trainingUrl: "",
    coBrands: null,
    recentLocations: [],
    eventTypes: [],
    programPickerTitle: "",
    storeNameRequired: false,
    unfiledShifts: [],
    productQa: undefined,
    brandReadiness: undefined,
    storePrepKit: undefined,
    storeIdentity: null,
    storeNumberAsk: null,
    event: ctx.event
      ? {
          ...ctx.event,
          name: scrubPhotosOnlyEventName(ctx.event.name, ctx.event.address),
          storeManagerName: null,
          storeManagerPhone: null,
          eventType: null,
        }
      : undefined,
    template: ctx.template
      ? {
          id: ctx.template.id,
          name: "Photos",
          productSamples: false,
          productSales: false,
          sections: [],
          products: [],
          coBrandSections: [],
        }
      : {
          id: "photos",
          name: "Photos",
          productSamples: false,
          productSales: false,
          sections: [],
          products: [],
          coBrandSections: [],
        },
    photoBuckets:
      ctx.photoBuckets && ctx.photoBuckets.length > 0
        ? [
            {
              id: ctx.photoBuckets[0].id,
              name: "Photos",
              helper: "Take a photo or choose from your library",
              min: 0,
              accept: ctx.photoBuckets[0].accept || "image/*,video/*",
            },
          ]
        : [],
  };
}
