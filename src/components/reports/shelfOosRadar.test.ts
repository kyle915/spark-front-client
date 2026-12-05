import { describe, expect, it } from "vitest";
import {
  buildBulkBuyerRestockDigest,
  buildBuyerRestockNote,
  buildShelfOosRadarItems,
} from "./shelfOosRadar";

describe("shelfOosRadar", () => {
  it("prioritizes out-of-stock doors ahead of low-shelf doors and pairs timestamped shelf photos + SKUs", () => {
    const items = buildShelfOosRadarItems(
      [
        {
          storeKey: "s-healthy",
          storeName: "Healthy Market",
          market: "Denver",
          stateCode: "CO",
          latestDate: "2026-12-03",
          latestRecapUuid: "u-ok",
          latestStatus: "on_shelf",
          notFoundVisits: 0,
          oosGapVisits: 0,
          latestFacings: 4,
          latestPrice: "3.99",
          stockoutSignal: "",
          skus: ["Classic 12oz"],
        },
        {
          storeKey: "s-low",
          storeName: "Kroger #55",
          market: "Dallas",
          stateCode: "TX",
          latestDate: "2026-12-04",
          latestRecapUuid: "u-low",
          latestStatus: "on_shelf",
          notFoundVisits: 0,
          oosGapVisits: 1,
          latestFacings: 1,
          latestPrice: "3.49",
          stockoutSignal: "Only 2 cans left on warm shelf",
          skus: ["Peach 12oz"],
        },
        {
          storeKey: "s-oos",
          storeName: "Whole Foods #101",
          market: "Austin",
          stateCode: "TX",
          latestDate: "2026-12-02",
          latestRecapUuid: "u-oos",
          latestStatus: "not_found",
          notFoundVisits: 1,
          oosGapVisits: 1,
          latestFacings: null,
          latestPrice: null,
          stockoutSignal: "Sold through weekend allocation",
          skus: ["Blood Orange 12oz", "Mango Lime 12oz"],
        },
      ],
      [
        {
          fileId: "f-1",
          photoUrl: "https://cdn.example/wf-oos.jpg",
          bucketName: "Shelf",
          storeKey: "s-oos",
          storeName: "Whole Foods #101",
          eventDate: "2026-12-02",
          recapUuid: "u-oos",
          productOnShelf: "no",
          outOfStockGap: "yes",
        },
      ],
    );

    expect(items.map((i) => i.storeKey)).toEqual(["s-oos", "s-low"]);
    expect(items[0]?.severity).toBe("out_of_stock");
    expect(items[0]?.photoUrl).toBe("https://cdn.example/wf-oos.jpg");

    const note = buildBuyerRestockNote(items[0]!, {
      brandName: "Torch THC",
      origin: "https://client.igniteproductions.co",
    });
    expect(note).toContain("Restock Alert — Torch THC at Whole Foods #101 (Austin, TX)");
    expect(note).toContain("SKUs: Blood Orange 12oz, Mango Lime 12oz");
    expect(note).toContain("Shelf photo: https://cdn.example/wf-oos.jpg");
    expect(note).toContain("https://client.igniteproductions.co/recap/view-custom/u-oos");

    const digest = buildBulkBuyerRestockDigest(items, { brandName: "Torch THC" });
    expect(digest).toContain("Torch THC · Shelf Restock Digest (1 out-of-stock, 1 low-shelf)");
  });
});
