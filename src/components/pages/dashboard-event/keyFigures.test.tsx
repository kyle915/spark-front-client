import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProgramStageSummary } from "@/components/charts/ProgramPerformanceStage";
import { createFlag } from "./flag";
import { KeyFigures } from "./KeyFigures";
import { summaryCardTiles } from "./programSummary";

const summary: ProgramStageSummary = {
  totalEvents: 412,
  stateCount: 9,
  totalSampled: 28140,
  sold: 5120,
  convPct: 21.4,
  avgPerEvent: 68,
  eventsOnly: false,
  sellingApplies: true,
  friendlyDates: "Nov 24 – Dec 23",
  startDate: "2026-11-24",
  endDate: "2026-12-23",
  copyBrief: async () => {},
  exportCsv: () => {},
};
// The server draws nothing until the tiles are out of sight, so read it as a browser would.
const draw = (given: ProgramStageSummary | null, away: boolean) => {
  const flag = createFlag();
  flag.set(away);
  return renderToStaticMarkup(
    <KeyFigures summary={given} tilesAway={{ ...flag, subscribe: flag.subscribe }} />,
  );
};

vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useSyncExternalStore: (_: unknown, get: () => unknown) => get() };
});

describe("the key figures in the bar", () => {
  it("are the headline figures, in the same words", () => {
    const html = draw(summary, true);
    for (const { label, value } of summaryCardTiles(summary)) {
      expect(html).toContain(`<dt>${label}</dt> <dd>${value}</dd>`);
    }
    expect(html).not.toContain("Sales channel");
  });

  it("name the channel when the figures are for one", () => {
    expect(draw({ ...summary, channelLabel: "Retail" }, true)).toContain("<dd>Retail</dd>");
  });

  it("stay away while the tiles are on screen, and while there is nothing to show", () => {
    expect(draw(summary, false)).toBe("");
    expect(draw(null, true)).toBe("");
    expect(draw({ ...summary, totalEvents: 0, totalSampled: 0, sold: 0, stateCount: 0 }, true)).toBe("");
  });
});

describe("a flag", () => {
  it("tells its followers only when it changes", () => {
    const flag = createFlag();
    const told = vi.fn();
    const stop = flag.subscribe(told);
    flag.set(false);
    expect(told).not.toHaveBeenCalled();
    flag.set(true);
    flag.set(true);
    expect(told).toHaveBeenCalledTimes(1);
    stop();
    flag.set(false);
    expect(told).toHaveBeenCalledTimes(1);
  });
});
