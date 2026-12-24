import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FusedKpiHeaderBand } from "./FusedKpiHeaderBand";
import {
  fusedKpiCellBorderClass,
  fusedKpiGridClass,
  fusedKpiLeadCellClass,
  fusedKpiLeadGridClass,
  type FusedKpiTabItem,
} from "./fusedKpiTabs";

const tiles = (n: number): FusedKpiTabItem[] =>
  Array.from({ length: n }, (_, i) => ({ key: `t${i}`, label: `Label ${i}`, figure: `Figure ${i}` }));

const band = (items: FusedKpiTabItem[], lead: boolean, activeKey = "t0") =>
  renderToStaticMarkup(
    <FusedKpiHeaderBand items={items} activeKey={activeKey} onSelect={() => {}} lead={lead} />,
  );
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the band with one big first figure", () => {
  it("keeps every tile, in the same order and with the same words", () => {
    for (const n of [2, 4, 5]) expect(words(band(tiles(n), true))).toBe(words(band(tiles(n), false)));
  });

  it("makes only the first figure big", () => {
    const html = band(tiles(4), true);
    expect(html.match(/data-kpi-figure="lead"/g)).toHaveLength(1);
    expect(html.match(/data-kpi-figure="rest"/g)).toHaveLength(3);
    expect(html.match(/sm:text-\[44px\]/g)).toHaveLength(1);
    expect(html.match(/sm:text-\[28px\]/g)).toHaveLength(3);
    expect(html.indexOf('data-kpi-figure="lead"')).toBeLessThan(html.indexOf("Figure 0"));
    expect(html.indexOf("Figure 0")).toBeLessThan(html.indexOf('data-kpi-figure="rest"'));
  });

  it("gives the first tile its own row until the wide layout, and leaves no gap in the last row", () => {
    expect(fusedKpiLeadGridClass(4)).toContain("lg:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]");
    expect(fusedKpiLeadGridClass(5)).toContain("lg:grid-cols-[minmax(0,1.7fr)_repeat(4,minmax(0,1fr))]");
    // Phone: two columns.
    for (const n of [2, 3, 4, 5]) {
      const cells = Array.from({ length: n }, (_, i) =>
        /(?:^| )col-span-2(?: |$)/.test(fusedKpiLeadCellClass(i, n)) ? 2 : 1,
      );
      expect(cells[0]).toBe(2);
      expect(cells.reduce((a, b) => a + b, 0) % 2).toBe(0);
    }
  });

  it("marks the selected tile with the signal bar, once", () => {
    expect(band(tiles(4), true, "t2").match(/var\(--spark-signal\)/g)).toHaveLength(1);
    expect(band(tiles(4), false)).not.toContain("--spark-signal");
  });

  it("prints the earlier value beside the change, and nothing when there is none", () => {
    const [first, second] = tiles(2);
    const delta = { direction: "up" as const, label: "+24%", explanation: "Up 24% from 1,204" };
    const html = band(
      [
        { ...first, delta: { ...delta, previousText: "1,204" } },
        { ...second, delta },
      ],
      true,
    );
    expect(html.match(/data-kpi-from/g)).toHaveLength(1);
    // Screen readers already hear the whole sentence.
    expect(html).toMatch(/<span aria-hidden="true" data-kpi-from="true"[^>]*>from 1,204<\/span>/);
  });
});

it("leaves the band as it was for every other page", () => {
  const html = band(tiles(5), false);
  expect(html).toContain(fusedKpiGridClass(5));
  expect(html).toContain(fusedKpiCellBorderClass(4, 5));
  expect(html).toContain("text-xl sm:text-2xl");
  expect(html).not.toContain("44px");
});
