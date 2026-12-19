import { graphql } from "react-relay";

export const ClientTodayCompletionQuery = graphql`
  query ClientTodayCompletionQuery(
    $tenantId: ID!
    $lookbackDays: Int
    $states: [String!]
    $chains: [String!]
  ) {
    clientTodayCompletion(
      tenantId: $tenantId
      lookbackDays: $lookbackDays
      states: $states
      chains: $chains
    ) {
      scheduled
      filed
      startDate
      endDate
      lookbackDays
    }
  }
`;
