import { graphql } from "react-relay";

/** Every numeric recap answer for a brand, totalled field by field. */
export const TenantRecapFieldTotalsQuery = graphql`
  query TenantRecapFieldTotalsQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantBoothDayCounting(tenantId: $tenantId)
    tenantRecapFieldTotals(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      section
      fields {
        label
        kind
        total
        average
        recaps
        isPercent
        sampledQuestion
      }
    }
  }
`;

export default TenantRecapFieldTotalsQuery;
