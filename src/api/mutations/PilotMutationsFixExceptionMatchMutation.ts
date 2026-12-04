import { graphql } from "react-relay";

export const PilotMutationsFixExceptionMatchMutation = graphql`
  mutation PilotMutationsFixExceptionMatchMutation(
    $exceptionUuid: String!
    $visitUuid: String!
    $category: String!
  ) {
    fixFinanceExceptionMatch(
      exceptionUuid: $exceptionUuid
      visitUuid: $visitUuid
      category: $category
    ) {
      ok
      error
      targetUuid
    }
  }
`;
