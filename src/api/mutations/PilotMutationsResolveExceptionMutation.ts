import { graphql } from "react-relay";

export const PilotMutationsResolveExceptionMutation = graphql`
  mutation PilotMutationsResolveExceptionMutation(
    $exceptionUuid: String!
    $resolutionStatus: String!
    $reason: String!
    $updatedAmount: String
  ) {
    resolveFinanceException(
      exceptionUuid: $exceptionUuid
      resolutionStatus: $resolutionStatus
      reason: $reason
      updatedAmount: $updatedAmount
    ) {
      ok
      error
      targetUuid
    }
  }
`;
