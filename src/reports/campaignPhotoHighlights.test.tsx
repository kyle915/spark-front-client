import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CampaignPhotoHighlights from "./CampaignPhotoHighlights";

describe("CampaignPhotoHighlights bento sizing", () => {
  it("uses absolute-inset image wrappers and flex-grow tiles so portrait photos never inflate cards with white space", () => {
    const photos = Array.from({ length: 6 }, (_, i) => ({
      url: `https://cdn.example.com/p-${i + 1}.jpg`,
      caption: `Photo ${i + 1}`,
    }));
    const html = renderToStaticMarkup(<CampaignPhotoHighlights photos={photos} />);
    expect(html).toContain("absolute inset-0 w-full h-full");
    expect(html).toContain("lg:flex-1 lg:min-h-[260px]");
    expect(html).toContain("relative block w-full grow aspect-[4/3]");
    expect(html).toContain("+1 more");
  });

  it("clips portrait photos inside aspect-ratio frames in gallery sheets, shelf audits, and photo wall", () => {
    const gallerySrc = readFileSync(
      resolve(__dirname, "../public/SharedPhotoGallerySheet.tsx"),
      "utf8",
    );
    const shelfSrc = readFileSync(
      resolve(__dirname, "../components/pages/reports/ShelfVoicePage.tsx"),
      "utf8",
    );
    const wallSrc = readFileSync(
      resolve(__dirname, "../pilot/PhotoWallPage.tsx"),
      "utf8",
    );
    expect(gallerySrc).toContain("relative block w-full p-0 border-0 bg-transparent cursor-zoom-in overflow-hidden");
    expect(shelfSrc).toContain('className="relative aspect-[4/3] overflow-hidden"');
    expect(shelfSrc).toContain('className="relative aspect-[4/3] w-full block cursor-pointer overflow-hidden"');
    expect(wallSrc).toContain('className="relative aspect-[4/3] overflow-hidden"');
  });
});
