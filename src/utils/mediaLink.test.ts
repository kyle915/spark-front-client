import { describe, expect, it } from "vitest";
import { isLastingMediaLink } from "./mediaLink";

function mediaLink(payload: unknown, name = "guide.pdf"): string {
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `https://api.example.com/api/public/media/o/s0.${body}.c2lnbmF0dXJl/${name}`;
}

describe("isLastingMediaLink", () => {
  it("accepts a link with no end date", () => {
    expect(isLastingMediaLink(mediaLink({ b: "products/x/guide.pdf", e: 0 }))).toBe(true);
    expect(isLastingMediaLink(`${mediaLink({ b: "products/x/a.jpg", e: 0 })}?w=400`)).toBe(true);
  });

  it("refuses a link with an end date", () => {
    expect(isLastingMediaLink(mediaLink({ b: "products/x/guide.pdf", e: 1_800_000_000 }))).toBe(false);
  });

  it("refuses a token it cannot read", () => {
    expect(isLastingMediaLink(mediaLink({ e: 0 }))).toBe(false);
    expect(isLastingMediaLink("https://api.example.com/api/public/media/o/s0.%%%.sig/a.pdf")).toBe(false);
    expect(isLastingMediaLink("https://api.example.com/api/public/media/o/nope/a.pdf")).toBe(false);
  });

  it("refuses keys, storage addresses and other sites", () => {
    expect(isLastingMediaLink("products/x/guide.pdf")).toBe(false);
    expect(isLastingMediaLink("https://storage.googleapis.com/some-bucket/products/x/guide.pdf")).toBe(false);
    expect(isLastingMediaLink("https://example.com/guide.pdf")).toBe(false);
    expect(isLastingMediaLink("")).toBe(false);
    expect(isLastingMediaLink(null)).toBe(false);
  });
});
