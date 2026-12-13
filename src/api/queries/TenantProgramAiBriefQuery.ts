import { graphql } from "react-relay";

export const TenantProgramAiBriefQuery = graphql`
  query TenantProgramAiBriefQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantProgramAiBrief(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      ok
      headline
      summary
      bullets
      generatedAt
      reason
    }
  }
`;
