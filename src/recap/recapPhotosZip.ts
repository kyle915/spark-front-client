import { fetchRecapPhotoBytesWithFallback } from "./recapPhotoLoader";

export interface RecapPhotoZipEntry {
  url: string;
  fallbackUrl?: string | null;
  name?: string | null;
  prefix?: string | null;
}

export interface DownloadPhotosZipOptions {
  concurrency?: number;
  maxItems?: number;
  onProgress?: (completed: number, total: number) => void;
}

const ALREADY_COMPRESSED_EXT_RE = /\.(?:jpe?g|png|webp|hei[cf]|gif|avif)$/i;

function slugPart(raw: string | null | undefined, maxLen = 32): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen)
    .replace(/_+$/g, "");
}

export function buildRecapPhotosZipFilename(opts: {
  brand?: string | null;
  store?: string | null;
  date?: string | null;
  fallback?: string | null;
}): string {
  const parts = [
    slugPart(opts.brand, 28),
    slugPart(opts.store, 32),
    slugPart(opts.date?.slice(0, 10), 16),
  ].filter(Boolean);
  if (parts.length > 0) {
    return `${parts.join("_")}_photos.zip`;
  }
  const fb = slugPart(opts.fallback, 24) || "recap";
  return `${fb}_photos.zip`;
}

export function buildBulkRecapPhotosZipFilename(opts: {
  brand?: string | null;
  count: number;
  date?: string | null;
}): string {
  const today = (opts.date ?? new Date().toISOString()).slice(0, 10);
  const countPart = `${Math.max(1, opts.count)}_${opts.count === 1 ? "recap" : "recaps"}`;
  const parts = [
    slugPart(opts.brand, 28),
    countPart,
    slugPart(today, 16),
  ].filter(Boolean);
  return `${parts.join("_")}_photos.zip`;
}

function normalizePhotoDedupeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed, "https://spark.local");
    const pathParam = parsed.searchParams.get("path");
    if (pathParam) {
      return decodeURIComponent(pathParam).split("?")[0]!.toLowerCase();
    }
    return `${parsed.origin}${parsed.pathname}`.toLowerCase();
  } catch {
    return trimmed.split("?")[0]!.split("#")[0]!.toLowerCase();
  }
}

function extractExtension(rawUrlOrName: string): string {
  const clean = (rawUrlOrName || "").split("?")[0]?.split("#")[0] ?? "";
  const match = clean.match(/(\.[a-z0-9]{2,5})$/i);
  return match ? match[1]!.toLowerCase() : ".jpg";
}

function quickBytesFingerprint(bytes: Uint8Array): string {
  // Fast deterministic fingerprint across length + head/mid/tail bytes to skip exact duplicates.
  let h1 = 0x811c9dc5;
  const len = bytes.byteLength;
  const step = Math.max(1, Math.floor(len / 256));
  for (let i = 0; i < len; i += step) {
    h1 ^= bytes[i]!;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  return `${len}:${h1.toString(16)}`;
}

export function uniqueZipEntryName(
  rawUrlOrName: string,
  index: number,
  usedNames: Set<string>,
  prefix?: string | null,
): string {
  let withExt: string;
  const cleanPrefix = slugPart(prefix, 54);
  if (cleanPrefix) {
    const ext = extractExtension(rawUrlOrName);
    const seq = String(index + 1).padStart(2, "0");
    withExt = `${cleanPrefix}_${seq}${ext}`;
  } else {
    const clean = (rawUrlOrName || "").split("?")[0]?.split("#")[0] ?? "";
    const lastSeg = clean.split("/").pop()?.trim() || `photo_${index + 1}`;
    const safeBase =
      lastSeg.replace(/[^a-zA-Z0-9._-]+/g, "_") || `photo_${index + 1}`;
    withExt = /\.[a-z0-9]{2,5}$/i.test(safeBase)
      ? safeBase
      : `${safeBase}.jpg`;
  }

  let candidate = withExt;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const dot = withExt.lastIndexOf(".");
    const stem = dot > 0 ? withExt.slice(0, dot) : withExt;
    const ext = dot > 0 ? withExt.slice(dot) : ".jpg";
    candidate = `${stem}_${suffix}${ext}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export async function downloadRecapPhotosZip(
  items: ReadonlyArray<RecapPhotoZipEntry>,
  zipFilename: string,
  options: DownloadPhotosZipOptions = {},
): Promise<number> {
  const maxItems = Math.max(1, options.maxItems ?? 300);
  const concurrency = Math.max(1, Math.min(12, options.concurrency ?? 8));

  const seenUrls = new Set<string>();
  const subset: RecapPhotoZipEntry[] = [];
  for (const item of items) {
    if (!item?.url) continue;
    const urlKey = normalizePhotoDedupeUrl(item.url);
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (urlKey) seenUrls.add(urlKey);
    subset.push(item);
    if (subset.length >= maxItems) break;
  }
  if (subset.length === 0) return 0;

  const total = subset.length;
  options.onProgress?.(0, total);

  const fetchedBuffers: Array<Uint8Array | null> = new Array(total).fill(null);
  let cursor = 0;
  let completed = 0;

  const worker = async () => {
    while (cursor < total) {
      const idx = cursor;
      cursor += 1;
      const entry = subset[idx]!;
      try {
        const fetched = await fetchRecapPhotoBytesWithFallback(
          entry.url,
          entry.fallbackUrl,
          { retryDelayMs: 0, retryOnFailure: false },
        );
        if (fetched && fetched.bytes.byteLength > 0) {
          fetchedBuffers[idx] = fetched.bytes;
        }
      } catch {
        /* skip unreachable individual photo so the remaining photos still zip */
      } finally {
        completed += 1;
        options.onProgress?.(completed, total);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, total) }, () => worker()),
  );

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const seenByteFingerprints = new Set<string>();
  let added = 0;

  for (let i = 0; i < total; i += 1) {
    const bytes = fetchedBuffers[i];
    if (!bytes) continue;
    const fp = quickBytesFingerprint(bytes);
    if (seenByteFingerprints.has(fp)) continue;
    seenByteFingerprints.add(fp);

    const entry = subset[i]!;
    const filename = uniqueZipEntryName(
      entry.name || entry.url,
      i,
      usedNames,
      entry.prefix,
    );
    const isCompressedImg = ALREADY_COMPRESSED_EXT_RE.test(filename);
    zip.file(filename, bytes, {
      compression: isCompressedImg ? "STORE" : "DEFLATE",
    });
    added += 1;
  }

  if (added === 0) return 0;

  const out = await zip.generateAsync({
    type: "blob",
    compression: "STORE",
  });
  const a = document.createElement("a");
  const downloadUrl = URL.createObjectURL(out);
  a.href = downloadUrl;
  a.download = zipFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof window !== "undefined") {
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  } else {
    URL.revokeObjectURL(downloadUrl);
  }
  return added;
}
