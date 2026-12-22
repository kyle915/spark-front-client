import { describe, expect, it } from "vitest";
import { recapTotalsComplete } from "./recapListHelpers";

const meta = { total: 78, loaded: 78, hasMore: false, filteredTotal: 78 };

describe("recapTotalsComplete", () => {
  it("allows sums once every matching recap is loaded", () => {
    expect(recapTotalsComplete(meta)).toBe(true);
    expect(recapTotalsComplete({ ...meta, filteredTotal: 12 })).toBe(true);
  });

  it("holds them back while any page is still to come", () => {
    expect(recapTotalsComplete({ ...meta, loaded: 50, hasMore: true })).toBe(false);
    expect(recapTotalsComplete({ ...meta, loaded: 50 })).toBe(false);
    expect(recapTotalsComplete({ ...meta, hasMore: true })).toBe(false);
  });

  it("has nothing to sum when no recap matches", () => {
    expect(
      recapTotalsComplete({ total: 0, loaded: 0, hasMore: false, filteredTotal: 0 }),
    ).toBe(false);
  });
});
