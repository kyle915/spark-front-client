import { describe, expect, it, vi } from "vitest";
import {
  buildBulkRecapPhotosZipFilename,
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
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

    expect(
      buildBulkRecapPhotosZipFilename({
        brand: "Girl Beer",
        count: 6,
        date: "2026-12-04T12:00:00Z",
      }),
    ).toBe("Girl_Beer_6_recaps_2026_12_04_photos.zip");
  });

  it("deduplicates colliding entry filenames and supports structured prefixes", () => {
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
    expect(
      uniqueZipEntryName(
        "https://cdn.example.com/d/IMG_9910.png?sig=3",
        0,
        used,
        "2026-12-04_Whole Foods Lamar",
      ),
    ).toBe("2026_12_04_Whole_Foods_Lamar_01.png");
  });

  it("fetches concurrently, deduplicates identical URLs/bytes, and reports progress", async () => {
    const progressEvents: Array<[number, number]> = [];
    const bytesA = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const bytesB = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]);

    const origFetch = globalThis.fetch;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes("b.jpg") ? bytesB : bytesA;
      return new Response(payload, { status: 200 });
    }) as typeof fetch;
    URL.createObjectURL = vi.fn(() => "blob:test-zip");
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.fn();
    vi.stubGlobal("document", {
      createElement: () => ({
        href: "",
        download: "",
        click: clickSpy,
        remove: vi.fn(),
      }),
      body: {
        appendChild: vi.fn(),
      },
    });

    try {
      const added = await downloadRecapPhotosZip(
        [
          { url: "https://cdn.example.com/a.jpg?sig=1", name: "a.jpg" },
          { url: "https://cdn.example.com/a.jpg?sig=2", name: "a_dup_url.jpg" },
          { url: "https://cdn.example.com/a_copy.jpg", name: "a_dup_bytes.jpg" },
          { url: "https://cdn.example.com/b.jpg", name: "b.jpg" },
        ],
        "test_photos.zip",
        {
          concurrency: 4,
          onProgress: (done, total) => progressEvents.push([done, total]),
        },
      );
      // 4 input items -> 3 unique URLs fetched -> 2 unique byte payloads zipped!
      expect(added).toBe(2);
      expect(progressEvents[0]).toEqual([0, 3]);
      expect(progressEvents[progressEvents.length - 1]).toEqual([3, 3]);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = origFetch;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      vi.unstubAllGlobals();
    }
  });
});
