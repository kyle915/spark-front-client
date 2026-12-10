import { useEffect, useState } from "react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  recapDisplayUrl,
  recapFileKind,
  recapFileUrl,
  recapGallerySlot,
  recapMediaBlob,
} from "@/utils/recapFileUrl";
import { directThumbUrl, thumbUrl } from "@/utils/thumb";

export interface QuickPeekPhoto {
  url: string;
  thumb: string;
  rawUrl: string;
  /** Original un-rewritten URL (e.g. `.heic`) for client-side fallback decode. */
  sourceRawUrl?: string;
  label: string;
  category: string;
}

type CustomPhotosPayload = {
  customRecap?: {
    customRecapFiles?: ReadonlyArray<{
      url?: string | null;
      displayUrl?: string | null;
      name?: string | null;
      fileType?: { name?: string | null } | null;
      fileRecapCategory?: { name?: string | null } | null;
    } | null> | null;
  } | null;
};

type LegacyPhotosPayload = {
  recap?: {
    recapFiles?: ReadonlyArray<{
      file?: string | null;
      displayUrl?: string | null;
      name?: string | null;
      fileType?: { name?: string | null } | null;
      fileRecapCategory?: { name?: string | null } | null;
    } | null> | null;
  } | null;
};

const CUSTOM_PHOTOS_QUERY = `
  query QuickPeekCustomRecapPhotos($uuid: ID) {
    customRecap(uuid: $uuid) {
      customRecapFiles {
        url
        displayUrl
        name
        fileType {
          name
        }
        fileRecapCategory {
          name
        }
      }
    }
  }
`;

const LEGACY_PHOTOS_QUERY = `
  query QuickPeekLegacyRecapPhotos($uuid: ID!) {
    recap(uuid: $uuid) {
      recapFiles {
        file
        displayUrl
        name
        fileType {
          name
        }
        fileRecapCategory {
          name
        }
      }
    }
  }
`;

const photoCache = new Map<string, QuickPeekPhoto[]>();
const photoInFlight = new Map<string, Promise<QuickPeekPhoto[]>>();

function rememberCachedPhotos(cacheKey: string, items: QuickPeekPhoto[]): void {
  if (photoCache.size >= 120) {
    const oldest = photoCache.keys().next().value;
    if (oldest) photoCache.delete(oldest);
  }
  photoCache.set(cacheKey, items);
}

async function fetchAndCacheQuickPeekPhotos(recap: {
  uuid: string;
  kind: "legacy" | "custom";
  name: string;
  heroImage: string | null;
  fileCount: number;
}): Promise<QuickPeekPhoto[]> {
  const key = `${recap.kind}:${recap.uuid}`;
  const existing = photoCache.get(key);
  if (existing) return existing;
  const pending = photoInFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      if (recap.kind === "custom") {
        const res = await executeAuthenticatedGraphQL<CustomPhotosPayload>(
          CUSTOM_PHOTOS_QUERY,
          { uuid: recap.uuid },
          { operationKind: "query" },
        );
        const files = res.data?.customRecap?.customRecapFiles ?? [];
        const normalized = normalizeQuickPeekPhotos(
          files
            .filter((f): f is NonNullable<typeof f> => Boolean(f))
            .map((f) => ({
              rawUrl: (f.url ?? "").trim(),
              displayUrl: (f.displayUrl ?? f.url ?? "").trim(),
              name: (f.name ?? "").trim(),
              fileTypeName: (f.fileType?.name ?? "").trim(),
              category: (f.fileRecapCategory?.name ?? "").trim(),
            })),
          recap.heroImage,
          recap.name,
        );
        rememberCachedPhotos(key, normalized);
        return normalized;
      }
      const res = await executeAuthenticatedGraphQL<LegacyPhotosPayload>(
        LEGACY_PHOTOS_QUERY,
        { uuid: recap.uuid },
        { operationKind: "query" },
      );
      const files = res.data?.recap?.recapFiles ?? [];
      const normalized = normalizeQuickPeekPhotos(
        files
          .filter((f): f is NonNullable<typeof f> => Boolean(f))
          .map((f) => ({
            rawUrl: (f.file ?? "").trim(),
            displayUrl: (f.displayUrl ?? f.file ?? "").trim(),
            name: (f.name ?? "").trim(),
            fileTypeName: (f.fileType?.name ?? "").trim(),
            category: (f.fileRecapCategory?.name ?? "").trim(),
          })),
        recap.heroImage,
        recap.name,
      );
      rememberCachedPhotos(key, normalized);
      return normalized;
    } finally {
      photoInFlight.delete(key);
    }
  })();

  photoInFlight.set(key, task);
  return task;
}

