import { graphql } from "react-relay";

export const PilotMutationsVerifyRestockMutation = graphql`
  mutation PilotMutationsVerifyRestockMutation(
    $actionUuid: String!
    $verificationMethod: String!
    $verificationNote: String!
    $followupVisitUuid: String
  ) {
    verifyRestockStoreAction(
      actionUuid: $actionUuid
      verificationMethod: $verificationMethod
      verificationNote: $verificationNote
      followupVisitUuid: $followupVisitUuid
    ) {
      ok
      error
      targetUuid
    }
  }
`;
