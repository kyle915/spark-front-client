import { describe, expect, it } from "vitest";
import {
  chainLabel,
  currentRetailer,
  inChains,
  retailerOfStore,
  storeNameOf,
  textNamesChain,
  toRetailerRenames,
  walkinPlace,
} from "./chainNames";

const IN_AUSTIN = "1 Main St, Austin, TX";

/**
 * Chain -> store names the server counts in it. The server holds the same
 * examples in `recaps/tests/test_chain_names.py`: change both together.
 */
const JOINS: Record<string, readonly string[]> = {
  "H-E-B": ["HEB", "Heb 725", "H-E-B #614", "H.E.B. Store #12"],
  "Whole Foods Market": [
    "Whole Foods #104",
    "Whole Foods Lamar",
    "Whole Foods Market The Domain #5",
  ],
  "Sprouts Farmers Market": ["Sprouts South Lamar", "SPROUTS #218"],
  "Walmart": [
    "Walmart - Austin",
    "Walmart Austin",
    "Walmart Supercenter",
    "Walmart Neighborhood Market #5",
    "Walmart Deer Park",
  ],
  "Target": [
    "Target T-1045",
    "Target T1045",
    "Target Store T1045",
    "Target Store #T-1045 (Reno)",
    "Target Express",
    "SuperTarget",
  ],
  "Total Wine & More": [
    "Total Wine & More (Sarasota)",
    "Total Wine / Park Lane Dallas",
    "Total Wine Plano",
    "TOTAL WINES AND MORE #903 Palm Beach Gardens",
    "Total O’Fallon",
  ],
  "Kroger": ["Kroger Town Center", "Kroger 0123"],
  "Giant": ["Giant Food #3", "Giant (York)"],
  "Giant Eagle": ["Giant Eagle #4", "Giant - Eagle"],
};

/** Names that only start like a chain: each is its own store. */
const STAYS_OUT = [
  "Target Liquor", "Target - Liquor", "Target (Liquor)", "Target Center",
  "Total Wine Bar", "Total Vine", "Kroger Field", "Walmart Pharmacy", "Walmart AMP",
  "Costco Gas Station", "Giant Wine & Spirits", "Giant York", "Central Market Plano",
  "BJ's Restaurant", "Costcutter",
  // "Store" and "No." that end a run-together word are not a store number's mark.
  "GiantFoodStore 101 York", "BJ's Wholesale ClubNo. 12 Centre",
];

/** A chain's own longer name, as its stores write it. */
const OWN_NAMES: readonly (readonly [string, string])[] = [
  ["Spec's Wine, Spirits & Finer Foods", "Spec's"],
  ["Spec's Wines, Spirits & Finer Foods", "Spec's"],
  ["Spec's Liquor Store", "Spec's"],
  ["Walgreens Pharmacy", "Walgreens"],
  ["Kroger Food & Pharmacy", "Kroger"],
  ["Binny's Beverage", "Binny's Beverage Depot"],
  ["Twin Liquors Fine Wine & Spirits", "Twin Liquors"],
  ["Giant Food Store", "Giant"],
  ["Giant Food Stores", "Giant"],
  ["The Giant Company", "Giant"],
  ["Ralphs Grocery", "Ralphs"],
  ["Ingles Market", "Ingles"],
  ["Cardenas Market", "Cardenas Markets"],
  ["Northgate Gonzalez Market", "Northgate Market"],
  ["Northgate González Market", "Northgate Market"],
  ["ShopRite Supermarket", "ShopRite"],
  ["Stater Bros. Markets", "Stater Bros."],
  ["Stater Brothers Market", "Stater Bros."],
  ["Harris Teeter Supermarket", "Harris Teeter"],
  ["Albertsons Market", "Albertsons"],
  ["King Soopers Marketplace", "King Soopers"],
  ["Winn-Dixie Marketplace", "Winn-Dixie"],
  ["Fry's Food Store", "Fry's Food Stores"],
  ["Hannaford Supermarkets", "Hannaford"],
  ["Stop & Shop Supermarket", "Stop & Shop"],
  ["Raley's Supermarket", "Raley's"],
  ["Gelson's Markets", "Gelson's"],
  ["Erewhon Market", "Erewhon"],
  ["Hy-Vee Food Store", "Hy-Vee"],
  ["Circle K Stores", "Circle K"],
  ["Target Store", "Target"],
];

