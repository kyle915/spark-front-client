import { describe, expect, it } from "vitest";
import { recentPhotoLimit } from "@/components/pages/client-dashboard/clientProofHelpers";
import { bestPhotoCaption, onePhotoPerStop, photoCount, reportPhoto } from "./fieldPhotos";

describe("program report field photos", () => {
  it("leads with what the photo shows, then where and when", () => {
    const caption = bestPhotoCaption({
      caption: "Sampling table at the store entrance",
      store: "Costco",
      state: "CA",
      eventDate: "2026-10-11",
    });
    expect(caption.startsWith("Sampling table at the store entrance · Costco, CA · ")).toBe(true);
    expect(caption).toMatch(/11/);
  });

  it("uses only the parts that exist and drops a walk-up date from the store", () => {
    expect(
      bestPhotoCaption({ caption: "", store: "11/8/2026 - 12 Main St", state: "", eventDate: "" }),
    ).toBe("12 Main St");
    expect(bestPhotoCaption({ caption: "", store: "", state: "", eventDate: "" })).toBe("");
  });

  it("keeps one photo per store and date and returns the rest", () => {
    const photos = [
      { url: "a", store: "Kroger", state: "GA", eventDate: "2026-11-13" },
      { url: "b", store: "Kroger", state: "GA", eventDate: "2026-11-13" },
      { url: "c", store: "H-E-B", state: "TX", eventDate: "2026-11-13" },
      { url: "d", store: "Kroger", state: "GA", eventDate: "2026-11-14" },
    ];
    const split = onePhotoPerStop(photos);
    expect(split.best.map((p) => p.url)).toEqual(["a", "c", "d"]);
    expect(split.rest.map((p) => p.url)).toEqual(["b"]);
  });

  it("reads two spellings as one stop and two states as two", () => {
    const day = "2026-11-13";
    const split = onePhotoPerStop([
      { url: "a", store: "KROGER", state: "GA", eventDate: day },
      { url: "b", store: "Kroger", state: "ga", eventDate: day },
      { url: "c", store: "Kroger", state: "OH", eventDate: day },
    ]);
    expect(split.best.map((p) => p.url)).toEqual(["a", "c"]);
    expect(split.rest.map((p) => p.url)).toEqual(["b"]);
  });
});

describe("photo cards on the dashboard", () => {
  it("keeps the last of the twelve cards for See all when there are more photos", () => {
    expect(recentPhotoLimit(12, 12)).toBe(12);
    expect(recentPhotoLimit(12, 13)).toBe(11);
    expect(recentPhotoLimit(40, 120)).toBe(11);
    // Three demos with three photos each: three cards, then See all.
    expect(Math.min(3, recentPhotoLimit(3, 9))).toBe(3);
  });

  it("puts the store first, then the state and the date, and what it shows apart", () => {
    const photo = reportPhoto({
      id: "p1",
      url: "https://example.test/p1.jpg",
      caption: " Sampling table ",
      store: "Corner Market 1",
      state: "TX",
      eventDate: "2026-12-21",
    });
    expect(photo.store).toBe("Corner Market 1");
    expect(photo.place.join(" · ")).toMatch(/^TX · .*21/);
    expect(photo.about).toBe("Sampling table");
    expect(photo.url).toBe("https://example.test/p1.jpg");
  });

  it("never leaves a card without words", () => {
    const photo = reportPhoto({ id: "p", url: "u", caption: "", store: "", state: "", eventDate: "" });
    expect(photo.store).toBe("Field activation");
    expect(photo.about).toBe("");
  });

  it("counts one photo as one", () => {
    expect(photoCount(1)).toBe("1 photo");
    expect(photoCount(1200)).toBe("1,200 photos");
  });
});
