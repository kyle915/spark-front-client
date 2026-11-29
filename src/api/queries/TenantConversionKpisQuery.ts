import { graphql } from "react-relay";

/** Retail + On-Premise conversion for Insights page range (+ prior twin). */
export const TenantConversionKpisQuery = graphql`
  query TenantConversionKpisQuery(
    $tenantId: ID!
    $startDate: String!
    $endDate: String!
    $states: [String!]
    $chains: [String!]
  ) {
    tenantConversionKpis(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      sold
      engagements
      pct
      previousSold
      previousEngagements
      previousPct
      drySold
      dryEngagements
      dryRecaps
      unpairedDryRecaps
      recaps
      previousRecaps
      sparseNote
      currentLabel
      previousLabel
    }
  }
`;
