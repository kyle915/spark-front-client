import { describe, expect, it } from "vitest";
import type { ConcreteRequest, NormalizationSelection } from "relay-runtime";
import ClientHomeOverview from "@api/queries/__generated__/ClientHomeOverviewQuery.graphql";
import ConsumerBreakdown from "@api/queries/__generated__/ConsumerBreakdownQuery.graphql";
import ProgramPerformanceStage from "@api/queries/__generated__/ProgramPerformanceStageQuery.graphql";
import ProgramReportHeader from "@api/queries/__generated__/ProgramReportHeaderQuery.graphql";
import ProgramReportOverview from "@api/queries/__generated__/ProgramReportOverviewQuery.graphql";
import ReportsBestPhotos from "@api/queries/__generated__/ReportsBestPhotosQuery.graphql";
import TenantConversionKpis from "@api/queries/__generated__/TenantConversionKpisQuery.graphql";
import TenantRequestsRollup from "@api/queries/__generated__/TenantRequestsRollupQuery.graphql";
import TenantSkuPulse from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";

/** Every value a request reads, as the path Relay files it under. */
function reads(selections: readonly NormalizationSelection[], path = ""): string[] {
  return selections.flatMap((selection) => {
    if ("name" in selection && (selection.kind === "LinkedField" || selection.kind === "ScalarField")) {
      const args = (selection.args ?? []).map((arg) => arg.name).sort().join(",");
      const here = `${path}${selection.name}${args ? `(${args})` : ""}`;
      return selection.kind === "LinkedField" ? reads(selection.selections, `${here}.`) : [here];
    }
    return "selections" in selection && selection.selections
      ? reads(selection.selections, path)
      : [];
  });
}

const missing = (first: ConcreteRequest, section: ConcreteRequest) => {
  const have = new Set(reads(first.operation.selections));
  return [...new Set(reads(section.operation.selections))].filter((path) => !have.has(path));
};

/**
 * A section that asks for one field its page's first request left out sends
 * its own request for everything, after the first one has answered.
 */
describe("the first request of a page covers its sections", () => {
  it("the results", () => {
    expect(reads(ProgramPerformanceStage.operation.selections).length).toBeGreaterThan(50);
    expect(missing(ClientHomeOverview, ProgramPerformanceStage)).toEqual([]);
  });

  it.each([
    ["header", ProgramReportHeader],
    ["breakdown", ConsumerBreakdown],
    ["conversion", TenantConversionKpis],
    ["products", TenantSkuPulse],
    ["requests", TenantRequestsRollup],
    ["photos", ReportsBestPhotos],
  ])("the report's %s", (_name, section) => {
    expect(missing(ProgramReportOverview, section)).toEqual([]);
  });
});
