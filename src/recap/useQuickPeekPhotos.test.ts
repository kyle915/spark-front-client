import { describe, expect, it } from "vitest";
import {
  canonicalPhotoKey,
  isRenderableQuickPeekPhoto,
  normalizeQuickPeekPhotos,
} from "./useQuickPeekPhotos";

describe("useQuickPeekPhotos normalization & PDF exclusion", () => {
  it("excludes Spark-generated Custom Recap PDFs and videos from the photo filmstrip", () => {
    expect(
      isRenderableQuickPeekPhoto({
        rawUrl: "recaps/pdfs/custom-1234-20261202.pdf",
        displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/pdfs/custom-1234-20261202.pdf",
        name: "Custom Recap PDF - Torch Sampling",
        fileTypeName: "pdf",
        category: "",
      }),
    ).toBe(false);

    expect(
      isRenderableQuickPeekPhoto({
        rawUrl: "recaps/clip.mov",
        displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/clip.mov",
        name: "Clip",
        fileTypeName: "image",
        category: "Activation Photos",
      }),
    ).toBe(false);

    expect(
      isRenderableQuickPeekPhoto({
        rawUrl: "recaps/photo1.heic",
        displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/photo1.jpg",
        name: "IMG_0001.HEIC",
        fileTypeName: "image",
        category: "Activation Photos",
      }),
    ).toBe(true);
  });

  it("deduplicates pre-thumbed hero URLs against raw GCS photos and keeps hero first without including PDFs", () => {
    const rawShirt =
      "https://storage.googleapis.com/sparkio-new/recaps/torch-shirt.jpg";
    const rawReceipt =
      "https://storage.googleapis.com/sparkio-new/recaps/torch-receipt.heic";
    const thumbedHero = `https://api.igniteproductions.co/api/public/img/thumb?path=${encodeURIComponent(rawShirt)}&w=400`;

    expect(canonicalPhotoKey(thumbedHero)).toBe(canonicalPhotoKey(rawShirt));

    const out = normalizeQuickPeekPhotos(
      [
        {
          rawUrl: rawReceipt,
          displayUrl: "",
          name: "Receipt",
          fileTypeName: "image",
          category: "Receipt",
        },
        {
          rawUrl: rawShirt,
          displayUrl: rawShirt,
          name: "Shirt",
          fileTypeName: "image",
          category: "Sampling",
        },
        {
          rawUrl: "recaps/pdfs/custom-999.pdf",
          displayUrl:
            "https://storage.googleapis.com/sparkio-new/recaps/pdfs/custom-999.pdf",
          name: "Custom Recap PDF - Torch",
          fileTypeName: "pdf",
          category: "",
        },
      ],
      thumbedHero,
      "Torch Sampling",
    );

    // Exactly 2 real photos (no duplicate shirt, no broken PDF!) and hero is slot 0
    expect(out).toHaveLength(2);
    expect(out[0]?.label).toBe("Shirt");
    expect(out[1]?.label).toBe("Receipt");
    expect(out[1]?.rawUrl).toBe(
      "https://storage.googleapis.com/sparkio-new/recaps/torch-receipt.jpg",
    );
  });
});
