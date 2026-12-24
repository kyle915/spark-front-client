import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRepeatCurveCsv,
  computeCohortBenchmarkSummary,
  escapeCsvFormulaCell,
  extractCleanSkuFocusName,
  formatCohortAndCadenceBrief,
  normalizeCrossFilterStateCode,
  sortAndFilterCohortRows,
  type CohortMatrixLike,
  type CohortRowLike,
  type RepeatCurveLike,
} from "./cohortAndRepeatHelpers";

describe("cohortAndRepeatHelpers", () => {
  it("normalizes US state codes, full names, city-state markets, and rejects unassigned labels", () => {
    expect(normalizeCrossFilterStateCode("TX")).toBe("TX");
    expect(normalizeCrossFilterStateCode("tx")).toBe("TX");
    expect(normalizeCrossFilterStateCode("Texas")).toBe("TX");
    expect(normalizeCrossFilterStateCode("Austin, TX")).toBe("TX");
    expect(normalizeCrossFilterStateCode("TX — South")).toBe("TX");
    expect(normalizeCrossFilterStateCode("CA: SoCal")).toBe("CA");
    expect(normalizeCrossFilterStateCode("Unassigned")).toBeNull();
    expect(normalizeCrossFilterStateCode("Unknown")).toBeNull();
    expect(normalizeCrossFilterStateCode("No state recorded")).toBeNull();
    expect(normalizeCrossFilterStateCode("")).toBeNull();
    expect(normalizeCrossFilterStateCode(null)).toBeNull();
  });

  it("strips category prefixes from SKU pulse labels cleanly", () => {
    expect(extractCleanSkuFocusName("Iced Tea — Rest-in-Peach")).toBe(
      "Rest-in-Peach",
    );
    expect(extractCleanSkuFocusName("Severed Lime")).toBe("Severed Lime");
    expect(extractCleanSkuFocusName("  Sparkling — Killer Cola  ")).toBe(
      "Killer Cola",
    );
    expect(extractCleanSkuFocusName("")).toBe("");
    expect(extractCleanSkuFocusName(null)).toBe("");
  });

  it("filters and sorts Cohort Matrix rows across all 11 columns with nulls sinking last", () => {
    const rows: CohortRowLike[] = [
      {
        cohortKey: "kroger",
        label: "Kroger",
        visits: 10,
        uniqueStores: 6,
        consumers: 400,
        unitsSold: 120,
        conversionPct: 30.0,
        avgUnitsPerDemo: 12.0,
        osaRatePct: 88.0,
        avgShelfPrice: 12.99,
        posLiftPct: 14.5,
        costPerUnit: 8.5,
      },
      {
        cohortKey: "heb",
        label: "H-E-B",
        visits: 20,
        uniqueStores: 14,
        consumers: 900,
        unitsSold: 450,
        conversionPct: 50.0,
        avgUnitsPerDemo: 22.5,
        osaRatePct: 96.0,
        avgShelfPrice: 11.49,
        posLiftPct: 28.0,
        costPerUnit: 4.25,
      },
      {
        cohortKey: "new-banner",
        label: "Sprouts",
        visits: 2,
        uniqueStores: 2,
        consumers: 50,
        unitsSold: 0,
        conversionPct: null,
        avgUnitsPerDemo: null,
        osaRatePct: null,
        avgShelfPrice: null,
        posLiftPct: null,
        costPerUnit: null,
      },
    ];

    expect(
      sortAndFilterCohortRows(rows, "heb", "unitsSold", "desc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["heb"]);

    expect(
      sortAndFilterCohortRows(rows, "", "label", "asc").map((r) => r.cohortKey),
    ).toEqual(["heb", "kroger", "new-banner"]);
    expect(
      sortAndFilterCohortRows(rows, "", "label", "desc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["new-banner", "kroger", "heb"]);

    // Every nullable column puts Sprouts (null) at the bottom in both asc & desc
    for (const key of [
      "conversionPct",
      "avgUnitsPerDemo",
      "osaRatePct",
      "avgShelfPrice",
      "posLiftPct",
      "costPerUnit",
    ] as const) {
      const desc = sortAndFilterCohortRows(rows, "", key, "desc");
      const asc = sortAndFilterCohortRows(rows, "", key, "asc");
      expect(desc[desc.length - 1].cohortKey).toBe("new-banner");
      expect(asc[asc.length - 1].cohortKey).toBe("new-banner");
    }

    // Lowest costPerUnit sorts first in asc
    expect(
      sortAndFilterCohortRows(rows, "", "costPerUnit", "asc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["heb", "kroger", "new-banner"]);

    // Direct count columns
    expect(
      sortAndFilterCohortRows(rows, "", "visits", "desc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["heb", "kroger", "new-banner"]);
    expect(
      sortAndFilterCohortRows(rows, "", "uniqueStores", "asc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["new-banner", "kroger", "heb"]);
    expect(
      sortAndFilterCohortRows(rows, "", "consumers", "desc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["heb", "kroger", "new-banner"]);
    expect(
      sortAndFilterCohortRows(rows, "", "unitsSold", "desc").map(
        (r) => r.cohortKey,
      ),
    ).toEqual(["heb", "kroger", "new-banner"]);
  });

  it("computes weighted Program Benchmark & Totals rather than average-of-averages", () => {
    const matrix: CohortMatrixLike = {
      targetMsrp: 10.0,
      overallConversionPct: 41.2,
      rows: [
        {
          cohortKey: "big",
          label: "H-E-B",
          visits: 10,
          uniqueStores: 8,
          consumers: 1000,
          unitsSold: 400,
          auditedVisits: 9,
          osaRatePct: 90.0,
          avgShelfPrice: 10.0,
          posLiftPct: 20.0,
          demoSpend: 2000,
          costPerUnit: 5.0,
        },
        {
          cohortKey: "small",
          label: "Independent",
          visits: 1,
          uniqueStores: 1,
          consumers: 100,
          unitsSold: 100,
          auditedVisits: 1,
          osaRatePct: 50.0,
          avgShelfPrice: 20.0,
          posLiftPct: -2.0,
          demoSpend: 1000,
          costPerUnit: 10.0,
        },
      ],
    };

    const bench = computeCohortBenchmarkSummary(matrix);
    expect(bench.cohortCount).toBe(2);
    expect(bench.visits).toBe(11);
    expect(bench.uniqueStores).toBe(9);
    expect(bench.consumers).toBe(1100);
    expect(bench.unitsSold).toBe(500);
    // The server's own rate, and blank when it sends none: 500 / 1100 is not it,
    // because some of those units had nobody recorded to divide them by.
    expect(bench.conversionPct).toBe(41.2);
    expect(
      computeCohortBenchmarkSummary({ ...matrix, overallConversionPct: null }).conversionPct,
    ).toBeNull();
    // Weighted avg units/demo = 500 / 11 = 45.5
    expect(bench.avgUnitsPerDemo).toBe(45.5);
    // Audited-weighted OSA = (90*9 + 50*1) / 10 = 86.0% (not 70%)
    expect(bench.osaRatePct).toBe(86.0);
    // Audited-weighted shelf price = (10*9 + 20*1) / 10 = $11.00 (+10% vs $10 MSRP)
    expect(bench.avgShelfPrice).toBe(11.0);
    expect(bench.priceVariancePct).toBe(10.0);
    // Visit-weighted POS lift = (20*10 + (-2)*1) / 11 = 18.0%
    expect(bench.posLiftPct).toBe(18.0);
    // Spend-weighted cost/unit = (2000 + 1000) / 500 = $6.00 (not $7.50)
    expect(bench.costPerUnit).toBe(6.0);
  });

  it("exports formula-safe Repeat Curve CSV and executive Cohort & Cadence brief", () => {
    expect(escapeCsvFormulaCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(escapeCsvFormulaCell("+cmd|x")).toBe("'+cmd|x");
    expect(escapeCsvFormulaCell('Store "North", TX')).toBe(
      '"Store ""North"", TX"',
    );

    const curve: RepeatCurveLike = {
      totalVisits: 45,
      repeatStoreCount: 14,
      headline: "Visit #2 converts 8 pts higher than Visit #1",
      recommendedCadence: "Rebook every 4-6 weeks",
      sweetSpotCallout: "Visit #2 peaks at 44.5% conversion",
      byVisitOrdinal: [
        {
          key: "v1",
          label: "Visit #1",
          visits: 25,
          uniqueStores: 25,
          consumers: 1000,
          unitsSold: 365,
          avgUnitsSold: 14.6,
          conversionPct: 36.5,
          firstTimePct: 72.0,
        },
        {
          key: "v2",
          label: "Visit #2",
          visits: 20,
          uniqueStores: 14,
          consumers: 800,
          unitsSold: 356,
          avgUnitsSold: 17.8,
          conversionPct: 44.5,
          firstTimePct: 54.0,
        },
      ],
      byCadence: [
        {
          key: "4-6w",
          label: "4-6 weeks",
          visits: 12,
          avgUnitsSold: 19.2,
          conversionPct: 47.0,
        },
      ],
      oneVisitWinners: [
        {
          storeKey: "sk-1",
          storeName: "=HYPERLINK(http://bad)",
          state: "TX",
          retailer: "H-E-B",
          visits: 1,
          lastVisitDate: "2026-12-01",
          consumers: 55,
          unitsSold: 29,
          conversionPct: 52.7,
        },
      ],
    };

    const csv = buildRepeatCurveCsv(curve);
    expect(csv).toContain("Section,Bucket / Store,State,Retailer");
    expect(csv).toContain("Visit Ordinal,Visit #1");
    expect(csv).toContain("Weeks between demos,4-6 weeks");
    expect(csv).toContain("1-Visit Winner,'=HYPERLINK(http://bad),TX,H-E-B");

    const brief = formatCohortAndCadenceBrief({
      startDate: "2026-11-10",
      endDate: "2026-12-10",
      groupBy: "retailer",
      matrix: {
        rows: [
          {
            cohortKey: "heb",
            label: "H-E-B",
            visits: 12,
            uniqueStores: 8,
            consumers: 600,
            unitsSold: 270,
            conversionPct: 45.0,
            osaRatePct: 94.0,
            posLiftPct: 22.0,
            demoSpend: 1350,
            costPerUnit: 5.0,
          },
        ],
      },
      curve,
    });
    expect(brief).toContain(
      "Cohort & Repeat-Visit Performance Brief (2026-11-10 to 2026-12-10)",
    );
    expect(brief).toContain("Program Benchmark: 1 retailer ·");
    expect(brief).toContain("Sweet Spot: Visit #2 peaks at 44.5% conversion");
    expect(brief).toContain("Visit #1 (36.5% conv, 25 demos) → Visit #2 (44.5% conv, 20 demos)");
    expect(brief).toContain("Top 1-Visit Winners to Rebook (1 total)");
  });

  it("verifies static cross-filtering, SKU action, benchmark footer, and StoreSheet wiring across Reports", () => {
    const sparkReports = readFileSync(
      resolve(__dirname, "./SparkReports.tsx"),
      "utf8",
    );
    expect(sparkReports).toContain("TerritoryScopeOverrideProvider");
    expect(sparkReports).toContain("onCrossFilterState={crossFilterState}");

    const consumerCharts = readFileSync(
      resolve(__dirname, "../../charts/ConsumerCharts.tsx"),
      "utf8",
    );
    expect(consumerCharts).toContain("onCrossFilterState");
    expect(consumerCharts).toContain("Map ↗");
    expect(consumerCharts).toContain("Build SKU buyer pack");
    expect(consumerCharts).toContain("/reports/sku-scorecard?sku=");

    const insightsPanels = readFileSync(
      resolve(__dirname, "./ProgramInsightsPanels.tsx"),
      "utf8",
    );
    expect(insightsPanels).toContain("/reports/sku-scorecard?sku=");
    const skuTable = readFileSync(resolve(__dirname, "./SkuResultsTable.tsx"), "utf8");
    expect(skuTable).toContain("Build SKU buyer pack");
    expect(skuTable).toContain("/reports/sku-scorecard?sku=");
    expect(skuTable).toContain("useBuyerPackStore");

    const skuScorecard = readFileSync(
      resolve(__dirname, "./SkuScorecardPage.tsx"),
      "utf8",
    );
    expect(skuScorecard).toContain("useSearchParams");
    expect(skuScorecard).toContain('searchParams.get("sku")');

    const cohortSection = readFileSync(
      resolve(__dirname, "./CohortAndRepeatSection.tsx"),
      "utf8",
    );
    expect(cohortSection).toContain('data-testid="cohort-benchmark-footer"');
    expect(cohortSection).toContain('data-testid="cohort-copy-brief-btn"');
    expect(cohortSection).toContain('data-testid="repeat-copy-brief-btn"');
    expect(cohortSection).toContain('data-testid="repeat-export-csv-btn"');
    expect(cohortSection).toContain('data-winner-pill="true"');
    expect(cohortSection).toContain("useStoreSheetStore");
    expect(cohortSection).toContain("aria-sort=");
  });
});
