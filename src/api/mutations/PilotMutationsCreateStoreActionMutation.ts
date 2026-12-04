import { graphql } from "react-relay";

export const PilotMutationsCreateStoreActionMutation = graphql`
  mutation PilotMutationsCreateStoreActionMutation(
    $findingId: String!
    $actionType: String!
    $selectedStoreKey: String
    $idempotencyKey: String
    $providerUuid: String
    $ownerUserId: Int
    $targetDate: String
    $dueDate: String
    $budgetAmount: String
    $holdReason: String!
    $nextReviewDate: String
    $notes: String!
  ) {
    createStoreInsightAction(
      findingId: $findingId
      actionType: $actionType
      selectedStoreKey: $selectedStoreKey
      idempotencyKey: $idempotencyKey
      providerUuid: $providerUuid
      ownerUserId: $ownerUserId
      targetDate: $targetDate
      dueDate: $dueDate
      budgetAmount: $budgetAmount
      holdReason: $holdReason
      nextReviewDate: $nextReviewDate
      notes: $notes
    ) {
      ok
      error
      targetUuid
    }
  }
`;
