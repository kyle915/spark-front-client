import { describe, expect, it } from "vitest";
import {
  matchWaveTargetStores,
  parseAiWaveParams,
  stripAiWaveSearchParams,
} from "./aiWaveParams";

describe("aiWaveParams", () => {
  it("returns null unless wave=1 and at least one store identifier is present", () => {
    expect(parseAiWaveParams(new URLSearchParams("state=TX"))).toBeNull();
    expect(parseAiWaveParams(new URLSearchParams("wave=1"))).toBeNull();
  });

  it("parses request and recap-derived store keys, fallback names, window dates, weekdays, and hours", () => {
    const params = new URLSearchParams(
      "wave=1&waveStores=s101,e205,badKey&waveNames=HEB+Mueller|Sprouts+Sunset&waveStart=2026-12-01&waveEnd=2026-12-31&waveDays=5,6,0&waveHours=11:00-15:00&state=TX",
    );
    const parsed = parseAiWaveParams(params);
    expect(parsed).toEqual({
      storeKeys: ["s101", "e205"],
      storeNames: ["HEB Mueller", "Sprouts Sunset"],
      windowStart: "2026-12-01",
      windowEnd: "2026-12-31",
      weekdays: [0, 5, 6],
      startTime: "11:00",
      endTime: "15:00",
    });

    const stripped = stripAiWaveSearchParams(params);
    expect(stripped.get("wave")).toBeNull();
    expect(stripped.get("waveStores")).toBeNull();
    expect(stripped.get("state")).toBe("TX");
  });

  it("matches stores by key first (including e<pk> recap keys) and falls back to case-insensitive store name", () => {
    const roster = [
      { key: "s101", name: "HEB Mueller", address: "1801 E 51st St", state: "TX" },
      { key: "e205", name: "New Seasons Slabtown", address: "2170 NW Raleigh St", state: "OR" },
      { key: "s300", name: "Other Store", address: "100 Main St", state: "TX" },
    ];
    const matched = matchWaveTargetStores(
      {
        storeKeys: ["s101", "e205", "s999"],
        storeNames: ["HEB Mueller"],
      },
      roster,
    );
    expect(matched.map((s) => s.key)).toEqual(["s101", "e205"]);
  });
});
