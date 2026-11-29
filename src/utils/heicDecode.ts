import type {
  HeifDecodedImage,
  HeifDecoder,
  LibHeifModule,
} from "libheif-js/wasm-bundle";

export const DEFAULT_HEIC_DECODE_TIMEOUT_MS = 15_000;

export type HeicDecodeOptions = {
  quality?: number;
  maxEdge?: number;
  timeoutMs?: number;
};

/**
 * Pure-WASM HEIC/HEIF -> JPEG decoder using `libheif-js/wasm-bundle`.
 *
 * Unlike `heic2any`, `libheif-js/wasm-bundle` embeds its WASM directly and
 * never creates `blob:` workers or calls `new Function(...)`, so it runs under
 * strict `'wasm-unsafe-eval'` CSPs without `'unsafe-eval'`.
 */
export async function decodeHeicToJpegBlob(
  blob: Blob,
  options: HeicDecodeOptions = {},
): Promise<Blob> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_HEIC_DECODE_TIMEOUT_MS;
  const quality = options.quality ?? 0.92;

  let settled = false;
  let libheif: LibHeifModule | null = null;
  let decoder: HeifDecoder | null = null;
  let images: HeifDecodedImage[] = [];
  let canvas: HTMLCanvasElement | null = null;
  let scaledCanvas: HTMLCanvasElement | null = null;

  const cleanup = () => {
    const imgs = images;
    images = [];
    for (const img of imgs) {
      try {
        img.free?.();
      } catch {
        // Best-effort WASM handle release
      }
    }

    const dec = decoder;
    decoder = null;
    if (dec?.decoder != null) {
      try {
        libheif?.heif_context_free?.(dec.decoder);
      } catch {
        // Best-effort WASM context release
      }
      dec.decoder = null;
    }

    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
      canvas = null;
    }
    if (scaledCanvas) {
      scaledCanvas.width = 0;
      scaledCanvas.height = 0;
      scaledCanvas = null;
    }
  };

  const decodeInner = async (): Promise<Blob> => {
    try {
      const mod = await import("libheif-js/wasm-bundle");
      if (settled) throw new Error("HEIC conversion timed out");

      libheif =
        "default" in mod && mod.default
          ? mod.default
          : (mod as unknown as LibHeifModule);

      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (settled) throw new Error("HEIC conversion timed out");

      decoder = new libheif.HeifDecoder();
      images = decoder.decode(bytes);

      // Note: do NOT call image.is_primary() — libheif-js v1.19.8 has an
      // upstream ReferenceError bug in HeifImage.prototype.is_primary.
      const image = images[0];
      if (!image) {
        throw new Error("HEIC conversion produced no frames");
      }

      const width = image.get_width();
      const height = image.get_height();
      if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        throw new Error("HEIC conversion produced invalid dimensions");
      }

      canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable");
      }

      const imageData = ctx.createImageData(width, height);
      await new Promise<void>((resolve, reject) => {
        image.display(imageData, (displayData) => {
          if (!displayData) {
            reject(new Error("HEIF processing error"));
            return;
          }
          ctx.putImageData(displayData, 0, 0);
          resolve();
        });
      });
      if (settled) throw new Error("HEIC conversion timed out");

      let outputCanvas: HTMLCanvasElement = canvas;
      const maxEdge = options.maxEdge;
      if (maxEdge && maxEdge > 0 && Math.max(width, height) > maxEdge) {
        const scale = maxEdge / Math.max(width, height);
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));
        scaledCanvas = document.createElement("canvas");
        scaledCanvas.width = targetW;
        scaledCanvas.height = targetH;
        const scaledCtx = scaledCanvas.getContext("2d");
        if (!scaledCtx) {
          throw new Error("Canvas 2D context unavailable");
        }
        scaledCtx.drawImage(canvas, 0, 0, targetW, targetH);
        outputCanvas = scaledCanvas;
      }

      const outBlob = await new Promise<Blob>((resolve, reject) => {
        outputCanvas.toBlob(
          (result) => {
            if (!result) {
              reject(new Error("Failed to create JPEG blob"));
              return;
            }
            resolve(result);
          },
          "image/jpeg",
          quality,
        );
      });
      if (settled) throw new Error("HEIC conversion timed out");

      return outBlob;
    } finally {
      cleanup();
    }
  };

  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      settled = true;
      cleanup();
      reject(new Error("HEIC conversion timed out"));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([decodeInner(), timeoutPromise]);
    settled = true;
    return result;
  } finally {
    settled = true;
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}
