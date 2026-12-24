import { recapDisplayUrl, recapGallerySlot } from "@/utils/recapFileUrl";

/**
 * Pick the photo that represents a recap on client-facing program views
 * (Home "at a glance", the program report gallery).
 *
 * A recap's stored "hero" image is simply its first file, which is often a
 * receipt or product-spend photo. Those must never be shown as a program
 * highlight, so this looks at each file's CATEGORY and returns the first
 * real field photo — preferring sampling / booth / setup shots — or null
 * when the recap only has receipts (the recap is then left out). A blurry
 * or dark photo is used only when the recap has nothing clearer.
 */
export type FieldPhotoFile = {
  url?: string | null;
  displayUrl?: string | null;
  fileType?: { name?: string | null } | null;
  fileRecapCategory?: { name?: string | null } | null;
  leadLast?: boolean | null;
};

/** How many photos the two photo sections ask for. The most the server gives at once. */
export const FIELD_PHOTO_PAGE = 120;

/** The same photos in the same order, with blurry, dark and very small ones moved to the end. */
export function leadLastToEnd<T extends { leadLast?: boolean | null }>(
  photos: readonly T[],
): T[] {
  return [
    ...photos.filter((photo) => !photo.leadLast),
    ...photos.filter((photo) => photo.leadLast),
  ];
}

// Money / paperwork buckets: never a program photo.
const NOT_A_FIELD_PHOTO_RE =
  /receipt|product\s*spend|account\s*spend|expense|spend|invoice|mileage|odometer|paperwork|signature/i;

// Buckets that are the story of the activation.
const PREFERRED_RE =
  /sampling|action|consumer|engag|booth|table|set\s*-?up|display|event|photo|activation/i;

export function isFieldPhotoCategory(name: string | null | undefined): boolean {
  return !NOT_A_FIELD_PHOTO_RE.test(name ?? "");
}

const sourceOf = (file: FieldPhotoFile): string =>
  recapDisplayUrl(file.displayUrl || file.url || "") || "";

/** The photo and the file it came from. Photos in `failed` did not load, so another one stands in. */
export function pickFieldPhotoFile(
  files: readonly (FieldPhotoFile | null | undefined)[] | null | undefined,
  failed?: ReadonlySet<string>,
): { src: string; file: FieldPhotoFile } | null {
  const images = (files ?? []).filter((f): f is FieldPhotoFile => {
    if (!f) return false;
    const category = f.fileRecapCategory?.name;
    if (!isFieldPhotoCategory(category) || failed?.has(sourceOf(f))) return false;
    return (
      recapGallerySlot({
        url: f.url,
        displayUrl: f.displayUrl,
        fileTypeName: f.fileType?.name,
        categoryName: category,
      }) === "image"
    );
  });
  if (images.length === 0) return null;
  const clear = images.filter((f) => !f.leadLast);
  const pool = clear.length > 0 ? clear : images;
  const best =
    pool.find((f) => PREFERRED_RE.test(f.fileRecapCategory?.name ?? "")) ??
    pool[0];
  const src = sourceOf(best);
  return src ? { src, file: best } : null;
}

export const pickFieldPhoto = (
  files: readonly (FieldPhotoFile | null | undefined)[] | null | undefined,
): string | null => pickFieldPhotoFile(files)?.src ?? null;
