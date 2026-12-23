import { useEffect, useState } from "react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { maxGeofenceMismatch } from "@/components/staffing/geofenceHelpers";
import type { RecapAiQaQueriesSummaryQuery$data } from "@api/queries/__generated__/RecapAiQaQueriesSummaryQuery.graphql";
import type { RecapReceiptsPanelQuery$data } from "./__generated__/RecapReceiptsPanelQuery.graphql";
import { seedRecapGeofenceCache } from "./useRecapGeofenceMismatch";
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

export type QuickPeekReviewerSummary = NonNullable<
  RecapAiQaQueriesSummaryQuery$data["recapReviewerSummary"]
>;

export type QuickPeekReceiptAudit = NonNullable<
  RecapReceiptsPanelQuery$data["recapReceiptAudit"]
>;

export interface QuickPeekRecapInput {
  uuid: string;
  id?: string;
  eventId?: string | null;
  kind: "legacy" | "custom";
  name: string;
  heroImage: string | null;
  fileCount: number;
}

export interface QuickPeekBundleOptions {
  includeOps?: boolean;
}

export interface QuickPeekBundleData {
  photos: QuickPeekPhoto[];
  eventId: string | null;
  geofenceMismatchMiles: number | null;
  geofenceResolved: boolean;
  reviewerSummary: QuickPeekReviewerSummary | null;
  receiptAudit: QuickPeekReceiptAudit | null;
  includesOps: boolean;
}

export interface QuickPeekBundleResult {
  photos: QuickPeekPhoto[];
  loadingPhotos: boolean;
  eventId?: string | null;
  geofenceMismatchMiles?: number | null;
  geofenceResolved?: boolean;
  reviewerSummary?: QuickPeekReviewerSummary | null;
  receiptAudit?: QuickPeekReceiptAudit | null;
  opsReady?: boolean;
  opsPending?: boolean;
}

type QuickPeekBundlePayload = {
  customRecap?: {
    eventId?: string | null;
    customRecapFiles?: ReadonlyArray<{
      url?: string | null;
      displayUrl?: string | null;
      name?: string | null;
      fileType?: { name?: string | null } | null;
      fileRecapCategory?: { name?: string | null } | null;
    } | null> | null;
  } | null;
  recap?: {
    eventId?: string | null;
    recapFiles?: ReadonlyArray<{
      file?: string | null;
      displayUrl?: string | null;
      name?: string | null;
      fileType?: { name?: string | null } | null;
      fileRecapCategory?: { name?: string | null } | null;
    } | null> | null;
  } | null;
  attendances?: {
    edges?: ReadonlyArray<{
      node?: {
        geofenceMismatchMiles?: number | null;
      } | null;
    } | null> | null;
  } | null;
  recapReviewerSummary?: QuickPeekReviewerSummary | null;
  recapReceiptAudit?: QuickPeekReceiptAudit | null;
};

const QUICK_PEEK_BUNDLE_QUERY = `
  query QuickPeekRecapBundle(
    $uuid: ID!
    $recapId: ID!
    $eventId: ID
    $isCustom: Boolean!
    $isLegacy: Boolean!
    $includeAttendance: Boolean!
    $includeOps: Boolean!
    $includeReceiptAudit: Boolean!
  ) {
    customRecap(uuid: $uuid) @include(if: $isCustom) {
      eventId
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
    recap(uuid: $uuid) @include(if: $isLegacy) {
      eventId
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
    attendances(first: 25, filters: { eventId: $eventId }) @include(if: $includeAttendance) {
      edges {
        node {
          geofenceMismatchMiles
        }
      }
    }
    recapReviewerSummary(
      recapId: $recapId
      isCustom: $isCustom
      generateIfMissing: false
    ) @include(if: $includeOps) {
      whatHappened
      followUpQuestion
      cached
      source
      looksOff {
        code
        label
        severity
      }
      feedback {
        themes
        competitorProducts
        objections
        purchaseIntent
      }
      visualQaNotes
      moderationFlags
      safetyWarning
    }
    recapReceiptAudit(recapId: $recapId) @include(if: $includeReceiptAudit) {
      waitingCount
      flagsEnabled
      totals {
        product
        other
        unitemized
        fees
        tax
        total
        receipts
      }
      readings {
        id
        fileId
        fileUrl
        status
        merchant
        storeNumber
        address
        city
        stateCode
        ticketNumber
        register
        receiptDate
        purchaseTime
        subtotal
        fees
        tax
        total
        cardLast4
        confidence
        arithmeticOk
        arithmeticNote
        model
        readAt
        error
        countedHere
        alsoOnRecapUuids
        lineItems {
          name
          qty
          unitPrice
          amount
          isBrand
        }
      }
      flags {
        id
        recapUuid
        kind
        kindLabel
        severity
        explanation
        otherRecapUuid
        createdAt
        resolvedAt
        resolvedByName
        resolutionNote
        autoCleared
      }
    }
  }
`;

