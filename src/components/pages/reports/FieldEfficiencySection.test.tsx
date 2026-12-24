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

  it("counts the rows in words behind the info button, and still prints them on paper", () => {
    const html = render({ hours: 100, samplesPerHour: 13, unitsPerHour: 1.8 });
    const shown = html.replace(/<span class="spark-section-note hidden print:block[^>]*>[^<]*<\/span>/g, "");
    expect(shown.replace(/<[^>]+>/g, "")).not.toContain("Hours are clocked ambassador time");
    expect(shown).toMatch(/aria-label="How these are counted: [^"]*Hours are clocked ambassador time/);
    expect(html).toMatch(/hidden print:block[^>]*>[^<]*Hours are clocked ambassador time/);
    // The two rates have a heading of their own.
    expect(html.indexOf("Per staffed hour")).toBeLessThan(html.indexOf("Samples per staffed hour"));
  });

  it("on the dashboard gives the answer first, with the full tables behind one control", () => {
    const hourly = { hours: 100, samplesPerHour: 13 };
    fold.answer = {
      tenantFieldEfficiency: {
        // The server's own sentence may be about samples; the page's is about its answers. Both show.
        headline: "Sundays sampled the most people per hour.",
        total: row("All activations", { ...hourly, unitsPerHour: 1.8 }),
        byWeekday: [
          row("Sat", { ...hourly, unitsPerHour: 2.4 }),
          row("Sun", { ...hourly, unitsPerHour: 1.2 }),
        ],
        byDaypart: [
          row("Midday", { ...hourly, unitsPerHour: 1.8 }),
          row("Evening", { ...hourly, unitsPerHour: 1.8 }),
        ],
        topStores: [],
        heatmap: [],
        retailers: [],
        recapsWithoutHours: 0,
        ratesHeld: 0,
      },
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <FieldEfficiencySection tenantId="t1" startDate="2026-11-01" endDate="2026-11-30" />
      </MemoryRouter>,
    );
    const at = (words: string) => {
      const i = html.indexOf(words);
      expect(i, words).toBeGreaterThan(-1);
      return i;
    };
    expect(at("Saturday")).toBeLessThan(at("Show the full tables by day, time and store"));
    expect(at("Show the full tables by day, time and store")).toBeLessThan(at("By day of week"));
    expect(html).toMatch(/aria-expanded="false" aria-controls="best-times-tables"/);
    expect(html).toMatch(/id="best-times-tables" class="hidden print:block"/);
    // Two times of day read the same, so neither is called the best.
    expect(html).not.toContain("Best time of day");
    // The answers' own sentence leads, and the server's stands under it, word for word.
    expect(at("Saturdays sell the most per hour")).toBeLessThan(
      at("Sundays sampled the most people per hour."),
    );
  });
});
