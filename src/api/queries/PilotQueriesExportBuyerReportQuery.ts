import { graphql } from "react-relay";

export const PilotQueriesExportBuyerReportQuery = graphql`
  query PilotQueriesExportBuyerReportQuery(
    $format: String!
    $periodStart: String
    $periodEnd: String
    $retailerFilter: String
    $marketFilter: String
    $providerUuid: String
    $states: [String!]
    $chains: [String!]
  ) {
    exportWeeklyBuyerReport(
      format: $format
      periodStart: $periodStart
      periodEnd: $periodEnd
      retailerFilter: $retailerFilter
      marketFilter: $marketFilter
      providerUuid: $providerUuid
      states: $states
      chains: $chains
    ) {
      filename
      mimeType
      isBase64
      content
    }
  }
`;
