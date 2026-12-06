import { describe, expect, it } from "vitest";
import {
  buildPhotoViewShareUrl,
  hasActivePhotoGalleryFilters,
  parsePhotoViewSearchParams,
  writePhotoViewSearchParams,
  type PhotoViewSnapshot,
} from "./photoViewUrl";
import { EMPTY_LIBRARY_FILTERS } from "./photoLibrary";

describe("photoViewUrl", () => {
  it("round-trips a gallery preset like TX H-E-B Endcaps — Last 30d", () => {
    const snap: PhotoViewSnapshot = {
      range: "30",
      state: "TX",
      category: "Endcap",
      store: "H-E-B",
      view: "best",
      viewChosen: true,
    };

    const params = writePhotoViewSearchParams(new URLSearchParams(), snap);
    expect(params.get("range")).toBe("30");
    expect(params.get("state")).toBe("TX");
    expect(params.get("category")).toBe("Endcap");
    expect(params.get("store")).toBe("H-E-B");
    expect(params.get("view")).toBe("best");

    const parsed = parsePhotoViewSearchParams(params);
    expect(parsed.range).toBe("30");
    expect(parsed.state).toBe("TX");
    expect(parsed.category).toBe("Endcap");
    expect(parsed.store).toBe("H-E-B");
    expect(parsed.view).toBe("best");
    expect(parsed.viewChosen).toBe(true);
    expect(parsed.library).toBeUndefined();
  });

  it("omits default values to keep clean bare URLs", () => {
    const params = writePhotoViewSearchParams(new URLSearchParams("utm=1"), {
      range: "90",
      state: "",
      category: "",
      store: "",
      view: "best",
      viewChosen: false,
    });
    expect(params.toString()).toBe("utm=1");
  });

  it("round-trips smart-search library filters and builds share URLs", () => {
    const snap: PhotoViewSnapshot = {
      range: "365",
      state: "",
      category: "",
      store: "",
      view: "all",
      viewChosen: true,
      includePending: true,
      library: {
        ...EMPTY_LIBRARY_FILTERS,
        text: "crowd at Kroger",
        shows: ["consumers_engaging", "shelf_display"],
        states: ["TX", "OH"],
        minQuality: 75,
        peoplePresent: true,
        hideIssues: true,
        sort: "quality",
      },
    };

    const url = buildPhotoViewShareUrl(
      "https://client.spark.igniteagency.com/photos",
      new URLSearchParams(),
      snap,
    );
    expect(url).toContain("https://client.spark.igniteagency.com/photos?");
    const qs = new URL(url).searchParams;
    const parsed = parsePhotoViewSearchParams(qs);
    expect(parsed.range).toBe("365");
    expect(parsed.view).toBe("all");
    expect(parsed.includePending).toBe(true);
    expect(parsed.library).toMatchObject({
      text: "crowd at Kroger",
      shows: ["consumers_engaging", "shelf_display"],
      states: ["TX", "OH"],
      minQuality: 75,
      peoplePresent: true,
      hideIssues: true,
      sort: "quality",
    });
  });

  it("detects whether gallery filters are non-default", () => {
    expect(
      hasActivePhotoGalleryFilters({
        range: "90",
        state: "",
        category: "",
        store: "",
      }),
    ).toBe(false);
    expect(
      hasActivePhotoGalleryFilters({
        range: "30",
        state: "",
        category: "",
        store: "",
      }),
    ).toBe(true);
    expect(
      hasActivePhotoGalleryFilters({
        range: "90",
        state: "TX",
        category: "",
        store: "",
      }),
    ).toBe(true);
  });
});
