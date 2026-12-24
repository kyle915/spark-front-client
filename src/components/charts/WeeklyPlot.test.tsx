import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  isAdmin: false,
  notes: [] as Array<{ id: string; date: string; kind: string; text: string }>,
}));
vi.mock("@/hooks/useSparkRole", () => {
  const useSparkRole = () => ({ isAdmin: hoisted.isAdmin, isClient: !hoisted.isAdmin });
  return { default: useSparkRole, useSparkRole };
});
vi.mock("./chartNotes", async (original) => ({
  ...(await original<typeof import("./chartNotes")>()),
  useChartNotes: () => ({ notes: hoisted.notes, reload: () => {}, error: null }),
}));

import { WeeklyPlot, type WeeklyPlotProps } from "./WeeklyPlot";

const week = (weekStart: string, consumers: number, events: number) => ({
  weekStart,
  consumers,
  recaps: events,
  events,
  approvedRecaps: events,
  approvedEvents: events,
});
// Four full weeks in the past: 12 demos, then 6, with the same people per demo.
const WEEKS = [
  week("2026-08-03", 480, 12),
  week("2026-08-10", 480, 12),
  week("2026-08-17", 240, 6),
  week("2026-08-24", 240, 6),
];
const SALES = [
  { weekStart: "2026-08-03", sold: 90, base: 400, recaps: 10, events: 10, pct: 22.5 },
  { weekStart: "2026-08-10", sold: 0, base: 0, recaps: 0, events: 0, pct: null },
  { weekStart: "2026-08-17", sold: 60, base: 200, recaps: 6, events: 6, pct: 30 },
  { weekStart: "2026-08-24", sold: 50, base: 200, recaps: 6, events: 6, pct: 25 },
];

const render = (props: Partial<WeeklyPlotProps> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <WeeklyPlot
        tenantId="t1"
        startDate="2026-08-03"
        endDate="2026-08-30"
        breakdown={{ byWeek: WEEKS }}
        salesWeeks={SALES}
        metric="sampled"
        {...props}
      />
    </MemoryRouter>,
  );
const line = (html: string) =>
  html.match(/data-testid="chart-note-line"[^>]*>(.*?)<\/div>/s)?.[1] ?? "";

