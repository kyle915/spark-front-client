import { describe, expect, it } from "vitest";
import {
  bestSpelling,
  cityCase,
  foldLabels,
  labelCounts,
  marketLabelKey,
  placeKey,
  spellingKey,
} from "./placeNames";

const counts = (rows: Record<string, number>) => new Map(Object.entries(rows));

describe("spellingKey", () => {
  it.each([
    ["Total Wine & More", "TOTAL WINE AND MORE"],
    ["Total Wine & More", "Total Wine"],
    ["Total Wine & More", "Total Wines"],
    ["Total Wine & More", "Total Wines & More"],
    ["Total Wine & More", "TotalWine"],
    ["Total Wine & More", "Total O'Fallon"],
    ["Total Wine & More", "Total Ofallon"],
    ["Total Wine & More #903", "Total Wine #903"],
    ["Total Wine & More (Sarasota)", "Total Wine (Sarasota)"],
    ["Trader Joe's", "Trader Joes"],
    ["Trader Joe’s", "TRADER JOE'S"],
    ["Smart & Final", "smart and final"],
    ["7-Eleven", "7 ELEVEN"],
    ["Kroger", " kroger  "],
    ["HEB #725", "heb #0725"],
    ["Kroger #12", "Kroger Store 12"],
  ])("%s and %s are one", (a, b) => {
    expect(spellingKey(a)).toBe(spellingKey(b));
  });

  it.each([
    ["Total Wine & More", "Total Wine Bar"],
    ["Total Wine & More", "Total Wine #903"],
    ["Total Wine #903", "Total Wine #904"],
    ["Total Wine (Sarasota)", "Total Wine (Omaha)"],
    ["Total Wine (Sarasota)", "Total Wine"],
    ["ABC Liquor", "ABC Liquors"],
    ["Whole Foods", "Whole Foods Market"],
    ["HEB", "H-E-B"],
    ["HEB #725", "HEB #614"],
    ["HEB #725", "Heb 725"],
    ["7-Eleven", "7-11"],
  ])("%s and %s stay apart", (a, b) => {
    expect(spellingKey(a)).not.toBe(spellingKey(b));
  });

  it("keeps a name that is only a number", () => {
    expect(spellingKey("#12")).toBeTruthy();
    expect(spellingKey("  ")).toBe("");
  });
});

describe("placeKey", () => {
  it("ignores case and punctuation, never the state", () => {
    expect(placeKey("POMONA", "ca")).toBe(placeKey("Pomona", "CA"));
    expect(placeKey("ST. LOUIS", "MO")).toBe(placeKey("St Louis", "MO"));
    expect(placeKey("Lee's Summit", "MO")).toBe(placeKey("LEES SUMMIT", "MO"));
    expect(placeKey("Pomona", "CA")).not.toBe(placeKey("Pomona", "NY"));
    expect(placeKey("", "")).toBe("");
  });
});

describe("bestSpelling", () => {
  it("prefers proper casing, then the spelling most records use", () => {
    expect(bestSpelling(counts({ "KROGER": 40, "Kroger": 2 }))).toBe("Kroger");
    expect(bestSpelling(counts({ "Trader Joe's": 5, "Trader Joes": 9 }))).toBe("Trader Joes");
    expect(bestSpelling(counts({ heb: 9, HEB: 1 }))).toBe("HEB");
    expect(bestSpelling(counts({}))).toBe("");
  });

  it("names Total Wine in full when it was written several ways", () => {
    expect(bestSpelling(counts({ "Total Wine": 30, "Total Wines": 2 }))).toBe("Total Wine & More");
    expect(bestSpelling(counts({ "Total Wine #903": 3, "TOTAL WINE & MORE #903": 1 }))).toBe(
      "Total Wine & More #903",
    );
    expect(
      bestSpelling(counts({ "Total Wine (Sarasota)": 3, "Total Wines (Sarasota)": 1 })),
    ).toBe("Total Wine & More (Sarasota)");
  });
});

describe("foldLabels", () => {
  it("lists each place once, sorted, in its best spelling", () => {
    expect(foldLabels(["KROGER", "Kroger", "HEB", "", " Aldi "], spellingKey)).toEqual([
      "Aldi",
      "HEB",
      "Kroger",
    ]);
  });
});

describe("labelCounts", () => {
  it("adds up every spelling of one name and skips blanks", () => {
    expect(labelCounts(["Kroger", "KROGER", " ", "H-E-B"], spellingKey)).toEqual([
      { key: "kroger", name: "Kroger", count: 2 },
      { key: "h e b", name: "H-E-B", count: 1 },
    ]);
  });
});

describe("marketLabelKey", () => {
  it("folds a market list on city spelling but never across states", () => {
    expect(
      foldLabels(["POMONA, CA", "Pomona, CA", "Portland, ME", "Portland, OR"], marketLabelKey),
    ).toEqual(["Pomona, CA", "Portland, ME", "Portland, OR"]);
  });
});

describe("cityCase", () => {
  it("fixes shouting and leaves mixed case alone", () => {
    expect(cityCase("POMONA")).toBe("Pomona");
    expect(cityCase("MCALLEN")).toBe("McAllen");
    expect(cityCase("DeSoto")).toBe("DeSoto");
    expect(cityCase("NYC")).toBe("NYC");
  });
});
