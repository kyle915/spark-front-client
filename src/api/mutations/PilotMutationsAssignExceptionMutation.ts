import { graphql } from "react-relay";

export const PilotMutationsAssignExceptionMutation = graphql`
  mutation PilotMutationsAssignExceptionMutation(
    $exceptionUuid: String!
    $ownerUserId: Int
  ) {
    assignFinanceException(
      exceptionUuid: $exceptionUuid
      ownerUserId: $ownerUserId
    ) {
      ok
      error
      targetUuid
    }
  }
`;
