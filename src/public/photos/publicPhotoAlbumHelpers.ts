export interface RawPhotoAlbumItem {
  id?: string;
  url: string;
  category?: string | null;
  caption?: string | null;
  store?: string | null;
  retailer?: string | null;
  market?: string | null;
  state?: string | null;
  eventDate?: string | null;
}

export interface RawPhotoAlbumPayload {
  ok?: boolean;
  brand?: {
    name?: string | null;
    logoUrl?: string | null;
    primaryColor?: string | null;
    accentColor?: string | null;
  } | null;
  brandName?: string | null;
  title?: string | null;
  note?: string | null;
  subtitle?: string | null;
  createdAt?: string | null;
  photoCount?: number | null;
  photos?: RawPhotoAlbumItem[] | null;
}

export interface NormalizedPhotoAlbum {
  brandName: string;
  brandLogoUrl: string | null;
  title: string;
  subtitle: string;
  createdAt: string | null;
  photoCount: number;
  photos: Array<{
    id: string;
    url: string;
    category: string;
    caption: string;
    store: string;
    retailer: string;
    market: string;
    state: string;
    eventDate: string;
  }>;
}

export function normalizePhotoAlbumPayload(
  raw: RawPhotoAlbumPayload,
): NormalizedPhotoAlbum {
  const photos = (raw.photos ?? [])
    .filter((p): p is RawPhotoAlbumItem => Boolean(p && p.url))
    .map((p, idx) => ({
      id: p.id || `photo-${idx}`,
      url: p.url,
      category: (p.category || "").trim(),
      caption: (p.caption || "").trim(),
      store: (p.store || "").trim(),
      retailer: (p.retailer || "").trim(),
      market: (p.market || "").trim(),
      state: (p.state || "").trim(),
      eventDate: (p.eventDate || "").trim(),
    }));

  const brandName =
    (raw.brand?.name || raw.brandName || "").trim() || "Brand";
  const brandLogoUrl = (raw.brand?.logoUrl || "").trim() || null;
  const title =
    (raw.title || "").trim() || `${brandName} · Curated Field Album`;
  const subtitle = (raw.note || raw.subtitle || "").trim();
  const photoCount =
    typeof raw.photoCount === "number" && Number.isFinite(raw.photoCount)
      ? raw.photoCount
      : photos.length;

  return {
    brandName,
    brandLogoUrl,
    title,
    subtitle,
    createdAt: raw.createdAt || null,
    photoCount,
    photos,
  };
}
