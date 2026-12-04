import { graphql } from "react-relay";

export const PilotMutationsAllocateSharedCostMutation = graphql`
  mutation PilotMutationsAllocateSharedCostMutation(
    $totalAmount: String!
    $category: String!
    $allocationsJson: String!
    $allocationMode: String!
    $description: String!
    $providerUuid: String
  ) {
    allocateSharedVisitCost(
      totalAmount: $totalAmount
      category: $category
      allocationsJson: $allocationsJson
      allocationMode: $allocationMode
      description: $description
      providerUuid: $providerUuid
    ) {
      ok
      error
      targetUuid
    }
  }
`;
