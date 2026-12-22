import { describe, expect, it } from "vitest";
import { askSparkAnswerBasis, askSparkAnswerDates } from "./askSparkGrounding";

const kpis = (detail: string) => ({ tool: "get_program_kpis", detail });

describe("Ask Spark answer dates", () => {
  it("shows the dates the sources queried, once each", () => {
    expect(
      askSparkAnswerDates([
        kpis("2026-12-01 to 2026-12-21; 2026-11-01 to 2026-11-30"),
        { tool: "get_store_performance", detail: "2026-12-01 to 2026-12-21" },
      ]),
    ).toBe("Dec 1 – Dec 21, 2026; Nov 1 – Nov 30, 2026");
    expect(askSparkAnswerDates([kpis("2025-12-15 to 2026-01-04")])).toBe(
      "Dec 15, 2025 – Jan 4, 2026",
    );
    expect(askSparkAnswerDates([kpis("week of 2026-12-14")])).toBe(
      "week of Dec 14, 2026",
    );
  });

  it("shows nothing when no dates came back, and ignores a proposed wave", () => {
    expect(askSparkAnswerDates([kpis("")])).toBeNull();
    expect(
      askSparkAnswerDates([
        { tool: "propose_demo_wave", detail: "15 stores in January" },
      ]),
    ).toBeNull();
    expect(askSparkAnswerBasis("Acme", null)).toBeNull();
    expect(askSparkAnswerBasis("Acme", "Dec 1, 2026")).toBe("Acme · Dec 1, 2026");
  });
});
