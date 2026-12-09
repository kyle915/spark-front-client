import { beforeEach, describe, expect, it, vi } from "vitest";
import { isHeicUpload } from "@/components/pages/checkin/heicUpload";

const decodeHeicToJpegBlob = vi.fn();

vi.mock("@/utils/heicDecode", () => ({
  decodeHeicToJpegBlob: (...args: unknown[]) => decodeHeicToJpegBlob(...args),
}));

describe("isHeicUpload", () => {
  it("detects HEIC by mime and extension", () => {
    expect(isHeicUpload({ type: "image/heic", name: "x.jpg" })).toBe(true);
    expect(isHeicUpload({ type: "image/jpeg", name: "x.heic" })).toBe(true);
    expect(isHeicUpload({ type: "image/jpeg", name: "x.jpg" })).toBe(false);
  });
});

describe("prepareImageForUpload", () => {
  beforeEach(() => {
    decodeHeicToJpegBlob.mockReset();
  });

  it("passes PDFs through unchanged", async () => {
    const { prepareImageForUpload } = await import("./compressImageForUpload");
    const pdf = new File(["%PDF"], "receipt.pdf", { type: "application/pdf" });
    await expect(prepareImageForUpload(pdf)).resolves.toBe(pdf);
    expect(decodeHeicToJpegBlob).not.toHaveBeenCalled();
  });

  it("passes small JPEGs through without re-encoding", async () => {
    const { prepareImageForUpload } = await import("./compressImageForUpload");
    const jpeg = new File(["tiny"], "shot.jpg", { type: "image/jpeg" });
    await expect(prepareImageForUpload(jpeg)).resolves.toBe(jpeg);
    expect(decodeHeicToJpegBlob).not.toHaveBeenCalled();
  });

  it("converts HEIC to JPEG via decodeHeicToJpegBlob with default maxEdge and quality", async () => {
    const jpegBlob = new Blob(["jpeg-bytes"], { type: "image/jpeg" });
    decodeHeicToJpegBlob.mockResolvedValue(jpegBlob);

    const { prepareImageForUpload } = await import("./compressImageForUpload");
    const heic = new File(["heic-bytes"], "IMG_1234.HEIC", {
      type: "image/heic",
    });
    const out = await prepareImageForUpload(heic);

    expect(decodeHeicToJpegBlob).toHaveBeenCalledWith(heic, {
      quality: 0.85,
      maxEdge: 2048,
    });
    expect(out).not.toBe(heic);
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("IMG_1234.jpg");
  });

  it("forwards FIELD_PHOTO_PREP maxEdge and quality to decodeHeicToJpegBlob", async () => {
    const jpegBlob = new Blob(["field-jpeg"], { type: "image/jpeg" });
    decodeHeicToJpegBlob.mockResolvedValue(jpegBlob);

    const { FIELD_PHOTO_PREP, prepareImageForUpload } = await import(
      "./compressImageForUpload"
    );
    const heic = new File(["heic"], "field.heif", { type: "image/heif" });
    const out = await prepareImageForUpload(heic, FIELD_PHOTO_PREP);

    expect(decodeHeicToJpegBlob).toHaveBeenCalledWith(heic, {
      quality: FIELD_PHOTO_PREP.quality,
      maxEdge: FIELD_PHOTO_PREP.maxEdge,
    });
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("field.jpg");
  });

  it("falls back to the original HEIC when conversion fails or times out", async () => {
    decodeHeicToJpegBlob.mockRejectedValue(new Error("HEIC conversion timed out"));

    const { prepareImageForUpload } = await import("./compressImageForUpload");
    const heic = new File(["heic"], "fail.heic", { type: "image/heic" });
    await expect(prepareImageForUpload(heic)).resolves.toBe(heic);
  });

  it("uses native browser decode for HEIC before falling back to libheif-js WASM", async () => {
    const drawImage = vi.fn();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (cb: (blob: Blob | null) => void) =>
        cb(new Blob(["native-jpeg-bytes"], { type: "image/jpeg" })),
    };
    const origDocument = globalThis.document;
    const origImage = globalThis.Image;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    class MockImage {
      naturalWidth = 1200;
      naturalHeight = 900;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }

    vi.stubGlobal("document", {
      createElement: () => fakeCanvas,
    });
    vi.stubGlobal("Image", MockImage);
    URL.createObjectURL = vi.fn(() => "blob:mock-heic");
    URL.revokeObjectURL = vi.fn();

    try {
      const { prepareImageForUpload } = await import("./compressImageForUpload");
      const heic = new File(["heic-bytes"], "IMG_NATIVE.HEIC", {
        type: "image/heic",
      });
      const out = await prepareImageForUpload(heic, { maxEdge: 1600, quality: 0.82 });

      expect(decodeHeicToJpegBlob).not.toHaveBeenCalled();
      expect(drawImage).toHaveBeenCalled();
      expect(out.type).toBe("image/jpeg");
      expect(out.name).toBe("IMG_NATIVE.jpg");
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-heic");
    } finally {
      vi.stubGlobal("document", origDocument);
      vi.stubGlobal("Image", origImage);
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
