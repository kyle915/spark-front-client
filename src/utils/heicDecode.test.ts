import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockCanvasRecord = {
  width: number;
  height: number;
  putImageData: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  toBlob: ReturnType<typeof vi.fn>;
  getContext: ReturnType<typeof vi.fn>;
};

function installMockCanvas(opts?: {
  toBlobResult?: Blob | null;
  noContext?: boolean;
}) {
  const canvases: MockCanvasRecord[] = [];
  const createElement = vi.fn((tag: string) => {
    if (tag !== "canvas") throw new Error(`Unexpected tag ${tag}`);
    const putImageData = vi.fn();
    const drawImage = vi.fn();
    const createImageData = vi.fn((w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }));
    const ctx = opts?.noContext
      ? null
      : {
          createImageData,
          putImageData,
          drawImage,
        };
    const getContext = vi.fn(() => ctx);
    const toBlob = vi.fn(
      (cb: (b: Blob | null) => void) => {
        cb(
          opts && "toBlobResult" in opts
            ? (opts.toBlobResult ?? null)
            : new Blob(["jpeg-out"], { type: "image/jpeg" }),
        );
      },
    );
    const canvasRecord: MockCanvasRecord = {
      width: 0,
      height: 0,
      putImageData,
      drawImage,
      toBlob,
      getContext,
    };
    canvases.push(canvasRecord);
    return canvasRecord;
  });

  vi.stubGlobal("document", { createElement });
  return { canvases, createElement };
}

