import { describe, expect, it, vi } from "vitest";
import * as heicDecode from "@/utils/heicDecode";
import { RECEIPT_UPLOAD_PREP, prepareImageForUpload } from "@/utils/compressImageForUpload";

describe("RECEIPT_UPLOAD_PREP HEIC transcoding", () => {
  it("transcodes iPhone .HEIC receipts to image/jpeg at 1600px / 0.82 quality", async () => {
    const spy = vi
      .spyOn(heicDecode, "decodeHeicToJpegBlob")
      .mockResolvedValueOnce(new Blob(["jpeg-bytes"], { type: "image/jpeg" }));

    const rawHeic = new File(["heic-bytes"], "IMG_4821.HEIC", { type: "image/heic" });
    const out = await prepareImageForUpload(rawHeic, RECEIPT_UPLOAD_PREP);

    expect(spy).toHaveBeenCalledWith(rawHeic, {
      maxEdge: 1600,
      quality: 0.82,
    });
    expect(out.name).toBe("IMG_4821.jpg");
    expect(out.type).toBe("image/jpeg");
    spy.mockRestore();
  });
});