describe("which chain a store name belongs to", () => {
  it.each(OWN_NAMES)("%s is counted in %s, with or without a number", (name, chain) => {
    for (const tail of ["", " #12", " 6012", " (Northside)", " - Omaha"]) {
      expect(chainLabel(`${name}${tail}`)).toBe(chain);
    }
  });

  it.each([
    ["Jewel Chicago #3123", "Chicago, IL 60601", "Jewel-Osco"],
    ["BJ's Plano #12", "Plano, TX 75023", "BJ's Wholesale Club"],
    ["Central Market Plano #552", "Plano, TX 75023", "Central Market"],
    ["Ralphs Hollywood #33", "Hollywood, CA 90028", "Ralphs"],
    ["Giant York #6012", "York, PA 17401", "Giant"],
  ])("%s in %s is counted in %s", (name, town, chain) => {
    expect(chainLabel(name, `1 A St, ${town}`)).toBe(chain);
    expect(chainLabel(name, "1 A St, Reno, NV 89501")).not.toBe(chain);
  });

  it.each(Object.entries(JOINS).flatMap(([chain, names]) => names.map((name) => [name, chain])))(
    "%s is counted in %s",
    (name, chain) => {
      expect(chainLabel(name)).toBe(chain);
      expect(inChains(name, [chain])).toBe(true);
    },
  );

  it.each(STAYS_OUT)("%s is its own store, not part of a chain", (name) => {
    expect(chainLabel(name)).toBe(name);
    expect(inChains(name, Object.keys(JOINS))).toBe(false);
  });

  it("asks for the store's own town after a name other shops start with", () => {
    expect(chainLabel("Giant York", "17 Q St, York, PA 17401")).toBe("Giant");
    expect(chainLabel("Giant York", "9 York St, Dallas, TX 75201")).toBe("Giant York");
    expect(chainLabel("Fresh Market House", IN_AUSTIN)).toBe("Fresh Market House");
    expect(chainLabel("Target Wine & Spirits Austin", IN_AUSTIN)).toBe(
      "Target Wine & Spirits Austin",
    );
  });

  it.each([
    ["Corner Shop #12", "Corner Shop"],
    ["Joe's Market 1045", "Joe's Market"],
    ["Joe's Market (Lakeview)", "Joe's Market"],
    // A store code stays whole: there is no shop called "Joe's Market T".
    ["Joe's Market T-1045", "Joe's Market T-1045"],
    ["Joe's Market T1045", "Joe's Market T1045"],
    ["Bar - Grill", "Bar - Grill"],
    ["Studio 54", "Studio 54"],
  ])("%s, no known chain, is counted as %s", (name, row) => {
    expect(chainLabel(name)).toBe(row);
  });

  it("matches a chain however it is spelled, and every store when none is chosen", () => {
    expect(inChains("H-E-B #614", ["heb"])).toBe(true);
    expect(inChains("Joe's Mart #4", ["JOES MART"])).toBe(true);
    expect(inChains("Sprouts #218", ["Whole Foods"])).toBe(false);
    expect(inChains("", ["Whole Foods"])).toBe(false);
    expect(inChains("", [])).toBe(true);
  });
});

describe("the store a row names", () => {
  it("is the first real name, never a non-answer", () => {
    expect(storeNameOf([null, "N/A", "Store", "Publix #42"])).toBe("Publix #42");
    expect(storeNameOf(["Store #12", "Liquor Store #5", "Target T-1045"])).toBe("Target T-1045");
    expect(storeNameOf(["unknown", " "])).toBe("");
  });

  it("is the place in a walk-in title", () => {
    expect(walkinPlace("8/16/2026 - 1 Main St, Austin, TX (Kroger #5) · Demo")).toBe("Kroger #5");
    expect(walkinPlace("8/16/2026 - Wisconsin State Fair · Event Activation")).toBe(
      "Wisconsin State Fair",
    );
    expect(walkinPlace("Kroger spring demo")).toBe("");
  });

  it("falls back to whole words in text, for rows with no store", () => {
    expect(textNamesChain("Spring push at H-E-B stores", ["H-E-B"])).toBe(true);
    expect(textNamesChain("Bigger targets for spring", ["Target"])).toBe(false);
  });
});

describe("names staff combined", () => {
  const rename = (name: string, retailer: string, wholeChain = false) => ({
    name,
    retailer,
    wholeChain,
  });
  const wine = toRetailerRenames([rename("total vine", "Total Wine & More")]);

  it("counts a combined name, and its numbered stores, in the row reports use", () => {
    for (const store of ["Total Vine", "TOTAL  VINE", "Total-Vine", "Total Vine #12", "Total Vine (Tampa)"]) {
      expect(inChains(store, ["Total Wine & More"], IN_AUSTIN, wine), store).toBe(true);
      expect(inChains(store, ["Total Wine & More"], IN_AUSTIN), store).toBe(false);
      // A filter saved with the old name means the same row.
      expect(inChains(store, ["Total Vine"], IN_AUSTIN, wine), store).toBe(true);
    }
    expect(inChains("Total Wine #903", ["Total Vine"], IN_AUSTIN, wine)).toBe(true);
    expect(inChains("Total Vineyard", ["Total Wine & More"], IN_AUSTIN, wine)).toBe(false);
    expect(inChains("H-E-B #614", ["HEB"], IN_AUSTIN, wine)).toBe(true);
  });

  it("follows a new name for one chain, for one of its stores, and for a store kept apart", () => {
    const renames = toRetailerRenames([
      rename("Total Wine & More", "Wine Barn", true),
      rename("total wine #903", "Market Nine"),
      rename("bev max", "Spec's"),
      rename("bev-max", "BEV-MAX"),
    ]);
    expect(currentRetailer("Total Wine", renames)).toBe("Wine Barn");
    expect(retailerOfStore("Total Wine #12", renames)).toBe("Wine Barn");
    expect(retailerOfStore("Total Wine #903", renames)).toBe("Market Nine");
    expect(retailerOfStore("Bev Max #4", renames)).toBe("Spec's");
    expect(retailerOfStore("BEV-MAX", renames)).toBe("BEV-MAX");
    // One spelling of another chain moved: the chain keeps its own row.
    const heb = toRetailerRenames([rename("heb", "Central Market")]);
    expect(retailerOfStore("HEB", heb)).toBe("Central Market");
    expect(retailerOfStore("HEB #614", heb)).toBe("H-E-B");
    expect(currentRetailer("HEB", heb)).toBe("H-E-B");
  });

  it("changes nothing when nothing is combined", () => {
    expect(toRetailerRenames([])).toBeUndefined();
    expect(retailerOfStore("Total Vine #12")).toBe("Total Vine");
    expect(retailerOfStore("", wine)).toBe("");
  });
});
