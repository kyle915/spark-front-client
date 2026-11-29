/**
 * Recap photo thumbnails — direct GCS WebP thumbnail URLs (`thumbs/w{w}/{blob}.webp`)
 * with progressive fallback to legacy JPEG thumbs (`thumbs/w{w}/{blob}.jpg`),
 * the on-demand resize endpoint (spark-api `/api/public/img/thumb`), and then
 * the full-res original.
 *
 * Pre-generated WebP thumbs on GCS load in 1 HTTP hop from Google CDN/GCS with
 * zero Cloud Run round-trip; if an older historic photo only has a `.jpg` thumb
 * or has not been materialized yet, `thumbSources` / `handleThumbError` steps
 * cleanly through `.jpg` -> `/api/public/img/thumb` -> original URL.
 */

const API_ORIGIN = (() => {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
})();

export type ThumbWidth = 400 | 800;

const GCS_PUBLIC_URL_RE =
  /^https:\/\/storage\.googleapis\.com\/([^/?#]+)\/([^?#]+)(?:[?#].*)?$/;

/**
 * Private-media URL from the API (`/api/public/media/o/<token>/<name>`).
 * The API serves these for recap photos, receipts, documents etc. once the
 * bucket is private; the same endpoint takes `?w=` and serves a thumbnail.
 */
export const isPrivateMediaUrl = (url: string | null | undefined): boolean =>
  !!url && url.includes("/api/public/media/o/");

const FIREBASE_HOSTING_HOSTS = new Set([
  "admin.igniteproductions.co",
  "client.igniteproductions.co",
]);

function isFirebaseHostingOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location?.hostname?.toLowerCase() ?? "";
  if (!host) return false;
  return (
    FIREBASE_HOSTING_HOSTS.has(host) ||
    host.endsWith(".web.app") ||
    host.endsWith(".firebaseapp.com")
  );
}

export function thumbUrl(
  url: string | null | undefined,
  w: ThumbWidth = 400,
): string {
  if (!url) return "";
  if (isPrivateMediaUrl(url)) {
    // Token URLs thumb themselves. Drop any client cache-buster first.
    const base = url.split("?")[0];
    return `${base}?w=${w}`;
  }
  // Only our own GCS objects can be thumbed; anything else (data URIs,
  // already-thumbed URLs, foreign hosts) passes through untouched.
  if (!url.includes("storage.googleapis.com/")) return url;
  const pathAndQuery = `/api/public/img/thumb?path=${encodeURIComponent(url)}&w=${w}`;
  if (isFirebaseHostingOrigin()) {
    return pathAndQuery;
  }
  if (!API_ORIGIN) return url;
  return `${API_ORIGIN}${pathAndQuery}`;
}

function directThumbUrlWithExt(
  url: string | null | undefined,
  w: ThumbWidth,
  ext: "webp" | "jpg",
): string {
  if (!url) return "";
  if (isPrivateMediaUrl(url)) {
    return thumbUrl(url, w);
  }
  const match = GCS_PUBLIC_URL_RE.exec(url);
  if (!match) {
    return thumbUrl(url, w);
  }
  const [, bucket, blob] = match;
  if (!bucket || !blob) {
    return thumbUrl(url, w);
  }
  if (blob.startsWith("thumbs/")) {
    return url;
  }
  const lower = blob.toLowerCase();
  if (
    lower.endsWith(".heic") ||
    lower.endsWith(".heif") ||
    lower.endsWith(".pdf") ||
    lower.startsWith("recaps/pdfs/")
  ) {
    return thumbUrl(url, w);
  }
  return `https://storage.googleapis.com/${bucket}/thumbs/w${w}/${blob}.${ext}`;
}

/**
 * Direct GCS WebP URL (`https://storage.googleapis.com/<bucket>/thumbs/w<w>/<blob>.webp`)
 * matching `utils/thumb_views.py:_thumb_blob_name`, skipping the Cloud Run 302
 * redirect hop. Falls back to `thumbUrl(url, w)` for private-media tokens,
 * raw `.heic`/`.heif` paths, PDFs, or non-GCS URLs.
 */
export function directThumbUrl(
  url: string | null | undefined,
  w: ThumbWidth = 400,
): string {
  return directThumbUrlWithExt(url, w, "webp");
}

/**
 * Legacy direct GCS JPEG URL (`https://storage.googleapis.com/<bucket>/thumbs/w<w>/<blob>.jpg`)
 * used as fallback for historic photos materialized prior to WebP thumbnails.
 */
export function directJpgThumbUrl(
  url: string | null | undefined,
  w: ThumbWidth = 400,
): string {
  return directThumbUrlWithExt(url, w, "jpg");
}

/**
 * Ordered candidate URLs for `<SparkThumb sources={thumbSources(url, 400)} />`:
 *   1. Direct GCS WebP thumb (`thumbs/w{w}/{blob}.webp`)
 *   2. Direct GCS JPEG thumb (`thumbs/w{w}/{blob}.jpg`)
 *   3. On-demand API thumb (`/api/public/img/thumb?...`, materializes on miss)
 *   4. Full-resolution original URL
 */
export function thumbSources(
  url: string | null | undefined,
  w: ThumbWidth = 400,
): string[] {
  if (!url) return [];
  const candidates = [
    directThumbUrl(url, w),
    directJpgThumbUrl(url, w),
    thumbUrl(url, w),
    url,
  ];
  const out: string[] = [];
  for (const candidate of candidates) {
    if (candidate && !out.includes(candidate)) {
      out.push(candidate);
    }
  }
  return out;
}

/**
 * Progressive `onError` handler for plain `<img>` elements using `directThumbUrl`:
 *   miss #1 -> retry `directJpgThumbUrl(rawUrl, w)` (legacy .jpg thumb)
 *   miss #2 -> retry `thumbUrl(rawUrl, w)` (on-demand API resize)
 *   miss #3 -> retry `rawUrl` (full-res original)
 *   terminal -> sets `dataset.sparkThumbStep = "done"` to prevent infinite loops
 */
export function handleThumbError(
  img: HTMLImageElement | null,
  rawUrl: string | null | undefined,
  w: ThumbWidth = 400,
): void {
  if (!img || !rawUrl) return;
  const step = img.dataset.sparkThumbStep;
  if (step === "done") return;

  const candidates = thumbSources(rawUrl, w);
  const parsed = step ? Number(step) : 0;
  const startIdx = Number.isFinite(parsed) && parsed >= 0 ? parsed + 1 : 1;

  for (let i = startIdx; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (candidate && candidate !== img.src) {
      img.dataset.sparkThumbStep = String(i);
      img.src = candidate;
      return;
    }
  }

  img.dataset.sparkThumbStep = "done";
}
