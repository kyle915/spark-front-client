import { isHeicUpload } from "@/components/pages/checkin/heicUpload";
import { decodeHeicToJpegBlob } from "@/utils/heicDecode";

/** Admin/recap uploads — keep detail for gallery + PDF. */
const DEFAULT_MAX_EDGE = 2048;
const DEFAULT_JPEG_QUALITY = 0.85;
const DEFAULT_MIN_BYTES = 200 * 1024;
const NATIVE_DECODE_TIMEOUT_MS = 4000;

/**
 * Walk-up / check-in field photos on store LTE. More aggressive than
 * admin recap so ~100 iPhone shots finish before the BA clocks out.
 */
export const FIELD_PHOTO_PREP = {
  maxEdge: 1600,
  quality: 0.82,
  minBytes: 400 * 1024,
} as const;

/**
 * Consumer receipt & rebate uploads on mobile LTE: transcodes iPhone .HEIC/.HEIF
 * to universal JPEG so <img> previews render in every browser and shrinks 8–18 MB
 * 48MP shots to ~220 KB while keeping fine thermal receipt text legible.
 */
export const RECEIPT_UPLOAD_PREP = {
  maxEdge: 1600,
  quality: 0.82,
  minBytes: 250 * 1024,
} as const;

export type PrepareImageOptions = {
  maxEdge?: number;
  quality?: number;
  minBytes?: number;
};

async function convertHeicToJpeg(
  file: File,
  opts: Required<PrepareImageOptions>,
): Promise<File> {
  const blob = await decodeHeicToJpegBlob(file, {
    quality: opts.quality,
    maxEdge: opts.maxEdge,
  });
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}

async function downscaleImage(
  file: File,
  opts: Required<PrepareImageOptions>,
  config: { forceJpeg?: boolean } = {},
): Promise<File> {
  const forceJpeg = Boolean(config.forceJpeg);
  if (!forceJpeg && (!file.type.startsWith("image/") || file.size < opts.minBytes)) {
    return file;
  }
  if (
    typeof document === "undefined" ||
    typeof Image === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return file;
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return file;

  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = globalThis.setTimeout(
        () => reject(new Error("decode timeout")),
        NATIVE_DECODE_TIMEOUT_MS,
      );
      el.onload = () => {
        globalThis.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        globalThis.clearTimeout(timer);
        reject(new Error("decode failed"));
      };
      el.src = url as string;
    });

    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (!longest) return file;
    const scale = Math.min(1, opts.maxEdge / longest);
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);

    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", opts.quality),
    );
    canvas.width = 0;
    canvas.height = 0;
    if (!blob || blob.size <= 0) return file;
    if (!forceJpeg && blob.size >= file.size) return file;
    if (forceJpeg && blob.type && !blob.type.startsWith("image/")) return file;

    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    canvas.width = 0;
    canvas.height = 0;
    return file;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/**
 * Small JPEG for an on-screen tile. A 120px tile showing a 1600px photo still
 * decodes all of it; a few dozen of those is what gets a phone tab discarded
 * when the camera opens. Returns the input when it can't shrink it.
 */
export async function makeThumbnail(file: File, maxEdge = 320): Promise<File> {
  try {
    return await downscaleImage(file, { maxEdge, quality: 0.7, minBytes: 0 });
  } catch {
    return file;
  }
}

export const SNAPSHOT_MAX_BYTES = 12 * 1024 * 1024;

/**
 * Copy a picked File's bytes into an in-memory ArrayBuffer-backed File.
 *
 * On Android Chrome, `<input type="file">` returns a handle backed by a
 * temporary `content://` grant. When compression skips (e.g. photo < 400 KB or
 * decode fallback), passing that raw handle straight to `fetch(PUT)` can fail
 * with `net::ERR_UPLOAD_FILE_CHANGED` (`TypeError: Failed to fetch`) if Android
 * revokes or mutates the grant mid-upload. Materializing into RAM eliminates it.
 */
export async function snapshotFileToMemory(
  file: File,
  maxBytes: number = SNAPSHOT_MAX_BYTES,
): Promise<File> {
  if (!file || file.size <= 0 || file.size > maxBytes) return file;
  try {
    const buf = await file.arrayBuffer();
    if (!buf.byteLength) return file;
    return new File([buf], file.name || "photo.jpg", {
      type: file.type || "application/octet-stream",
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  }
}

/**
 * Prepare a photo for GCS upload: HEIC/HEIF → JPEG, then downscale.
 * Best-effort — returns the original file on any failure so a flaky
 * decoder never blocks the BA from filing the shot.
 */
export async function prepareImageForUpload(
  file: File,
  options: PrepareImageOptions = {},
): Promise<File> {
  if (file.type === "application/pdf") return file;

  const opts: Required<PrepareImageOptions> = {
    maxEdge: options.maxEdge ?? DEFAULT_MAX_EDGE,
    quality: options.quality ?? DEFAULT_JPEG_QUALITY,
    minBytes: options.minBytes ?? DEFAULT_MIN_BYTES,
  };

  if (isHeicUpload(file)) {
    // Attempt native browser HEIC decode first (iOS/macOS Safari decode HEIC
    // hardware-accelerated without downloading the 1.46 MB libheif-js WASM).
    try {
      const nativeJpeg = await downscaleImage(
        file,
        { ...opts, minBytes: 0 },
        { forceJpeg: true },
      );
      if (
        nativeJpeg !== file &&
        nativeJpeg.type === "image/jpeg" &&
        nativeJpeg.size > 0
      ) {
        return nativeJpeg;
      }
    } catch {
      // Fall through to pure-WASM libheif-js decoder
    }
    try {
      return await convertHeicToJpeg(file, opts);
    } catch {
      return file;
    }
  }

  try {
    return await downscaleImage(file, opts);
  } catch {
    return file;
  }
}
