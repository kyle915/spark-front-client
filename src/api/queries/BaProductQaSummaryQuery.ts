import { graphql } from "react-relay";

export const BaProductQaSummaryQuery = graphql`
  query BaProductQaSummaryQuery($tenantId: ID!) {
    baProductQa(tenantId: $tenantId) {
      questions {
        question
        answer
        outcome
      }
    }
  }
`;
