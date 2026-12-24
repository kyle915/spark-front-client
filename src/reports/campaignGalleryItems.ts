import type { SharedPhotoGalleryItem } from "@/public/SharedPhotoGallerySheet";
import type { CampaignReportPhoto } from "./CampaignReportView";

/** The photos as the full gallery lists them, grouped when their captions share a first part. */
export function campaignGalleryItems(
  photos: ReadonlyArray<CampaignReportPhoto>,
): SharedPhotoGalleryItem[] {
  const prefixes = photos.map((p) => {
    const raw = (p.caption || "").trim();
    if (!raw) return "";
    const parts = raw.split(/\s*(?:·|—|–|\s-\s)\s*/);
    return parts.length >= 2 ? parts[0].trim() : "";
  });
  const nonEmpty = prefixes.filter(Boolean);
  const uniquePrefixes = new Set(nonEmpty);
  const usePrefixes =
    nonEmpty.length >= 2 &&
    uniquePrefixes.size >= 2 &&
    uniquePrefixes.size <= 8 &&
    nonEmpty.length > uniquePrefixes.size;

  return photos.map((p, idx) => ({
    url: p.url,
    title: p.caption || `Activation photo ${idx + 1}`,
    caption: p.caption || undefined,
    group: usePrefixes ? prefixes[idx] || "Other photos" : "Photo highlights",
  }));
}
