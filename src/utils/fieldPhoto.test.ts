import { describe, expect, it } from "vitest";
import { isFieldPhotoCategory, leadLastToEnd, pickFieldPhoto, pickFieldPhotoFile } from "./fieldPhoto";

const img = (name: string, category: string | null) => ({
  url: `https://storage.googleapis.com/b/${name}.jpg`,
  displayUrl: null,
  fileType: { name: "image" },
  fileRecapCategory: category ? { name: category } : null,
});

describe("isFieldPhotoCategory", () => {
  it("rejects receipts and spend buckets", () => {
    for (const c of ["Receipts", "Expense Receipts", "Product Spend", "Account spend receipt", "Mileage"]) {
      expect(isFieldPhotoCategory(c)).toBe(false);
    }
  });
  it("accepts field buckets and uncategorized", () => {
    for (const c of ["Sampling photos", "Table setup", "Full booth setup, straight-on", null, ""]) {
      expect(isFieldPhotoCategory(c)).toBe(true);
    }
  });
});

describe("pickFieldPhoto", () => {
  it("skips a leading receipt and returns a field photo", () => {
    const out = pickFieldPhoto([img("receipt", "Receipts"), img("booth", "Table setup")]);
    expect(out).toContain("booth.jpg");
  });
  it("prefers a sampling/booth photo over an uncategorized one", () => {
    const out = pickFieldPhoto([img("misc", null), img("action", "Sampling in action with members")]);
    expect(out).toContain("action.jpg");
  });
  it("returns null when a recap only has receipts", () => {
    expect(pickFieldPhoto([img("r1", "Receipts"), img("r2", "Product Spend")])).toBeNull();
    expect(pickFieldPhoto([])).toBeNull();
    expect(pickFieldPhoto(null)).toBeNull();
  });
  it("uses a blurry photo only when there is nothing clearer", () => {
    const blurry = { ...img("booth", "Table setup"), leadLast: true };
    expect(pickFieldPhoto([blurry, img("misc", null)])).toContain("misc.jpg");
    expect(pickFieldPhoto([blurry])).toContain("booth.jpg");
  });
  it("puts the demo's next photo in the place of one that did not load", () => {
    const files = [img("action", "Sampling"), img("misc", null)];
    const first = pickFieldPhotoFile(files)!;
    expect(first.src).toContain("action.jpg");
    expect(pickFieldPhotoFile(files, new Set([first.src]))?.src).toContain("misc.jpg");
    expect(pickFieldPhotoFile([files[0]], new Set([first.src]))).toBeNull();
  });
  it("ignores PDFs", () => {
    const pdf = { url: "https://storage.googleapis.com/b/recap.pdf", fileType: { name: "pdf" }, fileRecapCategory: null };
    expect(pickFieldPhoto([pdf])).toBeNull();
  });
});

describe("leadLastToEnd", () => {
  it("moves flagged photos to the end, keeps the order and drops none", () => {
    const photos = [
      { id: 1, leadLast: true },
      { id: 2 },
      { id: 3, leadLast: false },
      { id: 4, leadLast: true },
      { id: 5, leadLast: null },
    ];
    expect(leadLastToEnd(photos).map((p) => p.id)).toEqual([2, 3, 5, 1, 4]);
    expect(photos.map((p) => p.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
