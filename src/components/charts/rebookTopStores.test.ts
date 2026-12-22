import { describe, expect, it } from "vitest";
import { buildRebookWaveHref, storeKeysByLabel } from "./rebookTopStores";

const win = { startDate: "2027-01-01", endDate: "2027-01-31", monthLabel: "January 2027" };

describe("rebooking exact stores", () => {
  it("sends the key for a known location and the name only when there is none", () => {
    const keys = storeKeysByLabel([
      { label: "Total Wine — Omaha, NE", storeKey: "s12" },
      { label: "Corner Shop", storeKey: "corner shop|TX" },
    ]);
    expect(keys).toEqual({ "Total Wine — Omaha, NE": "s12" });
    const qs = new URLSearchParams(
      buildRebookWaveHref(["Total Wine — Omaha, NE", "Corner Shop"], win, keys).split("?")[1],
    );
    expect(qs.get("waveStores")).toBe("s12");
    expect(qs.get("waveNames")).toBe("Corner Shop");
  });
});
