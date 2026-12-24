import { describe, expect, it } from "vitest";
import {
  clearLeader,
  listedProducts,
  mapFinding,
  mentionFinding,
  mixFinding,
  perDemoFinding,
  perEventFinding,
  productFinding,
  regionFinding,
  shelfFinding,
  weekFinding,
} from "./sectionFindings";

const product = (productName: string, samplesCount: number, unitsSold: number) => ({
  productName,
  samplesCount,
  unitsSold,
});

describe("section findings", () => {
  it("names a leader only when one row is above all the others", () => {
    const value = (n: number) => n;
    expect(clearLeader([3, 9, 4], value)).toEqual({ row: 9, value: 9 });
    expect(clearLeader([9, 9, 4], value)).toBeNull();
    expect(clearLeader([9], value)).toBeNull();
    expect(clearLeader([0, 0], value)).toBeNull();
    expect(clearLeader([5, null, undefined], (n) => n)).toBeNull();
  });

  it("says which product sold the most, only when every unit belongs to a product", () => {
    const products = [product("Peach Basil", 40, 46), product("Lemon", 90, 12)];
    expect(productFinding(products, true)).toBe("Peach Basil sold the most of 2 products: 46 units.");
    expect(productFinding(products, false)).toBe("Lemon was sampled the most of 2 products: 90 samples.");
  });

  it("stays quiet about products that tie on units sold", () => {
    expect(productFinding([product("A", 40, 5), product("B", 90, 5)], true)).toBeNull();
  });

  it("falls back to samples when nothing was sold", () => {
    expect(productFinding([product("A", 1, 0), product("B", 90, 0)], true)).toBe(
      "B was sampled the most of 2 products: 90 samples.",
    );
  });

  it("writes the map's leader the way the map writes its figure", () => {
    const states = [
      { name: "Texas", value: 1126, events: 14 },
      { name: "Florida", value: 562, events: 1 },
    ];
    expect(mapFinding(states, (v) => `${v.toLocaleString("en-US")} consumers sampled`)).toBe(
      "Texas leads 2 states with 1,126 consumers sampled.",
    );
    expect(mapFinding(states.slice(0, 1), String)).toBeNull();
  });

  it("does not let one event lead the map, and says what a rate was compared between", () => {
    const pct = (v: number) => `${v.toFixed(1)}% conversion`;
    const states = [
      { name: "Ohio", value: 100, events: 1 },
      { name: "Texas", value: 38, events: 14 },
      { name: "Florida", value: 19, events: 6 },
    ];
    expect(mapFinding(states, pct, true)).toBe(
      "Of 2 states with 2 or more events, Texas leads with 38.0% conversion.",
    );
    expect(mapFinding(states, pct)).toBeNull();
    expect(mapFinding(states.slice(0, 2), pct, true)).toBeNull();
  });

  it("calls two states that print the same figure a tie", () => {
    const pct = (v: number) => `${v.toFixed(1)}%`;
    const states = [
      { name: "Texas", value: 34.04, events: 14 },
      { name: "Florida", value: 34.01, events: 6 },
    ];
    expect(mapFinding(states, pct, true)).toBeNull();
  });

  it("says when the products are only the top ones of a longer list", () => {
    const many = Array.from({ length: 24 }, (_, i) => product(`P${i}`, 10, 24 - i));
    expect(productFinding(many, true)).toBe("P0 sold the most of the top 24 products: 24 units.");
    expect(listedProducts(1)).toBe("1 product");
  });

  it("counts a theme against the recaps read, and drops a base that cannot hold it", () => {
    const bars = [
      { label: "Taste", value: 32 },
      { label: "Price", value: 4 },
    ];
    expect(mentionFinding(bars, 60)).toBe("Taste came up most, in 32 of 60 recaps.");
    expect(mentionFinding(bars, 10)).toBe("Taste came up most, in 32 recaps.");
    expect(mentionFinding(bars, null)).toBe("Taste came up most, in 32 recaps.");
  });

  it("says how often the product was on the shelf, and nothing without a photo", () => {
    expect(shelfFinding(34, 42)).toBe(
      "The product was on the shelf at 34 of 42 retail visits with a shelf photo.",
    );
    expect(shelfFinding(1, 1)).toContain("1 of 1 retail visit with");
    expect(shelfFinding(0, 0)).toBeNull();
    expect(shelfFinding(5, 4)).toBeNull();
  });

  it("names the busiest week, not one of two equal ones", () => {
    expect(weekFinding(["Oct 5", "Oct 12"], [3, 9])).toBe(
      "The week of Oct 12 was the busiest: 9 of 12 requests.",
    );
    expect(weekFinding(["Oct 5", "Oct 12"], [9, 9])).toBeNull();
    expect(weekFinding(["Oct 5", "Oct 12"], [0, 9])).toBeNull();
  });

  it("gives the largest part of a mix with its whole", () => {
    expect(
      mixFinding([{ label: "Retail", value: 18 }, { label: "Event", value: 7 }], "activation"),
    ).toBe("Retail is 18 of 25 activations.");
    // One activation is not a mix.
    expect(
      mixFinding([{ label: "Retail", value: 1 }, { label: "Event", value: 0 }], "activation"),
    ).toBeNull();
  });

  it("compares units per demo as printed, from places with enough demos", () => {
    const row = (label: string, visits: number, avgUnitsPerDemo: number | null) => ({
      label,
      visits,
      avgUnitsPerDemo,
    });
    expect(perDemoFinding([row("Sprouts", 12, 6.2), row("Kroger", 9, 4)])).toBe(
      "Of those with 3 or more demos, Sprouts sold the most per demo: 6.2 units over 12 demos.",
    );
    expect(perDemoFinding([row("Sprouts", 12, 6.21), row("Kroger", 9, 6.19)])).toBeNull();
    expect(perDemoFinding([row("One visit", 1, 40), row("Kroger", 9, 4)])).toBeNull();
  });

  it("needs one product ahead in two or more states", () => {
    const state = (soldProduct: string | null, soldStatus = "ready") => ({
      soldStatus,
      soldProduct,
      sampledStatus: "ready",
      sampledProduct: "Lemon",
    });
    const states = [state("Peach"), state("Peach"), state("Lemon"), state(null, "tie")];
    expect(regionFinding(states, true)).toBe("Peach sold the most in 2 of 4 states.");
    expect(regionFinding(states, false)).toBe("Lemon was sampled the most in 4 of 4 states.");
    expect(regionFinding([state("Peach"), state("Lemon")], true)).toBeNull();
  });

  it("compares events only when the two figures read differently", () => {
    expect(perEventFinding("45", "40", true)).toBe(
      "Each event sampled 45 consumers on average, up from 40.",
    );
    expect(perEventFinding("40", "40", true)).toBeNull();
    expect(perEventFinding("1", "4", false)).toBe(
      "Each event sampled 1 consumer on average, down from 4.",
    );
  });
});
