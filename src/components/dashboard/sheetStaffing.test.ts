import { describe, expect, it } from "vitest";
import { sheetRows, sheetsSummary, sheetVerdict, type SheetShift } from "./sheetStaffing";

const shift = (over: Partial<SheetShift> = {}): SheetShift => ({
  uuid: "s-1",
  startText: "11a",
  endText: "2p",
  storeName: "Plano Country Store",
  baName: "Lashanda Beckwith",
  brandName: "Famus Energy",
  sourceLabel: "Famus / Wook / Alcohol Armor Schedule",
  sheetUrl: "https://docs.google.com/spreadsheets/d/x/edit#gid=0&range=A3",
  match: "matched",
  bookedNames: ["Lashanda Beckwith"],
  agrees: true,
  awaitingCheckin: false,
  ...over,
});

describe("sheetVerdict", () => {
  it("says whether Spark's booking agrees with the sheet", () => {
    expect(sheetVerdict(shift())).toEqual({ text: "Booked in Spark", flagged: false });
    expect(
      sheetVerdict(shift({ agrees: false, bookedNames: ["Kayla Buis"] })),
    ).toEqual({ text: "Spark has Kayla Buis", flagged: true });
    expect(sheetVerdict(shift({ agrees: false, bookedNames: [] }))).toEqual({
      text: "Nobody booked in Spark",
      flagged: true,
    });
  });

  it("names a row Spark could not place", () => {
    expect(
      sheetVerdict(shift({ match: "no_event", agrees: null, bookedNames: [] })).text,
    ).toBe("No Spark event for this row");
    expect(
      sheetVerdict(shift({ match: "ambiguous", agrees: null, bookedNames: [] })).text,
    ).toBe("Fits more than one Spark event");
  });
});

describe("a shift whose event is made at check-in", () => {
  const waiting = (over: Partial<SheetShift> = {}) =>
    shift({ match: "no_event", agrees: null, bookedNames: [], awaitingCheckin: true, ...over });

  it("reads as on track, not as a mismatch", () => {
    expect(sheetVerdict(waiting())).toEqual({
      text: "Confirmed, waiting for check-in",
      flagged: false,
    });
  });

  it("is counted on its own in the summary line", () => {
    const line = (...shifts: SheetShift[]) =>
      sheetsSummary(sheetRows(shifts, { showBrand: false }));
    const off = shift({ agrees: false, bookedNames: [] });
    expect(line(waiting())).toBe("1 shift, waiting for check-in");
    expect(line(waiting(), waiting())).toBe("2 shifts, all waiting for check-in");
    expect(line(shift(), waiting())).toBe(
      "2 shifts, 1 booked in Spark, 1 waiting for check-in",
    );
    expect(line(waiting(), off)).toBe(
      "2 shifts, 1 waiting for check-in, 1 does not match Spark",
    );
  });
});

describe("sheetRows", () => {
  it("puts disagreements first and adds the brand only across brands", () => {
    const rows = sheetRows(
      [
        shift({ uuid: "ok", storeName: "Aldi" }),
        shift({ uuid: "bad", storeName: "Zeta Liquor", agrees: false, bookedNames: [] }),
      ],
      { showBrand: false },
    );
    expect(rows.map((r) => r.key)).toEqual(["bad", "ok"]);
    expect(rows[1].detail).toBe("Lashanda Beckwith · 11a–2p");
    expect(
      sheetRows([shift({ endText: "" })], { showBrand: true })[0].detail,
    ).toBe("Lashanda Beckwith · 11a · Famus Energy");
  });
});

describe("sheetsSummary", () => {
  const rows = (...agrees: boolean[]) =>
    sheetRows(
      agrees.map((ok, i) => shift({ uuid: `s-${i}`, agrees: ok, bookedNames: [] })),
      { showBrand: false },
    );

  it("says in one line whether the sheets and Spark agree", () => {
    expect(sheetsSummary(rows(true))).toBe("1 shift, booked in Spark");
    expect(sheetsSummary(rows(true, true))).toBe("2 shifts, all booked in Spark");
    expect(sheetsSummary(rows(true, false))).toBe("2 shifts, 1 does not match Spark");
    expect(sheetsSummary(rows(false, true, false))).toBe("3 shifts, 2 do not match Spark");
  });
});
