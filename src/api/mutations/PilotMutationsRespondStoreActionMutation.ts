import { graphql } from "react-relay";

export const PilotMutationsRespondStoreActionMutation = graphql`
  mutation PilotMutationsRespondStoreActionMutation(
    $actionUuid: String!
    $decision: String!
    $note: String!
  ) {
    respondStoreInsightAction(
      actionUuid: $actionUuid
      decision: $decision
      note: $note
    ) {
      ok
      error
      targetUuid
    }
  }
`;
