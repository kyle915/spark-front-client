import { describe, expect, it } from "vitest";
import {
  buildBookRemainingUrl,
  computePacingMetrics,
  formatPacingPeriodLabel,
  pickActivePacingPlan,
  resolvePacingPeriodLabel,
} from "./programPacingHelpers";

describe("programPacingHelpers (R8)", () => {
  it("computes completed, scheduled, remaining, and 85% milestone accurately", () => {
    const m = computePacingMetrics({
      completed: 74,
      scheduled: 18,
      target: 100,
      remaining: 8,
      pacePct: 74,
    });
    expect(m.hasTarget).toBe(true);
    expect(m.safeCompleted).toBe(74);
    expect(m.safeScheduled).toBe(18);
    expect(m.effectiveRemaining).toBe(8);
    expect(m.committed).toBe(92);
    expect(m.completedBarPct).toBe(74);
    expect(m.scheduledBarPct).toBe(18);
    expect(m.hit85Milestone).toBe(true);
  });

  it("clamps bar widths when completed + scheduled exceeds target and handles 0 remaining", () => {
    const over = computePacingMetrics({
      completed: 80,
      scheduled: 35,
      target: 100,
      remaining: null,
      pacePct: 80,
    });
    expect(over.effectiveRemaining).toBe(0);
    expect(over.completedBarPct).toBe(80);
    expect(over.scheduledBarPct).toBe(20);
    expect(over.hit85Milestone).toBe(true);
  });

  it("returns hasTarget=false when target is null or non-positive", () => {
    expect(
      computePacingMetrics({
        completed: 10,
        scheduled: 5,
        target: null,
        remaining: null,
        pacePct: null,
      }).hasTarget,
    ).toBe(false);

    expect(
      computePacingMetrics({
        completed: 10,
        scheduled: 5,
        target: 0,
        remaining: 0,
        pacePct: 0,
      }).hasTarget,
    ).toBe(false);
  });

  it("picks active targeted plan, formats period label, and builds Account Map wave URL", () => {
    const plans = [
      {
        id: "p1",
        uuid: "u1",
        name: "Q3 Summer",
        startDate: "2026-07-01",
        endDate: "2026-09-30",
        targetCount: 50,
      },
      {
        id: "p2",
        uuid: "u2",
        name: "Q4 Retail Wave",
        startDate: "2026-10-01",
        endDate: "2026-12-31",
        targetCount: 100,
      },
    ];
    const picked = pickActivePacingPlan(plans, "2026-11-29");
    expect(picked?.id).toBe("p2");

    expect(
      formatPacingPeriodLabel(
        { planName: "Q4 Retail Wave", startDate: "2026-10-01", endDate: "2026-12-31" },
        picked,
      ),
    ).toBe("Q4 Retail Wave · Oct 1 – Dec 31");

    expect(buildBookRemainingUrl(8)).toBe("/account-map?planWave=1&count=8");
    expect(buildBookRemainingUrl(0)).toBe("/account-map?planWave=1&count=1");
  });

  it("renders All active targets instead of a single activePlan name when multiple targeted plans exist and none is selected", () => {
    const picked = {
      id: "p2",
      uuid: "u2",
      name: "Q4 Retail Wave",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      targetCount: 100,
    };
    expect(
      resolvePacingPeriodLabel({
        pacing: { planName: null, startDate: null, endDate: null },
        activePlan: picked,
        targetedPlanCount: 2,
        selectedPlanId: "",
      }),
    ).toBe("All active targets");

    expect(
      resolvePacingPeriodLabel({
        pacing: { planName: null, startDate: "2026-10-01", endDate: "2026-12-31" },
        activePlan: picked,
        targetedPlanCount: 2,
        selectedPlanId: "p2",
      }),
    ).toBe("Q4 Retail Wave · Oct 1 – Dec 31");
  });
});
