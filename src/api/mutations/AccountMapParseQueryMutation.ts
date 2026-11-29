import { graphql } from "react-relay";

export const AccountMapParseQueryMutation = graphql`
  mutation AccountMapParseQueryMutation($query: String!, $tenantId: ID) {
    accountMapParseQuery(query: $query, tenantId: $tenantId) {
      coverage
      states
      searchText
      overdueDays
      signalsOnly
      autoSelectWave
      explanation
    }
  }
`;
