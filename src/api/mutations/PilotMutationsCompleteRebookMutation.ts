import { graphql } from "react-relay";

export const PilotMutationsCompleteRebookMutation = graphql`
  mutation PilotMutationsCompleteRebookMutation(
    $actionUuid: String!
    $samplesDistributed: Int
    $consumersSampled: Int
    $repObservedUnits: Int
    $customRecapId: Int
    $notes: String!
  ) {
    completeRebookStoreAction(
      actionUuid: $actionUuid
      samplesDistributed: $samplesDistributed
      consumersSampled: $consumersSampled
      repObservedUnits: $repObservedUnits
      customRecapId: $customRecapId
      notes: $notes
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