describe("weekly chart", () => {
  beforeEach(() => {
    hoisted.isAdmin = false;
    hoisted.notes = [];
  });

  it.each([true, false])("says fewer demos plainly, with no warning colour (staff: %s)", (isAdmin) => {
    hoisted.isAdmin = isAdmin;
    const html = render();
    expect(html).toContain(
      "Last 2 full weeks: 12 demos with approved recaps, 24 in the 2 before. People sampled per demo held steady (40, was 40).",
    );
    expect(html).not.toMatch(/spark-orange|spark-red|#c2410c|lately|Down \d/i);
  });

  it("reads as months over a long range, and leaves out a prior month it only partly covers", () => {
    const months = ["2026-03-01", "2026-04-01", "2026-05-01"].map((m, i) => week(m, 300 + i * 100, 5));
    const before = ["2025-12-01", "2026-01-01", "2026-02-01"].map((m) => week(m, 250, 5));
    const html = render({
      unit: "month",
      startDate: "2026-03-01",
      endDate: "2026-05-31",
      breakdown: { byWeek: months },
      priorBreakdown: { byWeek: before },
      priorDates: { startDate: "2025-12-05", endDate: "2026-02-28" },
      initialHoveredIndex: 0,
    });
    expect(html).toContain("Consumers sampled per month");
    expect(html).toContain("Only part of it is in the prior dates");
    expect(html).toContain("Highest month: May 2026 (500). Average full month: 400.");
    expect(html).not.toMatch(/\bweeks?\b(?!-)/i);
  });

  it("leaves out a prior week it only partly covers, so two days are never set against seven", () => {
    const before = ["2026-07-06", "2026-07-13", "2026-07-20", "2026-07-27"].map((w) =>
      week(w, 77, 3),
    );
    const prior = {
      priorBreakdown: { byWeek: before },
      priorDates: { startDate: "2026-07-11", endDate: "2026-08-02" },
    };
    const labels = [...render(prior).matchAll(/aria-label="(Week of Aug[^"]*)"/g)].map((m) => m[1]);
    expect(labels).toHaveLength(4);
    expect(labels[0]).toContain(
      "Prior period, week of Jul 6: Only part of this week is in the prior dates",
    );
    expect(labels[1]).toContain("Prior period, week of Jul 13: 77");
  });

  it("keeps to one line under the chart", () => {
    // A part week and a slowing program both have something to say.
    const both = {
      startDate: "2026-07-30",
      breakdown: { byWeek: [week("2026-07-27", 200, 5), ...WEEKS] },
    };
    const html = line(render(both));
    expect(html.match(/<p/g)).toHaveLength(1);
    expect(html).toContain("Last 2 full weeks");
    expect(html).not.toContain("Striped bars");
    const noted = line(render({ ...both, note: "No units recorded since Aug 10." }));
    expect(noted.match(/<p/g)).toHaveLength(1);
    expect(noted).toContain("No units recorded since Aug 10.");
  });

  it("explains striped bars when there is nothing else to say", () => {
    const steady = {
      hideAskAboutChart: true,
      breakdown: { byWeek: WEEKS.map((w) => week(w.weekStart, 480, 12)) },
    };
    expect(line(render(steady))).toBe("");
    expect(line(render({ ...steady, startDate: "2026-08-05" }))).toContain(
      "Striped bars cover part of a week.",
    );
  });

  it("says on the page what the dots under the weeks mark, when there are too many to name", () => {
    const starts = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
    const nine = render({
      startDate: "2026-10-05",
      endDate: "2026-12-06",
      breakdown: { byWeek: starts.map((start) => week(start, 480, 12)) },
    });
    expect(nine).toContain("Dots mark: Thanksgiving, Nov 26");
    expect(render()).not.toContain("Dots mark");
  });

  it("names a holiday under its week when there are few, so no dot needs explaining", () => {
    const one = { startDate: "2026-11-23", endDate: "2026-11-29", breakdown: { byWeek: [week("2026-11-23", 480, 12)] } };
    const html = render(one);
    expect(html).not.toContain("Dots mark");
    // The canvas prints the name (axisLabels); the week's own label still says the day.
    expect(html).toContain("Thanksgiving, Nov 26");
    // A note somebody wrote has no room under the bar, so it keeps its dot.
    hoisted.notes = [{ id: "n1", date: "2026-11-24", kind: "note", text: "New display went up" }];
    const noted = render(one);
    expect(noted).toMatch(/Dots mark: [^<]*New display went up/);
    expect(noted).not.toMatch(/Dots mark: [^<]*Thanksgiving/);
  });

  it("keeps what a reader hears and what the table holds the same, bars or line", () => {
    const starts = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 4, 4 + i * 7));
      return d.toISOString().slice(0, 10);
    });
    const earlier = starts.map((start) => {
      const d = new Date(`${start}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 98);
      return week(d.toISOString().slice(0, 10), 100, 4);
    });
    for (const n of [4, 8, 13, 14]) {
      const html = render({
        startDate: starts[0],
        endDate: "2026-08-09",
        breakdown: { byWeek: starts.slice(0, n).map((start) => week(start, 480, 12)) },
        priorBreakdown: { byWeek: earlier.slice(0, n) },
      });
      const heard = [...html.matchAll(/aria-label="(Week of [^"]*)"/g)].map((m) => m[1]);
      expect(heard).toHaveLength(n);
      for (const text of heard) {
        expect(text).toContain("480 sampled");
        expect(text).toMatch(/Prior period, week of \w+ \d+: 100/);
      }
      expect(html.includes("border-dashed")).toBe(n > 13);
    }
  });

  it("gives clients a visible way to the notes, and no way to write one", () => {
    hoisted.notes = [
      { id: "1", date: "2026-08-12", kind: "other", text: "Extra weekend team" },
      { id: "2", date: "2026-08-19", kind: "other", text: "New shelf price" },
    ];
    const html = render({ hideAskAboutChart: true });
    expect(line(html)).toContain("2 notes on this chart");
    expect(html).not.toContain("Add a note");
    expect(html).not.toContain("Ask about this chart");
  });

  it("reads out a week with no units as not recorded, never as 0 sold", () => {
    const html = render({ metric: "sold", initialHoveredIndex: 1 });
    expect(html).toContain("Week of Aug 10. No units recorded");
    expect(html).not.toMatch(/\b0 sold\b|Units sold 0\b/);
    expect(html).not.toContain("NaN");
  });

  it("gives every week a button to reach by keyboard, one of them by Tab", () => {
    const layer = render().match(/data-testid="week-focus-layer".*?<\/div>/s)?.[0] ?? "";
    expect(layer.match(/<button/g)).toHaveLength(4);
    expect(layer.match(/tabindex="0"/g)).toHaveLength(1);
    expect(layer).toContain("Week of Aug 24. 240 sampled. 6 demos, 40 per demo");
  });

  it("names the average in the legend only when it is asked for", () => {
    expect(render()).toContain("Average full week 360");
    expect(render({ showBenchmark: false })).not.toContain("Average full week");
  });
});
