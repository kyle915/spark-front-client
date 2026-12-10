import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeHeicToJpegBlob } from "@/utils/heicDecode";
import {
  normalizeRecapMediaUrl,
  recapDisplayUrl,
  recapFileKind,
  recapFileUrl,
} from "@/utils/recapFileUrl";
import {
  directJpgThumbUrl,
  directThumbUrl,
  thumbUrl,
  type ThumbWidth,
} from "@/utils/thumb";

const MAX_DECODED_CACHE_ENTRIES = 120;
const decodedBlobUrlCache = new Map<string, string>();
const inFlightFallbackResolvers = new Map<string, Promise<string | null>>();

const HEIC_FTYP_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

function rememberDecodedBlobUrl(key: string, objectUrl: string): void {
  if (decodedBlobUrlCache.has(key)) {
    decodedBlobUrlCache.delete(key);
  } else if (decodedBlobUrlCache.size >= MAX_DECODED_CACHE_ENTRIES) {
    const oldestKey = decodedBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = decodedBlobUrlCache.get(oldestKey);
      decodedBlobUrlCache.delete(oldestKey);
      if (oldestUrl && typeof URL !== "undefined" && URL.revokeObjectURL) {
        try {
          URL.revokeObjectURL(oldestUrl);
        } catch {
          /* ignore revoke errors */
        }
      }
    }
  }
  decodedBlobUrlCache.set(key, objectUrl);
}

/** Exposed for unit tests to isolate cache state between cases. */
export function clearRecapPhotoFallbackCache(): void {
  for (const objectUrl of decodedBlobUrlCache.values()) {
    if (typeof URL !== "undefined" && URL.revokeObjectURL) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        /* ignore */
      }
    }
  }
  decodedBlobUrlCache.clear();
  inFlightFallbackResolvers.clear();
}

export function getCachedRecapPhotoBlobUrl(
  canonicalKey: string,
): string | null {
  return decodedBlobUrlCache.get(canonicalKey) ?? null;
}

/**
 * Inspect ISO-BMFF `ftyp` header bytes (offset 4..12) to recognize HEIC/HEIF
 * payloads even when stored with a misleading extension or MIME type.
 */
export function isHeicMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  if (
    bytes[4] !== 0x66 || // 'f'
    bytes[5] !== 0x74 || // 't'
    bytes[6] !== 0x79 || // 'y'
    bytes[7] !== 0x70 // 'p'
  ) {
    return false;
  }
  const major = String.fromCharCode(
    bytes[8]!,
    bytes[9]!,
    bytes[10]!,
    bytes[11]!,
  ).toLowerCase();
  if (HEIC_FTYP_BRANDS.has(major)) return true;
  const boxLen = Math.min(
    bytes.byteLength,
    64,
    ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0 ||
      64,
  );
  for (let offset = 16; offset + 4 <= boxLen; offset += 4) {
    const brand = String.fromCharCode(
      bytes[offset]!,
      bytes[offset + 1]!,
      bytes[offset + 2]!,
      bytes[offset + 3]!,
    ).toLowerCase();
    if (HEIC_FTYP_BRANDS.has(brand)) return true;
  }
  return false;
}

/** Sniff standard browser-renderable image MIME types from magic bytes. */
export function sniffRenderableImageMime(bytes: Uint8Array): string | null {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "image/gif";
  }
  return null;
}

