import { describe, expect, it } from "vitest";
import { shelfLevelLabel } from "@/components/pages/reports/shelfVoiceHelpers";
import { readingLines } from "@/recap/shelfReading";

describe("Track E OpenAI frontend helpers", () => {
  it("formats visual shelf placement levels cleanly", () => {
    expect(shelfLevelLabel("eye_level")).toBe("Eye level");
    expect(shelfLevelLabel("endcap")).toBe("Endcap");
    expect(shelfLevelLabel("cooler")).toBe("Cooler");
    expect(shelfLevelLabel("top")).toBe("Top shelf");
    expect(shelfLevelLabel("mid")).toBe("Mid shelf");
    expect(shelfLevelLabel("bottom")).toBe("Bottom shelf");
    expect(shelfLevelLabel("unclear")).toBe("");
    expect(shelfLevelLabel(null)).toBe("");
  });

  it("keeps readingLines backward-compatible when telemetry is empty and includes placement + adjacent brands when present", () => {
    const base = readingLines({
      productOnShelf: "yes",
      facings: 4,
      priceTagVisible: "yes",
      price: "3.49",
      outOfStockGap: "no",
    });
    expect(base).toHaveLength(3);

    const enriched = readingLines({
      productOnShelf: "yes",
      facings: 6,
      priceTagVisible: "yes",
      price: "2.99",
      outOfStockGap: "no",
      shelfLevel: "eye_level",
      adjacentCompetitors: ["Topo Chico", "Spindrift"],
    });
    expect(enriched).toHaveLength(5);
    expect(enriched[3]).toEqual({ label: "Shelf placement", value: "Eye level" });
    expect(enriched[4]).toEqual({ label: "Adjacent brands", value: "Topo Chico, Spindrift" });
  });
});
