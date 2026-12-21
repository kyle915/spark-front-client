import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAnswerTablesCsv,
  deriveChartFromMarkdownTable,
  exportAnswerTablesToCsv,
  extractMarkdownTables,
  formatAnswerAsExecBullets,
  hasMarkdownTable,
  isValidAiChart,
} from "./aiAnswerExport";

describe("aiAnswerExport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts GFM pipe tables and strips inline markdown while ignoring code fences", () => {
    const md = [
      "Top stores from approved recaps:",
      "",
      "| Store | Cans Sampled | Conversion |",
      "| :--- | ---: | ---: |",
      "| [Whole Foods #104](/stores/wfm-104) | **148** | 21.4% |",
      "| Erewhon Venice | `112` | 18.2% |",
      "",
      "```md",
      "| Fake | Header |",
      "| --- | --- |",
      "| ignore | me |",
      "```",
    ].join("\n");

    expect(hasMarkdownTable(md)).toBe(true);
    const tables = extractMarkdownTables(md);
    expect(tables).toHaveLength(1);
    expect(tables[0].headers).toEqual(["Store", "Cans Sampled", "Conversion"]);
    expect(tables[0].rows).toEqual([
      ["Whole Foods #104", "148", "21.4%"],
      ["Erewhon Venice", "112", "18.2%"],
    ]);
  });

  it("returns no tables and skips CSV download for non-table answers", () => {
    const plain = "Total cans sampled MTD reached 1,240 across 12 approved recaps.";
    expect(hasMarkdownTable(plain)).toBe(false);
    expect(extractMarkdownTables(plain)).toEqual([]);
    expect(buildAnswerTablesCsv(plain)).toBeNull();
    expect(exportAnswerTablesToCsv(plain, "MTD summary")).toEqual({
      ok: false,
      tableCount: 0,
      rowCount: 0,
      filename: "",
    });
  });

  it("builds formula-safe RFC-4180 CSV and triggers download via csvDownload", () => {
    const md = [
      "| Store | Note | Units |",
      "| --- | --- | --- |",
      '| =SUM(A1:A2) | "Hot, chilled" | 42 |',
      "| +Target #9 | @promo | 31 |",
    ].join("\n");

    const built = buildAnswerTablesCsv(md);
    expect(built).not.toBeNull();
    expect(built?.tableCount).toBe(1);
    expect(built?.rowCount).toBe(2);
    expect(built?.csv).toBe(
      [
        "Store,Note,Units",
        '\'=SUM(A1:A2),"""Hot, chilled""",42',
        "'+Target #9,'@promo,31",
      ].join("\r\n"),
    );

    const createObjectUrl = vi.fn(() => "blob:spark-test");
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal("URL", {
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    const click = vi.fn();
    const fakeLink = {
      href: "",
      download: "",
      style: { display: "" },
      click,
    };
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeLink),
      body: { appendChild, removeChild },
    });
    vi.stubGlobal("window", {
      setTimeout: vi.fn((fn: () => void) => {
        fn();
        return 1;
      }),
    });

    const result = exportAnswerTablesToCsv(
      md,
      "[Channel: Retail] Top Stores Q4",
    );
    expect(result).toEqual({
      ok: true,
      tableCount: 1,
      rowCount: 2,
      filename: "top-stores-q4-ask-spark.csv",
    });
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(fakeLink.download).toBe("top-stores-q4-ask-spark.csv");
    expect(appendChild).toHaveBeenCalledWith(fakeLink);
    expect(click).toHaveBeenCalledTimes(1);
    expect(removeChild).toHaveBeenCalledWith(fakeLink);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:spark-test");
    vi.unstubAllGlobals();
  });

  it("stacks multiple markdown tables cleanly into one CSV export", () => {
    const md = [
      "| Chain | Units |",
      "| --- | --- |",
      "| Whole Foods | 120 |",
      "",
      "| SKU | Cans |",
      "| --- | --- |",
      "| Citrus 12oz | 80 |",
    ].join("\n");

    const built = buildAnswerTablesCsv(md);
    expect(built?.tableCount).toBe(2);
    expect(built?.rowCount).toBe(2);
    expect(built?.csv).toContain("Table 1\r\nChain,Units\r\nWhole Foods,120");
    expect(built?.csv).toContain("Table 2\r\nSKU,Cans\r\nCitrus 12oz,80");
  });

  it("formats answers as clean plain-text executive slide bullets preserving numbers", () => {
    const md = [
      "## Retail Conversion Highlights",
      "- **Whole Foods** delivered **21.4%** conversion (`148` cans sampled).",
      "- Repeat visits lifted [Erewhon Venice](/stores/erewhon-venice) by **+$1,240**.",
      "",
      "| Chain | Units | Conv |",
      "| --- | ---: | ---: |",
      "| Whole Foods | 148 | 21.4% |",
      "| Sprouts | 94 | 16.0% |",
    ].join("\n");

    const bullets = formatAnswerAsExecBullets(
      md,
      "[Channel: Retail] Summarize retail conversion by chain",
    );
    expect(bullets).toContain("Summarize retail conversion by chain");
    expect(bullets).toContain("Retail Conversion Highlights");
    expect(bullets).toContain("• Whole Foods delivered 21.4% conversion (148 cans sampled).");
    expect(bullets).toContain("• Repeat visits lifted Erewhon Venice by +$1,240.");
    expect(bullets).toContain("• Whole Foods — Units: 148 · Conv: 21.4%");
    expect(bullets).toContain("• Sprouts — Units: 94 · Conv: 16.0%");
    expect(bullets).not.toContain("**");
    expect(bullets).not.toContain("##");
    expect(bullets).not.toContain("/stores/erewhon-venice");
    expect(bullets).not.toContain("`");
  });

  it("derives grounded bar and line charts without mixing incompatible units", () => {
    const categorical = [
      "| Store | Units | Conversion |",
      "| --- | ---: | ---: |",
      "| Whole Foods #104 | 148 | 21.4% |",
      "| Sprouts #12 | 94 | 16.0% |",
      "| Bristol Farms | 72 | 14.5% |",
    ].join("\n");

    const bar = deriveChartFromMarkdownTable(categorical, "Units by store");
    expect(bar).not.toBeNull();
    expect(bar?.type).toBe("bar");
    expect(bar?.labels).toEqual(["Whole Foods #104", "Sprouts #12", "Bristol Farms"]);
    // Only the unit-compatible numeric column is plotted alongside Units.
    expect(bar?.series).toEqual([{ label: "Units", data: [148, 94, 72] }]);
    expect(isValidAiChart(bar)).toBe(true);

    const trend = [
      "| Month | Cans |",
      "| --- | ---: |",
      "| Jan | 410 |",
      "| Feb | 520 |",
      "| Mar | 615 |",
    ].join("\n");
    const line = deriveChartFromMarkdownTable(trend, "Monthly cans sampled");
    expect(line?.type).toBe("line");
    expect(line?.series).toEqual([{ label: "Cans", data: [410, 520, 615] }]);

    expect(deriveChartFromMarkdownTable("No table here.")).toBeNull();
    expect(isValidAiChart({ type: "bar", labels: [], series: [] })).toBe(false);
  });
});
