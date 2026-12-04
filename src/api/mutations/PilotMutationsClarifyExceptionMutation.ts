import { graphql } from "react-relay";

export const PilotMutationsClarifyExceptionMutation = graphql`
  mutation PilotMutationsClarifyExceptionMutation(
    $exceptionUuid: String!
    $note: String!
  ) {
    requestFinanceExceptionClarification(
      exceptionUuid: $exceptionUuid
      note: $note
    ) {
      ok
      error
      targetUuid
    }
  }
`;