export async function fetchQuickPeekPhotos(recap: {
  uuid: string;
  kind: "legacy" | "custom";
  name: string;
  heroImage: string | null;
  fileCount: number;
}): Promise<QuickPeekPhoto[]> {
  return fetchAndCacheQuickPeekPhotos(recap);
}

/**
 * Hover-intent (`120ms`) and queue `i + 1` preloader so opening or stepping
 * Recap Quick-Peek renders the filmstrip immediately with zero spinner.
 */
export function prefetchQuickPeekPhotos(
  recap:
    | {
        uuid: string;
        kind: "legacy" | "custom";
        name: string;
        heroImage: string | null;
        fileCount: number;
      }
    | null
    | undefined,
): void {
  if (!recap?.uuid || recap.fileCount <= 0) return;
  const key = `${recap.kind}:${recap.uuid}`;
  if (photoCache.has(key) || photoInFlight.has(key)) return;
  void fetchAndCacheQuickPeekPhotos(recap).catch(() => {});
}

/**
 * Extract a canonical object key so a pre-thumbed hero URL
 * (`/api/public/img/thumb?path=...` or `thumbs/w400/<blob>.webp`) deduplicates
 * cleanly against the underlying `storage.googleapis.com/<bucket>/<blob>` URL.
 */
export function canonicalPhotoKey(raw: string | null | undefined): string {
  if (!raw) return "";
  let candidate = raw.trim();
  if (!candidate) return "";

  try {
    if (/^https?:\/\//i.test(candidate)) {
      const parsed = new URL(candidate);
      const innerPath = parsed.searchParams.get("path");
      if (innerPath) {
        candidate = decodeURIComponent(innerPath);
      }
    }
  } catch {
    /* keep original candidate */
  }

  const blob = recapMediaBlob(candidate);
  if (blob) {
    // Unwrap direct GCS thumbnail keys: `thumbs/w400/<blob>.webp` -> `<blob>`
    const unwrapped = blob
      .replace(/^thumbs\/w\d+\//i, "")
      .replace(/\.(webp|jpe?g)$/i, "");
    return unwrapped.replace(/\.(hei[cf]|jpe?g|png|webp|gif)$/i, "").toLowerCase();
  }

  return candidate
    .split("?")[0]!
    .split("#")[0]!
    .replace(/\.(hei[cf]|jpe?g|png|webp|gif)$/i, "")
    .toLowerCase();
}

export function isRenderableQuickPeekPhoto(item: {
  rawUrl: string;
  displayUrl: string;
  name?: string;
  fileTypeName?: string;
  category?: string;
}): boolean {
  const combined = `${item.rawUrl} ${item.displayUrl} ${item.name ?? ""}`.toLowerCase();
  if (
    combined.includes("recaps/pdfs/") ||
    combined.startsWith("custom recap pdf -") ||
    combined.startsWith("recap pdf -")
  ) {
    return false;
  }
  if (
    recapFileKind(item.rawUrl) === "pdf" ||
    recapFileKind(item.displayUrl) === "pdf" ||
    recapFileKind(item.rawUrl) === "video" ||
    recapFileKind(item.displayUrl) === "video"
  ) {
    return false;
  }
  const slot = recapGallerySlot({
    url: item.rawUrl,
    displayUrl: item.displayUrl,
    fileTypeName: item.fileTypeName,
    categoryName: item.category,
  });
  return slot === "image";
}

export function normalizeQuickPeekPhotos(
  rawItems: Array<{
    rawUrl: string;
    displayUrl: string;
    name: string;
    fileTypeName?: string;
    category: string;
  }>,
  heroUrl: string | null,
  fallbackName: string,
): QuickPeekPhoto[] {
  const seenKeys = new Set<string>();
  const out: QuickPeekPhoto[] = [];

  for (const item of rawItems) {
    if (!isRenderableQuickPeekPhoto(item)) continue;
    const resolvedRaw = recapDisplayUrl(item.displayUrl || item.rawUrl);
    if (!resolvedRaw) continue;

    const key = canonicalPhotoKey(resolvedRaw) || canonicalPhotoKey(item.rawUrl);
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);

    const sourceRawUrl = recapFileUrl(item.rawUrl || item.displayUrl);
    out.push({
      url: directThumbUrl(resolvedRaw, 800) || thumbUrl(resolvedRaw, 800) || resolvedRaw,
      thumb: directThumbUrl(resolvedRaw, 400) || thumbUrl(resolvedRaw, 400) || resolvedRaw,
      rawUrl: resolvedRaw,
      sourceRawUrl: sourceRawUrl || resolvedRaw,
      label: item.name || item.category || fallbackName,
      category: item.category,
    });
  }

  // Only fall back to heroUrl if the file list returned zero valid images.
  if (
    out.length === 0 &&
    heroUrl &&
    recapFileKind(heroUrl) !== "video" &&
    recapFileKind(heroUrl) !== "pdf"
  ) {
    const resolvedHero = recapDisplayUrl(heroUrl) || heroUrl;
    out.push({
      url: thumbUrl(resolvedHero, 800) || resolvedHero,
      thumb: thumbUrl(resolvedHero, 400) || resolvedHero,
      rawUrl: resolvedHero,
      label: fallbackName,
      category: "",
    });
  } else if (out.length > 1 && heroUrl) {
    // Keep the card's hero photo in slot 0 so opening Quick Peek doesn't jump frames.
    const heroKey = canonicalPhotoKey(heroUrl);
    const heroIdx = heroKey
      ? out.findIndex((p) => canonicalPhotoKey(p.rawUrl) === heroKey)
      : -1;
    if (heroIdx > 0) {
      const [picked] = out.splice(heroIdx, 1);
      if (picked) out.unshift(picked);
    }
  }

  return out;
}

