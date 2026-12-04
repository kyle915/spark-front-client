import { graphql } from "react-relay";

export const PilotMutationsReassignStoreActionMutation = graphql`
  mutation PilotMutationsReassignStoreActionMutation(
    $actionUuid: String!
    $newProviderUuid: String!
    $note: String!
  ) {
    reassignStoreInsightActionProvider(
      actionUuid: $actionUuid
      newProviderUuid: $newProviderUuid
      note: $note
    ) {
      ok
      error
      targetUuid
    }
  }
`;