describe("decodeHeicToJpegBlob (mocked libheif-js + canvas)", () => {
  let decodeMock: ReturnType<typeof vi.fn>;
  let heifContextFreeMock: ReturnType<typeof vi.fn>;
  let currentDecoderInstance: { decoder: number | null; decode: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.resetModules();
    decodeMock = vi.fn();
    heifContextFreeMock = vi.fn();
    currentDecoderInstance = {
      decoder: 42,
      decode: decodeMock,
    };
    const HeifDecoderMock = vi.fn(function (this: typeof currentDecoderInstance) {
      return currentDecoderInstance;
    });
    vi.doMock("libheif-js/wasm-bundle", () => ({
      default: {
        HeifDecoder: HeifDecoderMock,
        heif_context_free: heifContextFreeMock,
      },
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("libheif-js/wasm-bundle");
  });

  it("decodes first frame without calling is_primary(), frees all frames/context, and zeroes canvas", async () => {
    const { canvases } = installMockCanvas();
    const free0 = vi.fn();
    const free1 = vi.fn();
    const isPrimaryMock = vi.fn(() => {
      throw new ReferenceError("heif_image_handle_is_primary_image is not defined");
    });

    decodeMock.mockReturnValue([
      {
        get_width: () => 400,
        get_height: () => 300,
        is_primary: isPrimaryMock,
        display: (imageData: ImageData, cb: (d: ImageData | null) => void) => {
          cb(imageData);
        },
        free: free0,
      },
      {
        get_width: () => 200,
        get_height: () => 150,
        display: vi.fn(),
        free: free1,
      },
    ]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    const out = await decodeHeicToJpegBlob(
      new Blob([new Uint8Array([1, 2, 3])], { type: "image/heic" }),
      { quality: 0.88 },
    );

    expect(out.type).toBe("image/jpeg");
    expect(isPrimaryMock).not.toHaveBeenCalled();
    expect(free0).toHaveBeenCalledTimes(1);
    expect(free1).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
    expect(canvases).toHaveLength(1);
    expect(canvases[0]!.toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      "image/jpeg",
      0.88,
    );
    expect(canvases[0]!.width).toBe(0);
    expect(canvases[0]!.height).toBe(0);
  });

  it("rejects cleanly on empty frames and still frees WASM context", async () => {
    installMockCanvas();
    decodeMock.mockReturnValue([]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    await expect(
      decodeHeicToJpegBlob(new Blob([new Uint8Array([1, 2, 3])])),
    ).rejects.toThrow("HEIC conversion produced no frames");

    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
  });

  it("rejects on non-positive dimensions and frees frames + context", async () => {
    installMockCanvas();
    const free0 = vi.fn();
    decodeMock.mockReturnValue([
      {
        get_width: () => 0,
        get_height: () => -10,
        display: vi.fn(),
        free: free0,
      },
    ]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    await expect(
      decodeHeicToJpegBlob(new Blob([new Uint8Array([1, 2, 3])])),
    ).rejects.toThrow("HEIC conversion produced invalid dimensions");

    expect(free0).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
  });

  it("frees frames, context, and canvas when display(null) or toBlob(null) fails", async () => {
    const { canvases } = installMockCanvas();
    const free0 = vi.fn();
    decodeMock.mockReturnValue([
      {
        get_width: () => 100,
        get_height: () => 80,
        display: (_imageData: ImageData, cb: (d: ImageData | null) => void) => {
          cb(null);
        },
        free: free0,
      },
    ]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    await expect(
      decodeHeicToJpegBlob(new Blob([new Uint8Array([1, 2, 3])])),
    ).rejects.toThrow("HEIF processing error");

    expect(free0).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
    expect(canvases[0]!.width).toBe(0);
    expect(canvases[0]!.height).toBe(0);

    // Also test toBlob returning null
    vi.resetModules();
    const { canvases: canvases2 } = installMockCanvas({ toBlobResult: null });
    const freeBlobNull = vi.fn();
    heifContextFreeMock.mockClear();
    currentDecoderInstance.decoder = 77;
    decodeMock.mockReturnValue([
      {
        get_width: () => 100,
        get_height: () => 80,
        display: (imageData: ImageData, cb: (d: ImageData | null) => void) => {
          cb(imageData);
        },
        free: freeBlobNull,
      },
    ]);
    const { decodeHeicToJpegBlob: decode2 } = await import("./heicDecode");
    await expect(
      decode2(new Blob([new Uint8Array([1, 2, 3])])),
    ).rejects.toThrow("Failed to create JPEG blob");
    expect(freeBlobNull).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(77);
    expect(canvases2[0]!.width).toBe(0);
    expect(canvases2[0]!.height).toBe(0);
  });

  it("performs single-pass maxEdge downscale onto a second canvas and passes quality to toBlob", async () => {
    const { canvases } = installMockCanvas();
    const free0 = vi.fn();
    decodeMock.mockReturnValue([
      {
        get_width: () => 4000,
        get_height: () => 3000,
        display: (imageData: ImageData, cb: (d: ImageData | null) => void) => {
          cb(imageData);
        },
        free: free0,
      },
    ]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    await decodeHeicToJpegBlob(new Blob([new Uint8Array([1, 2, 3])]), {
      maxEdge: 1600,
      quality: 0.82,
    });

    expect(canvases).toHaveLength(2);
    expect(canvases[1]!.drawImage).toHaveBeenCalledWith(
      canvases[0],
      0,
      0,
      1600,
      1200,
    );
    expect(canvases[1]!.toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      "image/jpeg",
      0.82,
    );
    expect(canvases[0]!.toBlob).not.toHaveBeenCalled();
    expect(canvases[0]!.width).toBe(0);
    expect(canvases[0]!.height).toBe(0);
    expect(canvases[1]!.width).toBe(0);
    expect(canvases[1]!.height).toBe(0);
    expect(free0).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
  });

  it("rejects at timeoutMs when image.display hangs and still frees handles/canvases", async () => {
    vi.useFakeTimers();
    const { canvases } = installMockCanvas();
    const free0 = vi.fn();
    decodeMock.mockReturnValue([
      {
        get_width: () => 500,
        get_height: () => 500,
        display: vi.fn(), // never invokes callback
        free: free0,
      },
    ]);

    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    const promise = decodeHeicToJpegBlob(
      new Blob([new Uint8Array([1, 2, 3])]),
      { timeoutMs: 2500 },
    );
    const assertion = expect(promise).rejects.toThrow("HEIC conversion timed out");

    await vi.advanceTimersByTimeAsync(2500);
    await assertion;

    expect(free0).toHaveBeenCalledTimes(1);
    expect(heifContextFreeMock).toHaveBeenCalledWith(42);
    expect(canvases[0]!.width).toBe(0);
    expect(canvases[0]!.height).toBe(0);
  });
});

describe("decodeHeicToJpegBlob (real unmocked libheif-js/wasm-bundle)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("libheif-js/wasm-bundle");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects cleanly on invalid HEIC bytes without hanging or throwing EvalError", async () => {
    const { decodeHeicToJpegBlob } = await import("./heicDecode");
    const invalidHeic = new Blob(
      [new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99])],
      { type: "image/heic" },
    );

    await expect(
      decodeHeicToJpegBlob(invalidHeic, { timeoutMs: 5000 }),
    ).rejects.toThrow("HEIC conversion produced no frames");
  });
});
