import { describe, expect, it } from "vitest";
import { packLinkUntil } from "./programReportHelpers";

const NOW = Date.parse("2026-12-23T18:00:00Z");

describe("packLinkUntil", () => {
  it("names the last day a buyer pack link works", () => {
    expect(packLinkUntil("2027-02-21T18:00:00+00:00", NOW)).toBe("Works until Feb 21, 2027");
  });

  it("says when a link has already stopped", () => {
    expect(packLinkUntil("2026-11-02T18:00:00+00:00", NOW)).toBe("Stopped working Nov 2, 2026");
  });

  it("shows nothing when the server sends no date", () => {
    expect(packLinkUntil(null, NOW)).toBeNull();
    expect(packLinkUntil("", NOW)).toBeNull();
  });
});
