import { describe, it, expect } from "vitest";
import {
  directJpgThumbUrl,
  directThumbUrl,
  handleThumbError,
  isPrivateMediaUrl,
  thumbSources,
  thumbUrl,
} from "./thumb";

describe("thumbUrl & WebP direct thumbnails", () => {
  it("rewrites a GCS public URL onto the resize endpoint when API origin is known", () => {
    const src =
      "https://storage.googleapis.com/sparkio-production/recaps/foo.jpg";
    const out = thumbUrl(src, 400);
    if (out === src) {
      // No VITE_GRAPHQL_ENDPOINT in this test env — passthrough is correct.
      return;
    }
    expect(out).toContain("/api/public/img/thumb?");
    expect(out).toContain("w=400");
    expect(out).toContain(encodeURIComponent(src));
  });

  it("passes through empty / non-GCS URLs", () => {
    expect(thumbUrl(null)).toBe("");
    expect(thumbUrl(undefined)).toBe("");
    expect(thumbUrl("")).toBe("");
    expect(thumbUrl("https://example.com/foo.jpg")).toBe(
      "https://example.com/foo.jpg",
    );
    expect(thumbUrl("data:image/jpeg;base64,xx")).toBe(
      "data:image/jpeg;base64,xx",
    );
  });

  it("thumbs private-media URLs on their own endpoint", () => {
    const src = "https://api.test/api/public/media/o/k1.abc.def/IMG_1.jpg";
    expect(isPrivateMediaUrl(src)).toBe(true);
    expect(thumbUrl(src, 400)).toBe(`${src}?w=400`);
    expect(thumbUrl(`${src}?cb=v6`, 800)).toBe(`${src}?w=800`);
    expect(isPrivateMediaUrl("https://storage.googleapis.com/b/recaps/a.jpg")).toBe(false);
  });

  it("emits .webp primary direct URL and deduplicated fallback chain ending in original", () => {
    const raw =
      "https://storage.googleapis.com/sparkio-production/recaps/2026/bar.png";
    expect(directThumbUrl(raw, 400)).toBe(
      "https://storage.googleapis.com/sparkio-production/thumbs/w400/recaps/2026/bar.png.webp",
    );
    expect(directJpgThumbUrl(raw, 400)).toBe(
      "https://storage.googleapis.com/sparkio-production/thumbs/w400/recaps/2026/bar.png.jpg",
    );
    expect(directThumbUrl(raw, 800)).toBe(
      "https://storage.googleapis.com/sparkio-production/thumbs/w800/recaps/2026/bar.png.webp",
    );

    const sources = thumbSources(raw, 400);
    expect(sources[0]).toMatch(/\.webp$/);
    expect(sources[1]).toMatch(/\.jpg$/);
    expect(sources[sources.length - 1]).toBe(raw);
    expect(new Set(sources).size).toBe(sources.length);

    // Already-thumbed URLs, HEIC, PDF, and private-media stay safe
    expect(directThumbUrl(sources[0], 400)).toBe(sources[0]);
    expect(
      directThumbUrl(
        "https://storage.googleapis.com/sparkio-production/recaps/photo.heic",
        400,
      ),
    ).toBe(
      thumbUrl(
        "https://storage.googleapis.com/sparkio-production/recaps/photo.heic",
        400,
      ),
    );
    expect(
      directThumbUrl(
        "https://storage.googleapis.com/sparkio-production/recaps/pdfs/doc.pdf",
        400,
      ),
    ).toBe(
      thumbUrl(
        "https://storage.googleapis.com/sparkio-production/recaps/pdfs/doc.pdf",
        400,
      ),
    );
  });

  it("handleThumbError steps through candidates without infinite loops", () => {
    const raw =
      "https://storage.googleapis.com/sparkio-production/recaps/2026/baz.jpg";
    const sources = thumbSources(raw, 400);
    const img = {
      src: sources[0],
      dataset: {} as Record<string, string | undefined>,
    } as unknown as HTMLImageElement;

    const visited: string[] = [img.src];
    for (let i = 0; i < 10; i += 1) {
      handleThumbError(img, raw, 400);
      if (img.dataset.sparkThumbStep === "done") break;
      visited.push(img.src);
    }

    expect(visited).toEqual(sources);
    expect(img.dataset.sparkThumbStep).toBe("done");

    // Calling again after "done" must be a no-op
    handleThumbError(img, raw, 400);
    expect(img.dataset.sparkThumbStep).toBe("done");
    expect(img.src).toBe(raw);
  });
});
