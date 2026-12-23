import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FieldEfficiencySection from "./FieldEfficiencySection";

const fold = vi.hoisted(() => ({ text: undefined as string | null | undefined, answer: {} }));

vi.mock("react-relay/hooks", async (original) => ({
  ...(await original<typeof import("react-relay/hooks")>()),
  useLazyLoadQuery: () => fold.answer,
}));
vi.mock("@/shared/foldOnPhone", async (original) => ({
  ...(await original<typeof import("@/shared/foldOnPhone")>()),
  useFoldNumber: (text: string | null | undefined) => {
    fold.text = text;
  },
}));

const row = (label: string, over = {}) => ({
  label,
  recaps: 28,
  sampled: 1297,
  sold: 176,
  hours: 0,
  samplesPerHour: null,
  unitsPerHour: null,
  conversionSold: 150,
  conversionBase: 1100,
  conversionPct: 13.6,
  avgUnitsPerVisit: 6.3,
  avgConsumersPerVisit: 46.3,
  ...over,
});

const render = (over = {}) => {
  fold.answer = {
    tenantFieldEfficiency: {
      headline: "",
      total: row("All activations", over),
      byWeekday: [row("Sat", over)],
      byDaypart: [],
      topStores: [],
      heatmap: [],
      retailers: [],
      recapsWithoutHours: 0,
      ratesHeld: 0,
    },
  };
  return renderToStaticMarkup(
    <MemoryRouter>
      <FieldEfficiencySection tenantId="t1" startDate="2026-11-01" endDate="2026-11-30" />
    </MemoryRouter>,
  );
};

describe("what works best", () => {
  beforeEach(() => {
    fold.text = undefined;
  });

  it("counts conversion the way the results above do", () => {
    const html = render();
    expect(html).toContain("13.6%");
    expect(html).toContain("150 sold of 1,100 counted for conversion");
    expect(html).not.toContain("Overall conversion");
    expect(html).toContain("Conversion counts retail and on-premise recaps only");
    expect(html).not.toContain("everyone sampled");
  });

  it("does not show a second conversion in the section's title on a phone", () => {
    render();
    expect(fold.text).toBe("6.3 units sold per activation");
    render({ hours: 100, samplesPerHour: 13, unitsPerHour: 1.8 });
    expect(fold.text).toContain("samples per staffed hour");
  });
});
