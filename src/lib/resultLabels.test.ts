import { describe, expect, it } from "vitest";
import {
  CONVERSION_TIP,
  PURCHASE_INTENT_TIP,
  approvedRecapsLabel,
  combinedProductConversion,
  countedForConversion,
  soldBesideRate,
  soldOfCounted,
  soldPartlyByProduct,
} from "./resultLabels";

describe("result labels", () => {
  it("prints units sold beside the base the percent divides by", () => {
    expect(soldOfCounted(701, 3393)).toBe("701 sold of 3,393 counted for conversion");
    expect(soldOfCounted(0, 500)).toBe("0 sold of 500 counted for conversion");
  });

  it("prints nothing when the base is not known", () => {
    expect(countedForConversion(0)).toBeNull();
    expect(countedForConversion(null)).toBeNull();
    expect(soldOfCounted(701, undefined)).toBeNull();
    expect(soldOfCounted(null, 3393)).toBeNull();
  });

  it("knows when a product sold units its rate leaves out", () => {
    const sku = { unitsSold: 40, conversionPct: 20, conversionSampledBase: 150 };
    expect(soldBesideRate(sku)).toBe(true);
    expect(soldBesideRate({ ...sku, unitsSold: 30 })).toBe(false);
    expect(soldBesideRate({ ...sku, conversionPct: null, conversionSampledBase: 0 })).toBe(true);
    expect(soldBesideRate({ unitsSold: 0, conversionPct: null })).toBe(false);
    expect(soldBesideRate({ unitsSold: 3333, conversionPct: 33.3, conversionSampledBase: 10000 })).toBe(false);
  });

  it("sees even one unit that a rate leaves out", () => {
    // 4 of 20 is the rate; the fifth unit sold where nobody was recorded.
    const five = { unitsSold: 5, samplesCount: 20, conversionPct: 20, conversionSampledBase: 20 };
    expect(soldBesideRate(five)).toBe(true);
    expect(combinedProductConversion([five])).toBeNull();
    const own = { unitsSold: 4, conversionPct: 25, conversionSampledBase: 20 };
    expect(soldPartlyByProduct(own)).toBe(true);
  });

  it("never takes rounding for a unit left out", () => {
    for (let base = 1; base <= 400; base += 1) {
      for (let units = 1; units <= base; units += 7) {
        const sku = {
          unitsSold: units,
          conversionPct: Math.round((units / base) * 1000) / 10,
          conversionSampledBase: base,
        };
        expect([units, base, soldBesideRate(sku), soldPartlyByProduct(sku)]).toEqual([units, base, false, false]);
      }
    }
    // The server rounds a shared base to a whole count: 7 of 9.5 is sent as 10.
    const shared = { unitsSold: 7, conversionPct: 73.7, conversionSampledBase: 10 };
    expect(soldBesideRate(shared) || soldPartlyByProduct(shared)).toBe(false);
  });

  it("adds products up only when every product's units make its rate", () => {
    const a = { unitsSold: 30, samplesCount: 180, conversionPct: 20, conversionSampledBase: 150 };
    const b = { unitsSold: 25, samplesCount: 50, conversionPct: 50, conversionSampledBase: 50 };
    const quiet = { unitsSold: 0, samplesCount: 50, conversionPct: null, conversionSampledBase: 50 };
    // 55 of 200: what the rates divide by, not the 230 samples.
    expect(combinedProductConversion([a, b])).toBe(27.5);
    expect(combinedProductConversion([a, b, quiet])).toBe(22);
    // A product that sold where nobody was recorded leaves the total blank.
    const blank = { unitsSold: 200, samplesCount: 600, conversionPct: null, conversionSampledBase: 0 };
    expect(combinedProductConversion([a, b, blank])).toBeNull();
    expect(combinedProductConversion([a, { ...b, unitsSold: 40 }])).toBeNull();
    expect(combinedProductConversion([])).toBeNull();
    // An older saved buyer pack has no count of its own.
    expect(combinedProductConversion([{ unitsSold: 120, samplesCount: 400, conversionPct: 30 }])).toBe(30);
  });

  it("counts recaps in the singular and plural", () => {
    expect(approvedRecapsLabel(1)).toBe("1 approved recap");
    expect(approvedRecapsLabel(1070)).toBe("1,070 approved recaps");
  });

  it("never says people were asked", () => {
    expect(`${CONVERSION_TIP} ${PURCHASE_INTENT_TIP}`).not.toMatch(/asked/i);
  });
});
