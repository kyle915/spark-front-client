import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { WhatChangedDriversCard, type WhatChangedPayload } from "./ExecutiveInsightsStrip";
import { driverFacts, driverGroups, formatDriverDelta } from "./whatChangedDrivers";

const driver = (
  dimension: string,
  label: string,
  metric: string,
  priorValue: number,
  currentValue: number,
  shareOfChangePct: number | null = null,
) => ({
  dimension,
  key: label,
  label,
  metric,
  delta: currentValue - priorValue,
  priorValue,
  currentValue,
  direction: currentValue < priorValue ? "down" : "up",
  shareOfChangePct,
});

const DRIVERS = [
  driver("chain", "Corner Pantry", "sampled", 1000, 1400, 62.4),
  driver("sku", "Peach 12oz", "conversion", 20, 21.5, 34),
  driver("state", "Texas", "sampled", 900, 800, 12),
  driver("chain", "Harbor Foods", "conversion", 26.5, 25.5),
];

describe("what moved the results", () => {
  it("keeps people and points apart, each against its own largest change", () => {
    const groups = driverGroups(DRIVERS);
    expect(groups.map((g) => g.label)).toEqual(["Consumers sampled", "Conversion"]);
    expect(groups[0].rows.map((r) => [r.driver.label, r.barPct])).toEqual([
      ["Corner Pantry", 100],
      ["Texas", 25],
    ]);
    // 1.5 points is the most here. Beside 400 people it would not be seen.
    expect(groups[1].rows.map((r) => [r.driver.label, r.barPct])).toEqual([
      ["Peach 12oz", 100],
      ["Harbor Foods", 67],
    ]);
  });

  it("draws no group for a measure nothing moved", () => {
    expect(driverGroups([DRIVERS[1]]).map((g) => g.label)).toEqual(["Conversion"]);
    // Alone, a bar would only repeat the figure.
    expect(driverGroups([DRIVERS[1]])[0].rows[0].barPct).toBeNull();
    expect(driverGroups([])).toEqual([]);
  });

  it("says what it was, what it is, and how much of the change it made", () => {
    expect(driverFacts(DRIVERS[0])).toBe("Retailer · 1,000 to 1,400 · 62% of change");
    expect(driverFacts(DRIVERS[1])).toBe("Product · 20.0% to 21.5% · 34% of change");
    // No share came from the server, so none is printed.
    expect(driverFacts(DRIVERS[3])).toBe("Retailer · 26.5% to 25.5%");
  });
});

describe("a rise and a fall", () => {
  it("writes a fall with a real minus sign, in the figure and in the share", () => {
    expect(formatDriverDelta(DRIVERS[0])).toBe("+400 sampled");
    expect(formatDriverDelta(DRIVERS[2])).toBe("\u2212100 sampled");
    expect(formatDriverDelta(DRIVERS[3])).toBe("\u22121.0 pts");
    expect(driverFacts(driver("state", "Texas", "sampled", 1902, 1500, -21.2))).toBe(
      "State · 1,902 to 1,500 · \u221221% of change",
    );
  });
});

describe("the card", () => {
  const payload: WhatChangedPayload = {
    text: "Sampling rose against the prior 30 days.",
    conversionDeltaPts: 1.2,
    drivers: DRIVERS,
  };
  const draw = (props: Partial<React.ComponentProps<typeof WhatChangedDriversCard>> = {}) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <WhatChangedDriversCard whatChanged={payload} {...props} />
      </MemoryRouter>,
    );

  it("prints on the page what used to need a pointer", () => {
    const html = draw();
    expect(html).toContain("Retailer · 1,000 to 1,400 · 62% of change");
    expect(html).toContain("+400 sampled");
    expect(html).toContain("+1.5 pts");
    expect(html).not.toMatch(/truncate|line-clamp/);
  });

  it("does not draw a fall like a rise, and says once what the share means", () => {
    const row = (html: string, name: string) =>
      html.split('data-testid="what-changed-driver-chip"').find((part) => part.includes(name)) ?? "";
    const html = draw({ beside: true });
    expect(row(html, "Corner Pantry")).toContain("--spark-better");
    expect(row(html, "Corner Pantry")).not.toContain("data-fell");
    expect(row(html, "Texas")).not.toContain("--spark-better");
    expect(row(html, "Texas")).toContain("data-fell");
    expect(html.match(/How the shares are counted/g)).toHaveLength(1);
    // Nothing to explain where the server sent no share.
    const none = { ...payload, drivers: [DRIVERS[3]] };
    expect(draw({ beside: true, whatChanged: none })).not.toContain("How the shares are counted");
  });

  it("is plain beside the chart: no card, a smaller heading, the sentence first", () => {
    const html = draw({ beside: true });
    expect(html).toContain("data-beside");
    expect(html).not.toContain("spark-card");
    expect(html).toContain("spark-section-subtitle");
    expect(html.indexOf("Sampling rose")).toBeLessThan(html.indexOf("Consumers sampled"));
    expect(html).not.toContain("All channels");
  });

  it("says so when the results show one channel and this covers them all", () => {
    expect(draw({ beside: true, allChannelsNote: true })).toContain("All channels");
  });

  it("only makes a button of a row that leads somewhere", () => {
    const html = draw({ beside: true });
    // One row, and the note on the shares.
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Click to inspect Peach 12oz");
  });
});
