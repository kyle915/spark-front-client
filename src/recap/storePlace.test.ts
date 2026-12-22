import { describe, expect, it } from "vitest";
import { storePlace, storePlaceLine } from "./storePlace";

describe("storePlace", () => {
  it("reads the store in brackets over the city of a walk-up address", () => {
    expect(
      storePlace({
        title:
          "400 West Towne Mall, Madison, WI 53719 (Total Wines West towne) · Retail Sampling",
      }),
    ).toEqual({ name: "Total Wines West towne", place: "Madison, WI" });
  });

  it("does not take the workspace brand in brackets for a store", () => {
    const title =
      "12/19/2026 - 4849 North Dixie Highway, Deerfield Beach, FL 33064 (Total Wireless)";
    expect(storePlace({ title, brandName: "Total Wireless" })).toEqual({
      name: "4849 North Dixie Highway",
      place: "Deerfield Beach, FL",
    });
    expect(
      storePlace({ title, brandName: "Total Wireless", retailerName: "Total Wireless Dixie Hwy" }),
    ).toEqual({ name: "Total Wireless Dixie Hwy", place: "Deerfield Beach, FL" });
  });

  it("never names a chain the data does not name", () => {
    expect(storePlace({ title: "1600 E Holt Ave, POMONA, CA 91767" })).toEqual({
      name: "1600 E Holt Ave",
      place: "Pomona, CA",
    });
  });

  it("fixes all-caps cities and leaves mixed case alone", () => {
    const place = (city: string, state = "CA") => storePlace({ title: "Costco", city, state }).place;
    expect(place("POMONA")).toBe("Pomona, CA");
    expect(place("ST. LOUIS", "Missouri")).toBe("St. Louis, MO");
    expect(place("CITY OF INDUSTRY")).toBe("City of Industry, CA");
    expect(place("MCALLEN", "TX")).toBe("McAllen, TX");
    expect(place("O'FALLON", "IL")).toBe("O'Fallon, IL");
    expect(place("DeKalb", "IL")).toBe("DeKalb, IL");
    expect(place("NYC", "NY")).toBe("NYC, NY");
  });

  it("splits a store from the city in the same title", () => {
    expect(storePlace({ title: "Whole Foods #102, Austin, TX 78701" })).toEqual({
      name: "Whole Foods #102",
      place: "Austin, TX",
    });
    expect(storePlace({ title: "Costco · HIGHLAND, CA" })).toEqual({
      name: "Costco",
      place: "Highland, CA",
    });
    expect(storePlace({ title: "Whole Foods (Austin, TX)" })).toEqual({
      name: "Whole Foods",
      place: "Austin, TX",
    });
    expect(storePlace({ title: "Costco, 123 Main St, Madison WI 53719" })).toEqual({
      name: "Costco",
      place: "Madison, WI",
    });
  });

  it("keeps brackets that belong to the store's own name", () => {
    expect(storePlace({ title: "Kroger (Westheimer)", state: "TX" })).toEqual({
      name: "Kroger (Westheimer)",
      place: "TX",
    });
  });

  it("prefers the retailer, unless the title says the same store more exactly", () => {
    expect(
      storePlace({ title: "Grand opening weekend", retailerName: "Total Wine" }).name,
    ).toBe("Total Wine");
    expect(storePlace({ title: "Kroger #318", retailerName: "Kroger" }).name).toBe("Kroger #318");
    expect(storePlace({ title: "Kroger #318", retailerName: "—" }).name).toBe("Kroger #318");
    expect(storePlace({ title: "Kroger #318", retailerName: "05/17/2026" }).name).toBe(
      "Kroger #318",
    );
  });

  it("takes the city from the address and does not repeat it", () => {
    expect(
      storePlace({ title: "H-E-B #614", address: "1000 E 41st St, Austin, TX 78751, USA" }),
    ).toEqual({ name: "H-E-B #614", place: "Austin, TX" });
    expect(storePlace({ title: "Total Wine Austin, TX", city: "Austin", state: "TX" })).toEqual({
      name: "Total Wine Austin, TX",
      place: null,
    });
  });

  it("drops internal tags and keeps numbered store names", () => {
    expect(
      storePlace({
        title: "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
        brandName: "Liquid Death",
      }),
    ).toEqual({ name: "Kroger #318", place: null });
    expect(storePlace({ title: "7-Eleven, Austin, TX" }).name).toBe("7-Eleven");
    expect(storePlace({ title: "99 Ranch Market, Irvine, CA" }).name).toBe("99 Ranch Market");
  });

  it("is empty for nothing and joins one line for captions", () => {
    expect(storePlace({})).toEqual({ name: "", place: null });
    expect(storePlaceLine({ title: "Costco #1715", state: "CA" })).toBe("Costco #1715 · CA");
  });
});
