import { describe, expect, it } from "vitest";
import { formatEventDisplayTitle } from "./eventDisplayTitle";

describe("formatEventDisplayTitle", () => {
  it("parses walk-up date prefix, street address, city/state, and trailing brand tag while preserving originalName", () => {
    const raw =
      "12/19/2026 - 4849 North Dixie Highway, Deerfield Beach, FL 33064 (Total Wireless)";
    expect(formatEventDisplayTitle({ rawName: raw })).toEqual({
      title: "4849 North Dixie Highway",
      subtitle: "Deerfield Beach, FL",
      originalName: raw,
    });
  });

  it("prefers explicit retailerName over a street-address raw name and keeps city/state subtitle", () => {
    const raw =
      "12/19/2026 - 4849 North Dixie Highway, Deerfield Beach, FL 33064 (Total Wireless)";
    expect(
      formatEventDisplayTitle({
        rawName: raw,
        retailerName: "Total Wireless — Dixie Hwy",
      }),
    ).toEqual({
      title: "Total Wireless — Dixie Hwy",
      subtitle: "Deerfield Beach, FL",
      originalName: raw,
    });
  });

  it("extracts a store title and City, ST subtitle from an ISO-dated event name", () => {
    const raw = "2026-12-19 — Whole Foods #102, Austin, TX 78701";
    expect(formatEventDisplayTitle({ rawName: raw })).toEqual({
      title: "Whole Foods #102",
      subtitle: "Austin, TX",
      originalName: raw,
    });
  });

  it("keeps plain store names intact and builds subtitle from explicit city/state", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "Total Wine & More #903",
        city: "Austin",
        state: "Texas",
      }),
    ).toEqual({
      title: "Total Wine & More #903",
      subtitle: "Austin, TX",
      originalName: "Total Wine & More #903",
    });

    expect(
      formatEventDisplayTitle({
        rawName: "Total Wine & More #903",
      }),
    ).toEqual({
      title: "Total Wine & More #903",
      subtitle: null,
      originalName: "Total Wine & More #903",
    });
  });

  it("falls back to street address from address field when rawName is empty or placeholder", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "—",
        address: "1099 E Hospitality Ln, San Bernardino, CA 92408",
      }),
    ).toEqual({
      title: "1099 E Hospitality Ln",
      subtitle: "San Bernardino, CA",
      originalName: "—",
    });
  });

  it("avoids duplicating City, ST when already present in the title", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "Whole Foods (Austin, TX)",
        city: "Austin",
        state: "TX",
      }),
    ).toEqual({
      title: "Whole Foods (Austin, TX)",
      subtitle: null,
      originalName: "Whole Foods (Austin, TX)",
    });

    expect(
      formatEventDisplayTitle({
        rawName: "Costco #1715",
        state: "CA",
      }),
    ).toEqual({
      title: "Costco #1715",
      subtitle: "CA",
      originalName: "Costco #1715",
    });
  });

  it("reuses client-safe title hygiene when forClient is true while keeping originalName intact", () => {
    const raw = "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)";
    expect(
      formatEventDisplayTitle({
        rawName: raw,
        brandName: "Liquid Death",
        forClient: true,
      }),
    ).toEqual({
      title: "Kroger #318",
      subtitle: null,
      originalName: raw,
    });

    expect(
      formatEventDisplayTitle({
        rawName: "Mark Anthony Brands | Total Wine Austin — Event Recap",
        retailerName: "Total Wine Austin",
        city: "Austin",
        state: "TX",
        brandName: "Mark Anthony Brands",
        forClient: true,
      }),
    ).toEqual({
      title: "Total Wine Austin",
      subtitle: "Austin, TX",
      originalName: "Mark Anthony Brands | Total Wine Austin — Event Recap",
    });
  });

  it("strips matching trailing brand tags even without a ZIP code", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "7-Eleven #204 (Total Wireless)",
        brandName: "Total Wireless",
      }),
    ).toEqual({
      title: "7-Eleven #204",
      subtitle: null,
      originalName: "7-Eleven #204 (Total Wireless)",
    });
  });

  it("ignores placeholder retailer values like em-dash and N/A", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "Sprouts #218",
        retailerName: "—",
        city: "Denver",
        state: "CO",
      }),
    ).toEqual({
      title: "Sprouts #218",
      subtitle: "Denver, CO",
      originalName: "Sprouts #218",
    });
  });

  it("extracts City, ST from address when rawName is just a store name", () => {
    expect(
      formatEventDisplayTitle({
        rawName: "H-E-B #614",
        address: "1000 E 41st St, Austin, TX 78751, USA",
      }),
    ).toEqual({
      title: "H-E-B #614",
      subtitle: "Austin, TX",
      originalName: "H-E-B #614",
    });
  });
});
