import { describe, expect, it } from "vitest";
import {
  canChooseNames,
  coverage,
  isLocked,
  isNewName,
  isTicked,
  matchRetailers,
  namesBlocker,
  namesToMove,
  otherSpellings,
  renamedChains,
  toggleName,
  type RetailerNames,
  type TypedName,
} from "./retailerNames";

const typed = (name: string, over: Partial<TypedName> = {}): TypedName => ({
  name,
  spellings: [name],
  events: 2,
  recaps: 2,
  movesWith: "",
  ...over,
});

const names = (over: Partial<RetailerNames> = {}): RetailerNames => ({
  retailer: "Total Vine",
  events: 5,
  recaps: 4,
  movesAsOne: false,
  typedNames: [
    typed("Total Vine"),
    typed("Total Vine #12", { movesWith: "Total Vine" }),
    typed("Total Vine Shop"),
  ],
  combined: [],
  retailers: [],
  ...over,
});

const none: ReadonlySet<string> = new Set();
const [plain, numbered, shop] = names().typedNames;

describe("the retailers to choose from", () => {
  const all = ["Total Wine & More", "H-E-B", "Spec's", "Hill Country Market"].map((name) => ({
    name,
  }));
  const found = (search: string) => matchRetailers(all, search).map((r) => r.name);

  it("keeps the server's order, closest spelling first, until something is typed", () => {
    expect(found("  ")).toEqual(all.map((r) => r.name));
  });

  it("finds a name however it is written", () => {
    expect(found("wine total")).toEqual(["Total Wine & More"]);
    expect(found("total wine and more")).toEqual(["Total Wine & More"]);
    expect(found("heb")).toEqual(["H-E-B"]);
    expect(found("SPECS")).toEqual(["Spec's"]);
    expect(found("m")).toEqual(["Total Wine & More", "Hill Country Market"]);
  });

  it("finds nothing for a name nobody uses", () => {
    expect(found("corner shop")).toEqual([]);
  });
});

describe("which typed names move", () => {
  it("offers a choice only when there is one", () => {
    expect(canChooseNames(names())).toBe(true);
    expect(canChooseNames(names({ typedNames: [plain] }))).toBe(false);
    expect(canChooseNames(names({ movesAsOne: true }))).toBe(false);
  });

  it("moves the whole retailer unless a name is unticked", () => {
    expect(namesToMove(names(), none)).toBeNull();
    expect(namesToMove(names({ typedNames: [plain] }), none)).toBeNull();
    // Whatever was unticked before, it moves as one.
    expect(namesToMove(names({ movesAsOne: true }), new Set(["Total Vine"]))).toBeNull();
    expect(namesToMove(names(), new Set(["Total Vine Shop"]))).toEqual([
      "Total Vine",
      "Total Vine #12",
    ]);
  });

  it("a numbered store goes along with its name, and can still move alone", () => {
    expect(isLocked(names(), numbered, none)).toBe(true);
    expect(isTicked(names(), numbered, new Set(["Total Vine #12"]))).toBe(true);

    const off = toggleName(names(), plain, none);
    expect([...off].sort()).toEqual(["Total Vine", "Total Vine #12"]);
    expect(isLocked(names(), numbered, off)).toBe(false);
    const alone = toggleName(names(), numbered, off);
    expect(namesToMove(names(), alone)).toEqual(["Total Vine #12", "Total Vine Shop"]);
    // Ticking the name again takes its store with it.
    expect(namesToMove(names(), toggleName(names(), plain, off))).toBeNull();
  });

  it("needs at least one", () => {
    const off = toggleName(names(), shop, toggleName(names(), plain, none));
    expect(namesToMove(names(), off)).toEqual([]);
    expect(namesBlocker(names(), off)).toBe("Tick at least one name to move.");
    expect(namesBlocker(names(), none)).toBeNull();
    expect(namesBlocker(names({ typedNames: [plain] }), off)).toBeNull();
  });
});

describe("what the panel says and takes", () => {
  it("counts events and approved recaps", () => {
    expect(coverage({ events: 1, recaps: 1 })).toBe("1 event, 1 approved recap");
    expect(coverage({ events: 1240, recaps: 0 })).toBe("1,240 events, 0 approved recaps");
  });

  it("lists the other ways a name was typed", () => {
    expect(otherSpellings(typed("A Shop", { spellings: ["A Shop", "a shop", "A SHOP"] }))).toEqual([
      "a shop",
      "A SHOP",
    ]);
  });

  it("a new name differs from the one shown", () => {
    expect(isNewName(names(), " Total  Vine ")).toBe(false);
    expect(isNewName(names(), " - ")).toBe(false);
    expect(isNewName(names(), "")).toBe(false);
    expect(isNewName(names(), "Total Vine Market")).toBe(true);
    // Fixing capitals is a new name too.
    expect(isNewName(names({ retailer: "TOTAL VINE" }), "Total Vine")).toBe(true);
  });
});

describe("a chain filter that has the old name", () => {
  it("gets the new one, once", () => {
    expect(renamedChains(["H-E-B", "Total Vine"], "Total Vine", "Total Wine & More")).toEqual([
      "H-E-B",
      "Total Wine & More",
    ]);
    expect(
      renamedChains(["Total Vine", "Total Wine"], "Total Vine", "Total Wine & More"),
    ).toEqual(["Total Wine & More"]);
  });

  it("is left alone when the old name is not in it", () => {
    expect(renamedChains([], "Total Vine", "Total Wine & More")).toBeNull();
    expect(renamedChains(["H-E-B"], "Total Vine", "Total Wine & More")).toBeNull();
    expect(renamedChains(["Total Vine"], "Total Vine", "TOTAL VINE")).toBeNull();
    expect(renamedChains(["Total Vine"], "Total Vine", "")).toBeNull();
  });
});
