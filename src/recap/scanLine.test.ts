import { describe, expect, it } from "vitest";
import { scanRecapLine } from "./scanLine";

describe("scanRecapLine", () => {
  it("is one line: who, activation, date, status, engagements", () => {
    expect(
      scanRecapLine({
        who: "Dane Burman",
        activation: "Seeding",
        date: "Nov 21, 2026",
        status: "Needs review",
        engagements: 50,
      }),
    ).toBe("Dane Burman · Seeding · Nov 21, 2026 · Needs review · 50 engagements");
  });

  it("keeps the line when a name or a count is missing", () => {
    expect(
      scanRecapLine({
        who: "  ",
        activation: "",
        date: "",
        status: "Approved",
        engagements: null,
      }),
    ).toBe("Unattributed · Activation · No date · Approved · — engagements");
  });

  it("uses the singular when there is one engagement", () => {
    expect(
      scanRecapLine({
        who: "Ada",
        activation: "Retail",
        date: "Nov 1, 2026",
        status: "Approved",
        engagements: 1,
      }),
    ).toContain("1 engagement");
  });

  it("adds units sold when there are any on file", () => {
    const line = scanRecapLine({
      who: "Ada",
      activation: "Retail",
      date: "Nov 1, 2026",
      status: "Approved",
      engagements: 1200,
      sold: 3,
    });
    expect(line).toMatch(/1,200 engagements · 3 sold$/);
  });
});
