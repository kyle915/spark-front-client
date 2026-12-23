import { describe, expect, it } from "vitest";
import { percentChange } from "@/lib/periodDelta";
import { formatStageExecutiveBrief } from "./programPerformanceHelpers";

const base = {
  sectionTitle: "Last quarter",
  friendlyDates: "Jul 1 to Sep 30, 2026",
  channelLabel: "All channels",
  activeKpiLabel: "Consumers sampled",
  totalSampled: 1290,
  sold: 492,
  convPct: 38.1,
  convBase: 1290,
  totalEvents: 24,
  countedEvents: 22,
  avgPerEvent: 59,
};
const priorLabel = "April to June 2026";
const counts = { currentCount: 24, previousCount: 20, priorLabel };

describe("the summary copied from the dashboard", () => {
  it("says how each figure moved, in the words of the tile", () => {
    const sold = percentChange({ current: 492, previous: 380, ...counts });
    const brief = formatStageExecutiveBrief({ ...base, changes: { sold } });
    expect(sold.text).not.toBe("");
    const said = sold.explanation.charAt(0).toLowerCase() + sold.explanation.slice(1);
    expect(brief).toContain(`Units sold: 492 (${said})`);
    expect(brief).toContain("Avg / event: 59 (across 22 events with a count)");
  });

  it("adds nothing where the tile shows no change", () => {
    const sold = percentChange({ current: 492, previous: 3, ...counts, previousCount: 1 });
    expect(sold.text).toBe("");
    const brief = formatStageExecutiveBrief({ ...base, changes: { sold } });
    expect(brief.split("\n")).toContain("Units sold: 492");
  });

  it("does not mention which tab was open", () => {
    expect(formatStageExecutiveBrief(base)).not.toContain("Active view");
  });
});
