import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  niceCeiling,
  rankableStores,
  StoreConversionScatter,
  type StoreConversionPoint,
} from "./StoreConversionScatter";

const store = (
  storeKey: string,
  conversionPct: number | null,
  bucket = "scale_rebook",
): StoreConversionPoint => ({
  storeKey,
  storeName: storeKey,
  state: "TX",
  consumersSampled: 80,
  unitsSold: 20,
  conversionBase: 80,
  conversionPct,
  bucket,
});

describe("StoreConversionScatter", () => {
  it("leaves out stores without enough samples", () => {
    const rows = [store("a", 25), store("lucky", 100, "needs_data"), store("b", null)];
    expect(rankableStores(rows).map((r) => r.storeKey)).toEqual(["a"]);
  });

  it("draws nothing until there are four stores to compare", () => {
    const rows = [store("a", 10), store("b", 20), store("c", 30)];
    const html = (r: StoreConversionPoint[]) =>
      renderToStaticMarkup(<StoreConversionScatter rows={r} median={20} />);
    expect(html(rows)).toBe("");
    const drawn = html([...rows, store("d", 40)]);
    expect(drawn.match(/role="button"/g)).toHaveLength(4);
    expect(drawn).toContain("Median 20.0%");
  });

  it("ends axes on round numbers", () => {
    expect([0, 7, 43, 180, 210].map(niceCeiling)).toEqual([1, 10, 50, 200, 250]);
  });
});