const photoCache = new Map<string, QuickPeekPhoto[]>();
const bundleCache = new Map<string, QuickPeekBundleData>();
const bundleInFlight = new Map<string, Promise<QuickPeekBundleData>>();

function rememberCachedPhotos(cacheKey: string, items: QuickPeekPhoto[]): void {
  if (photoCache.size >= 120) {
    const oldest = photoCache.keys().next().value;
    if (oldest) photoCache.delete(oldest);
  }
  photoCache.set(cacheKey, items);
}

function rememberCachedBundle(cacheKey: string, data: QuickPeekBundleData): void {
  if (bundleCache.size >= 120) {
    const oldest = bundleCache.keys().next().value;
    if (oldest) bundleCache.delete(oldest);
  }
  bundleCache.set(cacheKey, data);
}

function bundleKeyFor(
  kind: "legacy" | "custom",
  uuid: string,
  includeOps: boolean,
): string {
  return `${kind}:${uuid}:${includeOps ? "ops" : "client"}`;
}

function readCachedBundle(
  kind: "legacy" | "custom",
  uuid: string,
  includeOps: boolean,
): QuickPeekBundleData | undefined {
  if (includeOps) {
    return bundleCache.get(bundleKeyFor(kind, uuid, true));
  }
  return (
    bundleCache.get(bundleKeyFor(kind, uuid, false)) ??
    bundleCache.get(bundleKeyFor(kind, uuid, true))
  );
}

