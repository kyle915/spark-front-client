import { describe, expect, it } from "vitest";
import { pitchAsOfLabel } from "./pitchAsOf";

describe("pitchAsOfLabel", () => {
  it("names the day it was made and the dates it covers", () => {
    expect(
      pitchAsOfLabel({
        createdAt: "2026-12-21T18:00:00Z",
        periodStart: "2026-09-23",
        periodEnd: "2026-12-21",
      }),
    ).toBe(
      "Results as of Dec 21, 2026, for demos Sep 23, 2026 to Dec 21, 2026. These numbers do not change.",
    );
  });
  it("says nothing without a creation date", () => {
    expect(pitchAsOfLabel({ createdAt: null })).toBe("");
    expect(pitchAsOfLabel({ createdAt: "not a date" })).toBe("");
  });
});
