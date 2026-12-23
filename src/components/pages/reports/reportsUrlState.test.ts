import { describe, expect, it } from "vitest";
import { buildReportsRange } from "./sparkReportsHelpers";
import { buildReportsUrlParams, parseReportsUrlParams } from "./reportsUrlState";

describe("report addresses with exact dates", () => {
  it("opens on two dates even when the address names no range", () => {
    expect(parseReportsUrlParams("chain=Greenway&from=2026-07-01&to=2026-09-30")).toMatchObject({
      range: "custom",
      from: "2026-07-01",
      to: "2026-09-30",
    });
  });

  it("keeps a range the address does name", () => {
    expect(parseReportsUrlParams("range=30&from=2026-07-01&to=2026-09-30").range).toBe("30");
    expect(parseReportsUrlParams("from=2026-07-01").range).toBeUndefined();
  });

  it("names a custom range by its dates", () => {
    expect(buildReportsRange("custom", "2026-07-01", "2026-09-30").label).toBe(
      "Jul 1, 2026 to Sep 30, 2026",
    );
  });

  it("reads back what the page writes", () => {
    const params = buildReportsUrlParams({
      range: "custom",
      from: "2026-07-01",
      to: "2026-09-30",
      comparePrior: false,
      photos: "best",
      chain: "",
      stateCode: "",
    });
    expect(parseReportsUrlParams(params.toString())).toMatchObject({
      range: "custom",
      from: "2026-07-01",
      to: "2026-09-30",
    });
  });
});