function normalizeFilesFromPayload(
  payload: QuickPeekBundlePayload | undefined,
  recap: Pick<QuickPeekRecapInput, "kind" | "heroImage" | "name">,
): QuickPeekPhoto[] {
  if (recap.kind === "custom") {
    const files = payload?.customRecap?.customRecapFiles ?? [];
    return normalizeQuickPeekPhotos(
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
  }
  const files = payload?.recap?.recapFiles ?? [];
  return normalizeQuickPeekPhotos(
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
}

async function fetchAndCacheQuickPeekBundle(
  recap: QuickPeekRecapInput,
  options?: QuickPeekBundleOptions,
): Promise<QuickPeekBundleData> {
  const wantOps = Boolean(options?.includeOps && recap.id);
  const key = bundleKeyFor(recap.kind, recap.uuid, wantOps);
  const existing = readCachedBundle(recap.kind, recap.uuid, wantOps);
  if (existing) return existing;

  const pending =
    bundleInFlight.get(key) ??
    (!wantOps ? bundleInFlight.get(bundleKeyFor(recap.kind, recap.uuid, true)) : undefined);
  if (pending) return pending;

  const isCustom = recap.kind === "custom";
  const isLegacy = !isCustom;
  const knownEventId = recap.eventId ? String(recap.eventId) : null;
  const includeAttendance = Boolean(wantOps && knownEventId);
  const includeReceiptAudit = Boolean(wantOps && isCustom && recap.id);

  const task = (async (): Promise<QuickPeekBundleData> => {
    try {
      const res = await executeAuthenticatedGraphQL<QuickPeekBundlePayload>(
        QUICK_PEEK_BUNDLE_QUERY,
        {
          uuid: recap.uuid,
          recapId: recap.id || recap.uuid,
          eventId: includeAttendance ? knownEventId : null,
          isCustom,
          isLegacy,
          includeAttendance,
          includeOps: wantOps,
          includeReceiptAudit,
        },
        { operationKind: "query" },
      );
      const data = res.data;
      const photos = normalizeFilesFromPayload(data ?? undefined, recap);
      rememberCachedPhotos(`${recap.kind}:${recap.uuid}`, photos);

      const resolvedEventId =
        knownEventId ??
        (isCustom ? data?.customRecap?.eventId : data?.recap?.eventId) ??
        null;

      let geofenceMismatchMiles: number | null = null;
      let geofenceResolved = false;
      if (includeAttendance) {
        const milesList = (data?.attendances?.edges ?? []).map(
          (e) => e?.node?.geofenceMismatchMiles ?? null,
        );
        geofenceMismatchMiles = maxGeofenceMismatch(milesList);
        geofenceResolved = true;
        seedRecapGeofenceCache(recap.uuid, geofenceMismatchMiles, recap.kind);
      } else if (wantOps && !resolvedEventId) {
        geofenceResolved = true;
        seedRecapGeofenceCache(recap.uuid, null, recap.kind);
      }

      const bundle: QuickPeekBundleData = {
        photos,
        eventId: resolvedEventId ? String(resolvedEventId) : null,
        geofenceMismatchMiles,
        geofenceResolved,
        reviewerSummary: wantOps ? (data?.recapReviewerSummary ?? null) : null,
        receiptAudit: includeReceiptAudit ? (data?.recapReceiptAudit ?? null) : null,
        includesOps: wantOps,
      };
      rememberCachedBundle(key, bundle);
      return bundle;
    } finally {
      bundleInFlight.delete(key);
    }
  })();

  bundleInFlight.set(key, task);
  return task;
}

export async function fetchQuickPeekBundle(
  recap: QuickPeekRecapInput,
  options?: QuickPeekBundleOptions,
): Promise<QuickPeekBundleData> {
  return fetchAndCacheQuickPeekBundle(recap, options);
}

export async function fetchQuickPeekPhotos(recap: {
  uuid: string;
  kind: "legacy" | "custom";
  name: string;
  heroImage: string | null;
  fileCount: number;
}): Promise<QuickPeekPhoto[]> {
  const photoKey = `${recap.kind}:${recap.uuid}`;
  const cached = photoCache.get(photoKey);
  if (cached) return cached;
  const bundle = await fetchAndCacheQuickPeekBundle(recap, { includeOps: false });
  return bundle.photos;
}

/**
 * Hover-intent (`120ms`) and queue `i + 1` preloader so opening or stepping
 * Recap Quick-Peek renders the filmstrip (and ops QA/geofence/receipts when
 * `includeOps` is enabled) immediately with a single GraphQL POST.
 */
export function prefetchQuickPeekPhotos(
  recap: QuickPeekRecapInput | null | undefined,
  options?: QuickPeekBundleOptions,
): void {
  if (!recap?.uuid) return;
  const wantOps = Boolean(options?.includeOps && recap.id);
  if (!wantOps && recap.fileCount <= 0) return;
  const key = bundleKeyFor(recap.kind, recap.uuid, wantOps);
  if (
    readCachedBundle(recap.kind, recap.uuid, wantOps) ||
    bundleInFlight.has(key) ||
    (!wantOps && bundleInFlight.has(bundleKeyFor(recap.kind, recap.uuid, true)))
  ) {
    return;
  }
  void fetchAndCacheQuickPeekBundle(recap, { includeOps: wantOps }).catch(() => {});
}

export function prefetchQuickPeekBundle(
  recap: QuickPeekRecapInput | null | undefined,
  options?: QuickPeekBundleOptions,
): void {
  prefetchQuickPeekPhotos(recap, options);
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
  const resolvedHero = recapDisplayUrl(heroUrl);
  if (
    out.length === 0 &&
    resolvedHero &&
    recapFileKind(resolvedHero) !== "video" &&
    recapFileKind(resolvedHero) !== "pdf"
  ) {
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
  recap: QuickPeekRecapInput | null,
  open: boolean,
  options?: QuickPeekBundleOptions,
): QuickPeekBundleResult {
  const recapUuid = recap?.uuid ?? "";
  const recapId = recap?.id ?? "";
  const recapEventId = recap?.eventId ?? null;
  const recapKind = recap?.kind ?? "custom";
  const recapFileCount = recap?.fileCount ?? 0;
  const recapHeroImage = recap?.heroImage ?? null;
  const recapName = recap?.name ?? "";
  const wantOps = Boolean(options?.includeOps && recapId);
  const photoCacheKey = recap ? `${recapKind}:${recapUuid}` : "";
  const bundleKey = recap ? bundleKeyFor(recapKind, recapUuid, wantOps) : "";

  const [fetched, setFetched] = useState<{
    key: string;
    bundle: QuickPeekBundleData;
  } | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !recapUuid) return;
    if (!wantOps && recapFileCount <= 0) return;

    const cached = readCachedBundle(recapKind, recapUuid, wantOps);
    if (cached) {
      setFetched({ key: bundleKey, bundle: cached });
      setFailedKey((cur) => (cur === bundleKey ? null : cur));
      return;
    }

    let cancelled = false;
    setLoadingKey(bundleKey);
    setFailedKey((cur) => (cur === bundleKey ? null : cur));

    void fetchAndCacheQuickPeekBundle(
      {
        uuid: recapUuid,
        id: recapId || undefined,
        eventId: recapEventId,
        kind: recapKind,
        name: recapName,
        heroImage: recapHeroImage,
        fileCount: recapFileCount,
      },
      { includeOps: wantOps },
    )
      .then((bundle) => {
        if (!cancelled) {
          setFetched({ key: bundleKey, bundle });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailedKey(bundleKey);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingKey((cur) => (cur === bundleKey ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    recapUuid,
    recapId,
    recapEventId,
    recapKind,
    recapFileCount,
    recapHeroImage,
    recapName,
    wantOps,
    bundleKey,
  ]);

  if (!recap) {
    return { photos: [], loadingPhotos: false, opsReady: false, opsPending: false };
  }

  const cachedBundle = readCachedBundle(recapKind, recapUuid, wantOps);
  const activeBundle =
    cachedBundle ?? (fetched && fetched.key === bundleKey ? fetched.bundle : null);
  const opsReady = Boolean(wantOps && activeBundle?.includesOps);
  const opsPending = Boolean(
    open && wantOps && !opsReady && failedKey !== bundleKey,
  );

  const cachedPhotos = photoCache.get(photoCacheKey);
  const resolvedPhotos =
    activeBundle && activeBundle.photos.length > 0
      ? activeBundle.photos
      : cachedPhotos && cachedPhotos.length > 0
        ? cachedPhotos
        : null;

  if (resolvedPhotos) {
    return {
      photos: resolvedPhotos,
      loadingPhotos: false,
      eventId: activeBundle?.eventId ?? recap.eventId ?? null,
      geofenceMismatchMiles: activeBundle?.geofenceMismatchMiles ?? null,
      geofenceResolved: activeBundle?.geofenceResolved ?? false,
      reviewerSummary: activeBundle?.reviewerSummary ?? null,
      receiptAudit: activeBundle?.receiptAudit ?? null,
      opsReady,
      opsPending,
    };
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
    loadingPhotos: loadingKey === bundleKey && recap.fileCount > 0,
    eventId: activeBundle?.eventId ?? recap.eventId ?? null,
    geofenceMismatchMiles: activeBundle?.geofenceMismatchMiles ?? null,
    geofenceResolved: activeBundle?.geofenceResolved ?? false,
    reviewerSummary: activeBundle?.reviewerSummary ?? null,
    receiptAudit: activeBundle?.receiptAudit ?? null,
    opsReady,
    opsPending,
  };
}

export const useQuickPeekBundle = useQuickPeekPhotos;
