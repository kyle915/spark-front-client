import { describe, expect, it } from "vitest";
import {
  formatToolDisplayName,
  formatToolLatency,
  summarizeAiToolUsage,
} from "./aiToolUsageHelpers";

describe("aiToolUsageHelpers", () => {
  it("handles empty or nullish input cleanly", () => {
    expect(summarizeAiToolUsage(undefined)).toEqual({
      totalCalls: 0,
      totalErrors: 0,
      maxCalls: 0,
      avgLatencyMs: null,
      rows: [],
    });
  });

  it("sorts by calls descending, computes ratios, error rates, and weighted avg latency", () => {
    const summary = summarizeAiToolUsage([
      {
        tool: "get_recaps",
        callsLast30Days: 20,
        errorsLast30Days: 5,
        avgLatencyMs: 200,
      },
      {
        tool: "spark_program_results",
        callsLast30Days: 80,
        errorsLast30Days: 0,
        avgLatencyMs: 100,
      },
      null,
    ]);
    expect(summary.totalCalls).toBe(100);
    expect(summary.totalErrors).toBe(5);
    expect(summary.maxCalls).toBe(80);
    expect(summary.avgLatencyMs).toBe(120);
    expect(summary.rows[0]).toMatchObject({
      tool: "spark_program_results",
      callShareRatio: 1,
      errorRatePct: 0,
    });
    expect(summary.rows[1]).toMatchObject({
      tool: "get_recaps",
      callShareRatio: 0.25,
      errorRatePct: 25,
    });
  });

  it("formats tool display names and latencies", () => {
    expect(formatToolDisplayName("spark_program_results")).toBe("Program results");
    expect(formatToolDisplayName("demo_costs")).toBe("Demo costs");
    expect(formatToolLatency(null)).toBe("—");
    expect(formatToolLatency(185)).toBe("185 ms");
    expect(formatToolLatency(1420)).toBe("1.4 s");
  });
});
