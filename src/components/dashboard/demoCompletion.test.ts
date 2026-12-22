import { describe, expect, it } from "vitest";
import { clientWaitLabel, completionSteps } from "./demoCompletion";

const base = { days: 30, clientWaitHours: 20, clientWaitDemos: 2 };

describe("completionSteps", () => {
  it("names what dropped off at each step", () => {
    const steps = completionSteps({ ...base, booked: 10, worked: 9, filed: 7, approved: 7 });
    expect(steps.map((s) => [s.count, s.lost])).toEqual([
      [10, null],
      [9, "1 demo with no check-in or recap"],
      [7, "2 demos still owe a recap"],
      [7, null],
    ]);
  });
});

describe("clientWaitLabel", () => {
  it("reads as a person would say it", () => {
    expect([null, 0.4, 1, 20.4, 48, 60].map(clientWaitLabel)).toEqual([
      null,
      "under an hour",
      "1 hour",
      "20 hours",
      "2 days",
      "2.5 days",
    ]);
  });
});
