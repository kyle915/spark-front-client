import { describe, expect, it } from "vitest";
import { placeFromTitle } from "./placeFromTitle";

describe("placeFromTitle", () => {
  it("shows the store, or the address when there is none", () => {
    expect(
      placeFromTitle("11/5/2026 - 1200 Main St, Austin, TX 78701 (Sunoco) · Retail Sampling"),
    ).toBe("Sunoco");
    expect(placeFromTitle("11/5/2026 - 1200 Main St, Austin, TX 78701 · Retail Sampling")).toBe(
      "1200 Main St, Austin, TX 78701",
    );
  });

  it("leaves ordinary names alone", () => {
    expect(placeFromTitle(" Total Wine & More (Omaha) ")).toBe("Total Wine & More (Omaha)");
    expect(placeFromTitle(null)).toBe("");
  });
});
