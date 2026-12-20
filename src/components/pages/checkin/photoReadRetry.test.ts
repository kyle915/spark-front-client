import { afterEach, describe, expect, it, vi } from "vitest";
import * as compressUtils from "@/utils/compressImageForUpload";
import {
  PHOTO_READ_RETRY_DELAY_MS,
  ensureFileReadableWithRetry,
  materializePickedFile,
} from "./photoReadRetry";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("materializePickedFile", () => {
  it("delegates to snapshotFileToMemory and falls back safely on rejection", async () => {
    const raw = new File([new Uint8Array([1, 2, 3, 4])], "shot.jpg", {
      type: "image/jpeg",
    });
    const snapped = new File([new Uint8Array([1, 2, 3, 4])], "shot.jpg", {
      type: "image/jpeg",
    });

    const spy = vi
      .spyOn(compressUtils, "snapshotFileToMemory")
      .mockResolvedValueOnce(snapped);
    await expect(materializePickedFile(raw)).resolves.toBe(snapped);
    expect(spy).toHaveBeenCalledWith(raw);

    spy.mockRejectedValueOnce(new Error("grant revoked"));
    await expect(materializePickedFile(raw)).resolves.toBe(raw);
  });
});

describe("ensureFileReadableWithRetry", () => {
  it("returns immediately without waiting or snapshotting when readable", async () => {
    const file = new File([new Uint8Array([9, 8, 7])], "ok.jpg", {
      type: "image/jpeg",
    });
    const isReadable = vi.fn().mockResolvedValue(true);
    const materialize = vi.fn();

    const result = await ensureFileReadableWithRetry(
      file,
      isReadable,
      materialize,
      PHOTO_READ_RETRY_DELAY_MS,
    );

    expect(result).toEqual({ ok: true, file, recovered: false });
    expect(isReadable).toHaveBeenCalledTimes(1);
    expect(isReadable).toHaveBeenCalledWith(file);
    expect(materialize).not.toHaveBeenCalled();
  });

  it("recovers a transiently unreadable file after delay and RAM snapshot", async () => {
    vi.useFakeTimers();
    const original = new File([new Uint8Array([1, 2, 3])], "android.jpg", {
      type: "image/jpeg",
    });
    const snapshot = new File([new Uint8Array([1, 2, 3])], "android.jpg", {
      type: "image/jpeg",
    });
    const isReadable = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const materialize = vi.fn().mockResolvedValue(snapshot);

    const promise = ensureFileReadableWithRetry(
      original,
      isReadable,
      materialize,
      450,
    );

    await vi.advanceTimersByTimeAsync(449);
    expect(materialize).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    const result = await promise;

    expect(result).toEqual({ ok: true, file: snapshot, recovered: true });
    expect(materialize).toHaveBeenCalledTimes(1);
    expect(materialize).toHaveBeenCalledWith(original);
    expect(isReadable).toHaveBeenNthCalledWith(1, original);
    expect(isReadable).toHaveBeenNthCalledWith(2, snapshot);
  });

  it("returns { ok: false } when the file remains unreadable after retry", async () => {
    vi.useFakeTimers();
    const original = new File([new Uint8Array([1, 2, 3])], "lost.jpg", {
      type: "image/jpeg",
    });
    const snapshot = new File([new Uint8Array([1, 2, 3])], "lost.jpg", {
      type: "image/jpeg",
    });
    const isReadable = vi.fn().mockResolvedValue(false);
    const materialize = vi.fn().mockResolvedValue(snapshot);

    const promise = ensureFileReadableWithRetry(
      original,
      isReadable,
      materialize,
      450,
    );
    await vi.advanceTimersByTimeAsync(450);
    const result = await promise;

    expect(result).toEqual({ ok: false, file: snapshot });
    expect(materialize).toHaveBeenCalledTimes(1);
    expect(isReadable).toHaveBeenCalledTimes(2);
  });
});
