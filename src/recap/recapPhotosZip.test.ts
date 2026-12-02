import { describe, expect, it } from "vitest";
import {
  buildRecapPhotosZipFilename,
  uniqueZipEntryName,
} from "./recapPhotosZip";

describe("recapPhotosZip helpers", () => {
  it("builds readable brand_store_date_photos.zip filenames", () => {
    expect(
      buildRecapPhotosZipFilename({
        brand: "Torch THC",
        store: "Total Wine & More #104",
        date: "2026-12-01T18:00:00Z",
      }),
    ).toBe("Torch_THC_Total_Wine_More_104_2026_12_01_photos.zip");

    expect(
      buildRecapPhotosZipFilename({
        brand: null,
        store: null,
        date: null,
        fallback: "Recap 88",
      }),
    ).toBe("Recap_88_photos.zip");
  });

  it("deduplicates colliding entry filenames inside the ZIP archive", () => {
    const used = new Set<string>();
    expect(
      uniqueZipEntryName("https://cdn.example.com/a/IMG_0001.jpg?sig=1", 0, used),
    ).toBe("IMG_0001.jpg");
    expect(
      uniqueZipEntryName("https://cdn.example.com/b/IMG_0001.jpg?sig=2", 1, used),
    ).toBe("IMG_0001_2.jpg");
    expect(
      uniqueZipEntryName("https://cdn.example.com/c/display_shot", 2, used),
    ).toBe("display_shot.jpg");
  });
});
