import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RecapPhotoImg } from "./RecapPhotoImg";
import {
  buildRecapPhotoCandidates,
  clearRecapPhotoFallbackCache,
  fetchRecapPhotoBytesWithFallback,
  isHeicMagicBytes,
  resolveRecapPhotoFallbackBlobUrl,
  sniffRenderableImageMime,
} from "./recapPhotoLoader";
import { normalizeRecapMediaUrl, recapFileUrl } from "@/utils/recapFileUrl";

const decodeHeicToJpegBlobMock = vi.fn();

vi.mock("@/utils/heicDecode", () => ({
  decodeHeicToJpegBlob: (...args: unknown[]) =>
    decodeHeicToJpegBlobMock(...args),
}));

afterEach(() => {
  clearRecapPhotoFallbackCache();
  decodeHeicToJpegBlobMock.mockReset();
  vi.restoreAllMocks();
});

function makeHeicBytes(): Uint8Array {
  return new Uint8Array([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x68, 0x65, 0x69, 0x63, // heic
    0x00, 0x00, 0x00, 0x00,
    0x6d, 0x69, 0x66, 0x31, // mif1
    0x68, 0x65, 0x69, 0x63, // heic
  ]);
}

function makeJpegBytes(): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
}

describe("RecapPhotoImg & recapPhotoLoader", () => {
  it("normalizes spaces and # in GCS paths without double-encoding or breaking queries", () => {
    expect(
      normalizeRecapMediaUrl(
        "https://storage.googleapis.com/sparkio-new/recaps/Kroger #342 Table Setup.jpg",
      ),
    ).toBe(
      "https://storage.googleapis.com/sparkio-new/recaps/Kroger%20%23342%20Table%20Setup.jpg",
    );
    expect(
      normalizeRecapMediaUrl(
        "https://storage.googleapis.com/sparkio-new/recaps/already%20encoded.jpg?X-Goog-Signature=abc",
      ),
    ).toBe(
      "https://storage.googleapis.com/sparkio-new/recaps/already%20encoded.jpg?X-Goog-Signature=abc",
    );
    expect(recapFileUrl("recaps/Store #342 photo.jpg")).toBe("");
  });

  it("says the photo is unavailable, with nothing to load, for a bare file key", () => {
    expect(
      buildRecapPhotoCandidates({
        displayUrl: "recaps/photo.jpg",
        rawUrl: "recaps/photo.jpg",
      }),
    ).toEqual([]);
    const html = renderToStaticMarkup(<RecapPhotoImg displayUrl="" rawUrl="" alt="Table" />);
    expect(html).toContain("Photo unavailable");
    expect(html).not.toContain("<img");
  });

  it("shows this browser's copy of a new upload as it is", () => {
    const local = "blob:https://app.test/1234";
    expect(buildRecapPhotoCandidates({ displayUrl: local, rawUrl: local })).toEqual([local]);
  });

  it("identifies HEIC magic bytes and standard renderable image headers", () => {
    expect(isHeicMagicBytes(makeHeicBytes())).toBe(true);
    expect(isHeicMagicBytes(makeJpegBytes())).toBe(false);
    expect(sniffRenderableImageMime(makeJpegBytes())).toBe("image/jpeg");
    expect(
      sniffRenderableImageMime(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("image/png");
  });

  it("steps through the candidate ladder and excludes raw .heic from direct <img> tags", () => {
    const candidates = buildRecapPhotoCandidates({
      displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_1.jpg",
      rawUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_1.HEIC",
      width: 400,
    });
    expect(
      candidates.some((u) => u.includes("thumbs/w400/recaps/IMG_1.jpg.webp")),
    ).toBe(true);
    expect(
      candidates.some((u) => u.includes("thumbs/w400/recaps/IMG_1.jpg.jpg")),
    ).toBe(true);
    expect(candidates).toContain(
      "https://storage.googleapis.com/sparkio-new/recaps/IMG_1.jpg",
    );
    expect(candidates.some((u) => /\.heic$/i.test(u))).toBe(false);
  });

  it("decodes unconverted .HEIC originals via libheif-js when .jpg 404s and caches blob URL for lightbox reuse", async () => {
    const heicPayload = makeHeicBytes();
    const jpegPayload = makeJpegBytes();
    const jpegBlob = new Blob([jpegPayload.buffer as ArrayBuffer], {
      type: "image/jpeg",
    });
    decodeHeicToJpegBlobMock.mockResolvedValue(jpegBlob);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(".HEIC")) {
        return new Response(heicPayload.buffer as ArrayBuffer, {
          status: 200,
          headers: { "content-type": "image/heic" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:decoded-heic-jpeg");

    const resolved = await resolveRecapPhotoFallbackBlobUrl({
      displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_9.jpg",
      rawUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_9.HEIC",
      retryDelayMs: 0,
    });

    expect(resolved).toBe("blob:decoded-heic-jpeg");
    expect(decodeHeicToJpegBlobMock).toHaveBeenCalledTimes(1);
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    // Lightbox candidate list immediately leads with the cached decoded blob URL.
    const lightboxCandidates = buildRecapPhotoCandidates({
      displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_9.jpg",
      rawUrl: "https://storage.googleapis.com/sparkio-new/recaps/IMG_9.HEIC",
      width: "full",
    });
    expect(lightboxCandidates[0]).toBe("blob:decoded-heic-jpeg");
  });

  it("retries once on transient 503/404 failure and recovers photo bytes", async () => {
    let calls = 0;
    const jpegPayload = makeJpegBytes();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("busy", { status: 503 });
        }
        return new Response(jpegPayload.buffer as ArrayBuffer, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }),
    );

    const recovered = await fetchRecapPhotoBytesWithFallback(
      "https://storage.googleapis.com/sparkio-new/recaps/retry_photo.jpg",
      null,
      { retryDelayMs: 0 },
    );
    expect(calls).toBe(2);
    expect(recovered?.mime).toBe("image/jpeg");
    expect(recovered?.bytes.byteLength).toBe(jpegPayload.byteLength);
  });

  it("renders eager loading image with tinted placeholder ground and visible Retry fallback when empty", () => {
    const htmlWithPhoto = renderToStaticMarkup(
      <RecapPhotoImg
        displayUrl="https://storage.googleapis.com/sparkio-new/recaps/table.jpg"
        rawUrl="https://storage.googleapis.com/sparkio-new/recaps/table.HEIC"
        width={400}
        eager
        alt="Liquid Death display"
      />,
    );
    expect(htmlWithPhoto).toContain('loading="eager"');
    expect(htmlWithPhoto).toContain('decoding="async"');
    expect(htmlWithPhoto).toContain("spark-skeleton-bar");

    const htmlMissing = renderToStaticMarkup(
      <RecapPhotoImg displayUrl="" rawUrl="" alt="Missing photo" />,
    );
    expect(htmlMissing).toContain("Photo unavailable");
    expect(htmlMissing).toContain("Retry");
  });
});
