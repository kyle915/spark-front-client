import { graphql } from "react-relay";

export const ShelfVoiceAiBriefQuery = graphql`
  query ShelfVoiceAiBriefQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    shelfVoiceAiBrief(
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