function appendRetryParam(url: string, attempt: number): string {
  if (url.startsWith("blob:") || url.startsWith("data:")) return url;
  if (/X-Goog-Signature=/i.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_r=${attempt}`;
}

export interface RecapPhotoCandidatesInput {
  displayUrl?: string | null;
  rawUrl?: string | null;
  width?: ThumbWidth | "full";
  preferDirectThumb?: boolean;
  retryEpoch?: number;
}

export function canonicalRecapPhotoCacheKey(
  displayUrl?: string | null,
  rawUrl?: string | null,
): string {
  const raw = normalizeRecapMediaUrl(rawUrl ? recapFileUrl(rawUrl) : "");
  const display = normalizeRecapMediaUrl(
    displayUrl ? recapDisplayUrl(displayUrl) : "",
  );
  return raw || display;
}

/**
 * Build the ordered list of `<img src>` candidates for a recap photo.
 * Raw `.heic`/`.heif` URLs are excluded from direct `<img>` tags so
 * Chrome/Firefox/Edge advance straight into the pure-WASM `decodeHeicToJpegBlob`
 * resolver rather than stalling on an unsupported MIME type.
 */
export function buildRecapPhotoCandidates({
  displayUrl,
  rawUrl,
  width = 400,
  preferDirectThumb = false,
  retryEpoch = 0,
}: RecapPhotoCandidatesInput): string[] {
  const normalizedDisplay = normalizeRecapMediaUrl(
    displayUrl ? recapFileUrl(displayUrl) : "",
  );
  const normalizedRaw = normalizeRecapMediaUrl(
    rawUrl ? recapFileUrl(rawUrl) : "",
  );
  const primary = normalizedDisplay || (normalizedRaw ? recapDisplayUrl(normalizedRaw) : "");
  const out: string[] = [];

  const pushUnique = (candidate: string | null | undefined) => {
    if (!candidate) return;
    const finalUrl =
      retryEpoch > 0 ? appendRetryParam(candidate, retryEpoch) : candidate;
    if (!out.includes(finalUrl)) out.push(finalUrl);
  };

  const cacheKey = canonicalRecapPhotoCacheKey(displayUrl, rawUrl);
  if (cacheKey) {
    const cachedBlob = decodedBlobUrlCache.get(cacheKey);
    if (cachedBlob) {
      out.push(cachedBlob);
    }
  }

  if (primary) {
    if (width === "full") {
      if (recapFileKind(primary) !== "heic") {
        pushUnique(primary);
      }
      pushUnique(thumbUrl(primary, 800));
      pushUnique(directThumbUrl(primary, 800));
    } else if (preferDirectThumb) {
      pushUnique(directThumbUrl(primary, width));
      pushUnique(directJpgThumbUrl(primary, width));
      pushUnique(thumbUrl(primary, width));
      if (recapFileKind(primary) !== "heic") {
        pushUnique(primary);
      }
    } else {
      pushUnique(thumbUrl(primary, width));
      pushUnique(directThumbUrl(primary, width));
      pushUnique(directJpgThumbUrl(primary, width));
      if (recapFileKind(primary) !== "heic") {
        pushUnique(primary);
      }
    }
  }

  if (normalizedRaw && normalizedRaw !== primary) {
    if (recapFileKind(normalizedRaw) !== "heic") {
      if (width !== "full") {
        pushUnique(thumbUrl(normalizedRaw, width));
      }
      pushUnique(normalizedRaw);
    }
  }

  return out;
}

async function fetchUrlAsBytes(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const ab = await resp.arrayBuffer();
    if (!ab || ab.byteLength === 0) return null;
    return {
      bytes: new Uint8Array(ab),
      contentType: (resp.headers?.get("content-type") ?? "").toLowerCase(),
    };
  } catch {
    return null;
  }
}

/**
 * Fetch photo bytes with automatic raw-URL fallback and pure-WASM HEIC → JPEG
 * transcoding. Shared by `downloadRecapPhotosZip` and the browser gallery
 * fallback resolver.
 */
export async function fetchRecapPhotoBytesWithFallback(
  primaryUrl: string,
  fallbackUrl?: string | null,
  options?: {
    maxEdge?: number;
    quality?: number;
    retryDelayMs?: number;
    retryOnFailure?: boolean;
  },
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const candidates = Array.from(
    new Set(
      [
        normalizeRecapMediaUrl(primaryUrl ? recapFileUrl(primaryUrl) : ""),
        normalizeRecapMediaUrl(fallbackUrl ? recapFileUrl(fallbackUrl) : ""),
      ].filter(Boolean),
    ),
  );
  if (candidates.length === 0) return null;

  const tryPass = async (bustAttempt: number) => {
    for (const candidate of candidates) {
      const targetUrl =
        bustAttempt > 0 ? appendRetryParam(candidate, bustAttempt) : candidate;
      const fetched = await fetchUrlAsBytes(targetUrl);
      if (!fetched) continue;
      const { bytes, contentType } = fetched;

      if (
        contentType.includes("text/html") ||
        contentType.includes("application/json") ||
        contentType.includes("application/pdf")
      ) {
        continue;
      }

      const looksHeic =
        isHeicMagicBytes(bytes) ||
        contentType.includes("image/hei") ||
        recapFileKind(candidate) === "heic";
      if (looksHeic) {
        try {
          const jpegBlob = await decodeHeicToJpegBlob(
            new Blob([bytes.buffer as ArrayBuffer], { type: "image/heic" }),
            {
              maxEdge: options?.maxEdge ?? 2048,
              quality: options?.quality ?? 0.88,
            },
          );
          const outAb = await jpegBlob.arrayBuffer();
          if (outAb.byteLength > 0) {
            return { bytes: new Uint8Array(outAb), mime: "image/jpeg" };
          }
        } catch {
          /* continue to next candidate */
        }
        continue;
      }

      const sniffed = sniffRenderableImageMime(bytes);
      if (sniffed) {
        return { bytes, mime: sniffed };
      }
      if (contentType.startsWith("image/")) {
        return { bytes, mime: contentType.split(";")[0]!.trim() };
      }
    }
    return null;
  };

  const first = await tryPass(0);
  if (first) return first;
  if (options?.retryOnFailure === false) return null;

  const delayMs = options?.retryDelayMs ?? 800;
  if (delayMs > 0) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, delayMs);
    });
  }
  return tryPass(1);
}

/**
 * Deduplicated, cached async fallback when standard `<img>` candidates fail:
 * fetches `rawUrl` / `displayUrl`, converts unconverted HEIC via pure-WASM
 * `libheif-js`, or wraps mislabeled image bytes into a `blob:` URL.
 */
export async function resolveRecapPhotoFallbackBlobUrl(opts: {
  displayUrl?: string | null;
  rawUrl?: string | null;
  maxEdge?: number;
  retryDelayMs?: number;
}): Promise<string | null> {
  const cacheKey = canonicalRecapPhotoCacheKey(opts.displayUrl, opts.rawUrl);
  if (!cacheKey) return null;

  const cached = decodedBlobUrlCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightFallbackResolvers.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const primary =
        normalizeRecapMediaUrl(opts.rawUrl ? recapFileUrl(opts.rawUrl) : "") ||
        normalizeRecapMediaUrl(
          opts.displayUrl ? recapFileUrl(opts.displayUrl) : "",
        );
      const secondary =
        normalizeRecapMediaUrl(
          opts.displayUrl ? recapFileUrl(opts.displayUrl) : "",
        ) || null;
      const result = await fetchRecapPhotoBytesWithFallback(primary, secondary, {
        maxEdge: opts.maxEdge ?? 1600,
        quality: 0.88,
        retryDelayMs: opts.retryDelayMs ?? 800,
      });
      if (!result) return null;
      const blob = new Blob([result.bytes.buffer as ArrayBuffer], {
        type: result.mime,
      });
      const objectUrl = URL.createObjectURL(blob);
      rememberDecodedBlobUrl(cacheKey, objectUrl);
      return objectUrl;
    } catch {
      return null;
    } finally {
      inFlightFallbackResolvers.delete(cacheKey);
    }
  })();

  inFlightFallbackResolvers.set(cacheKey, task);
  return task;
}

export interface UseRecapPhotoSrcResult {
  src: string | null;
  loaded: boolean;
  instant: boolean;
  resolving: boolean;
  failed: boolean;
  handleLoad: () => void;
  handleError: () => void;
  retry: () => void;
  attachRef: (el: HTMLImageElement | null) => void;
}

export function useRecapPhotoSrc({
  displayUrl,
  rawUrl,
  width = 400,
  preferDirectThumb = false,
  retryDelayMs = 800,
}: {
  displayUrl?: string | null;
  rawUrl?: string | null;
  width?: ThumbWidth | "full";
  preferDirectThumb?: boolean;
  retryDelayMs?: number;
}): UseRecapPhotoSrcResult {
  const [retryEpoch, setRetryEpoch] = useState(0);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [resolvedBlobUrl, setResolvedBlobUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [fallbackExhausted, setFallbackExhausted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [instant, setInstant] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const identityKey = `${displayUrl ?? ""}|${rawUrl ?? ""}|${width}|${preferDirectThumb ? "1" : "0"}|${retryEpoch}`;

  const candidates = useMemo(
    () =>
      buildRecapPhotoCandidates({
        displayUrl,
        rawUrl,
        width,
        preferDirectThumb,
        retryEpoch,
      }),
    [displayUrl, rawUrl, width, preferDirectThumb, retryEpoch],
  );

  useEffect(() => {
    setCandidateIdx(0);
    setResolvedBlobUrl(null);
    setResolving(false);
    setFallbackExhausted(false);
    setLoaded(false);
    setInstant(false);
  }, [identityKey]);

  const activeCandidate =
    resolvedBlobUrl ?? candidates[candidateIdx] ?? null;

  const needsAsyncFallback =
    !resolvedBlobUrl &&
    candidateIdx >= candidates.length &&
    !fallbackExhausted &&
    Boolean(displayUrl || rawUrl);

  useEffect(() => {
    if (!needsAsyncFallback) return;
    let cancelled = false;
    setResolving(true);
    void resolveRecapPhotoFallbackBlobUrl({
      displayUrl,
      rawUrl,
      maxEdge: width === 400 ? 1200 : 2048,
      retryDelayMs,
    }).then((objectUrl) => {
      if (cancelled) return;
      setResolving(false);
      if (objectUrl) {
        setResolvedBlobUrl(objectUrl);
      } else {
        setFallbackExhausted(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [needsAsyncFallback, displayUrl, rawUrl, width, retryDelayMs]);

  useEffect(() => {
    const el = imgRef.current;
    if (activeCandidate && el && el.complete && el.naturalWidth > 0) {
      setInstant(true);
      setLoaded(true);
    }
  }, [activeCandidate]);

  const attachRef = useCallback((el: HTMLImageElement | null) => {
    imgRef.current = el;
    if (el && el.complete && el.naturalWidth > 0) {
      setInstant(true);
      setLoaded(true);
    }
  }, []);

  const handleLoad = useCallback(() => {
    setLoaded(true);
  }, []);

  const handleError = useCallback(() => {
    setInstant(false);
    setLoaded(false);
    if (resolvedBlobUrl) {
      setResolvedBlobUrl(null);
      setFallbackExhausted(true);
      return;
    }
    setCandidateIdx((idx) => idx + 1);
  }, [resolvedBlobUrl]);

  const retry = useCallback(() => {
    const cacheKey = canonicalRecapPhotoCacheKey(displayUrl, rawUrl);
    if (cacheKey) {
      decodedBlobUrlCache.delete(cacheKey);
    }
    setRetryEpoch((n) => n + 1);
  }, [displayUrl, rawUrl]);

  const failed =
    !activeCandidate && !resolving && (fallbackExhausted || (!displayUrl && !rawUrl));

  return {
    src: activeCandidate,
    loaded,
    instant,
    resolving,
    failed,
    handleLoad,
    handleError,
    retry,
    attachRef,
  };
}
