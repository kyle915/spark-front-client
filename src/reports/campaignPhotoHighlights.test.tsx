import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CampaignPhotoHighlights from "./CampaignPhotoHighlights";

describe("CampaignPhotoHighlights", () => {
  it("gives every photo the same upright frame, and none leads", () => {
    const photos = Array.from({ length: 6 }, (_, i) => ({
      url: `https://cdn.example.com/p-${i + 1}.jpg`,
      caption: `Photo ${i + 1}`,
    }));
    const html = renderToStaticMarkup(<CampaignPhotoHighlights photos={photos} />);
    expect(html).toContain('class="spark-photo-grid"');
    expect(html.match(/class="spark-photo-frame"/g)).toHaveLength(6);
    expect(html).not.toMatch(/col-span|row-span|min-h-\[/);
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