export function useQuickPeekPhotos(
  recap: {
    uuid: string;
    kind: "legacy" | "custom";
    name: string;
    heroImage: string | null;
    fileCount: number;
  } | null,
  open: boolean,
): { photos: QuickPeekPhoto[]; loadingPhotos: boolean } {
  const recapUuid = recap?.uuid ?? "";
  const recapKind = recap?.kind ?? "custom";
  const recapFileCount = recap?.fileCount ?? 0;
  const recapHeroImage = recap?.heroImage ?? null;
  const recapName = recap?.name ?? "";
  const cacheKey = recap ? `${recapKind}:${recapUuid}` : "";
  const [fetched, setFetched] = useState<{
    key: string;
    items: QuickPeekPhoto[];
  } | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !recapUuid || recapFileCount <= 0) return;
    const key = `${recapKind}:${recapUuid}`;
    const cached = photoCache.get(key);
    if (cached) {
      setFetched({ key, items: cached });
      return;
    }

    let cancelled = false;
    setLoadingKey(key);

    const load = async () => {
      try {
        if (recapKind === "custom") {
          const res = await executeAuthenticatedGraphQL<CustomPhotosPayload>(
            CUSTOM_PHOTOS_QUERY,
            { uuid: recapUuid },
            { operationKind: "query" },
          );
          if (cancelled) return;
          const files = res.data?.customRecap?.customRecapFiles ?? [];
          const normalized = normalizeQuickPeekPhotos(
            files
              .filter((f): f is NonNullable<typeof f> => Boolean(f))
              .map((f) => ({
                rawUrl: (f.url ?? "").trim(),
                displayUrl: (f.displayUrl ?? f.url ?? "").trim(),
                name: (f.name ?? "").trim(),
                fileTypeName: (f.fileType?.name ?? "").trim(),
                category: (f.fileRecapCategory?.name ?? "").trim(),
              })),
            recapHeroImage,
            recapName,
          );
          rememberCachedPhotos(key, normalized);
          setFetched({ key, items: normalized });
        } else {
          const res = await executeAuthenticatedGraphQL<LegacyPhotosPayload>(
            LEGACY_PHOTOS_QUERY,
            { uuid: recapUuid },
            { operationKind: "query" },
          );
          if (cancelled) return;
          const files = res.data?.recap?.recapFiles ?? [];
          const normalized = normalizeQuickPeekPhotos(
            files
              .filter((f): f is NonNullable<typeof f> => Boolean(f))
              .map((f) => ({
                rawUrl: (f.file ?? "").trim(),
                displayUrl: (f.displayUrl ?? f.file ?? "").trim(),
                name: (f.name ?? "").trim(),
                fileTypeName: (f.fileType?.name ?? "").trim(),
                category: (f.fileRecapCategory?.name ?? "").trim(),
              })),
            recapHeroImage,
            recapName,
          );
          rememberCachedPhotos(key, normalized);
          setFetched({ key, items: normalized });
        }
      } catch {
        // Keep hero image fallback silently on network error.
      } finally {
        if (!cancelled) {
          setLoadingKey((cur) => (cur === key ? null : cur));
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, recapUuid, recapKind, recapFileCount, recapHeroImage, recapName]);

  if (!recap) return { photos: [], loadingPhotos: false };

  const cached = photoCache.get(cacheKey);
  if (cached && cached.length > 0) {
    return { photos: cached, loadingPhotos: false };
  }
  if (fetched && fetched.key === cacheKey && fetched.items.length > 0) {
    return { photos: fetched.items, loadingPhotos: false };
  }

  const fallback: QuickPeekPhoto[] = recap.heroImage
    ? [
        {
          url: recap.heroImage,
          thumb: thumbUrl(recap.heroImage, 400) || recap.heroImage,
          rawUrl: recap.heroImage,
          label: recap.name,
          category: "",
        },
      ]
    : [];

  return {
    photos: fallback,
    loadingPhotos: loadingKey === cacheKey,
  };
}
