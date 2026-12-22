import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { FieldReliabilityCardView, reliabilityFigure } from "./FieldReliabilityCard";
import { draftFromRateCard } from "@/components/pages/staffing/RateCardSheet";

const base = {
  days: 30,
  scheduledShifts: 50,
  checkedInShifts: 48,
  onTimeCheckIns: 41,
  demosDueRecap: 40,
  recapsWithinDay: 30,
  recapsMissing: 1,
};
const render = (patch: Partial<typeof base> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <FieldReliabilityCardView data={{ ...base, ...patch }} />
    </MemoryRouter>,
  );

describe("team reliability", () => {
  it("shows a count, not a percentage, when few shifts are behind it", () => {
    expect(reliabilityFigure(0, 0)).toBe("—");
    expect(reliabilityFigure(3, 4)).toBe("3 of 4");
    expect(reliabilityFigure(41, 48)).toBe("85%");
  });

  it("shows the base and what is missing", () => {
    const html = render();
    expect(html).toContain("41 of 48 check-ins");
    expect(html).toContain("2 never checked in");
    expect(html).toContain("1 recap never filed");
  });

  it("shows only recaps for a brand that uses walk-up check-in", () => {
    const html = render({ scheduledShifts: 0, checkedInShifts: 0, onTimeCheckIns: 0 });
    expect(html).toContain("30 of 40 demos");
    expect(html).not.toContain("Checked in on time");
  });

  it("is not drawn when nothing was measured", () => {
    expect(render({ scheduledShifts: 0, demosDueRecap: 0 })).toBe("");
  });
});

describe("rate card form", () => {
  it("starts empty for a brand with no rate card", () => {
    const draft = draftFromRateCard(null);
    expect(Object.values(draft).flat().join("")).toBe("");
  });
});
