import { describe, expect, it } from "vitest";
import { isUnknownGroup } from "./unknownGroup";

describe("isUnknownGroup", () => {
  it("matches the unnamed bucket and nothing else", () => {
    for (const label of ["unknown", "Unknown", " Unknown market ", "", null]) {
      expect(isUnknownGroup(label)).toBe(true);
    }
    expect(isUnknownGroup("Unknowns Liquor")).toBe(false);
    expect(isUnknownGroup("Total Wine")).toBe(false);
  });
});
