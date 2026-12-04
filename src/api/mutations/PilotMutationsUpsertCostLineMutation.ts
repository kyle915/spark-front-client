import { graphql } from "react-relay";

export const PilotMutationsUpsertCostLineMutation = graphql`
  mutation PilotMutationsUpsertCostLineMutation(
    $visitUuid: String!
    $category: String!
    $sourceType: String!
    $amount: String
    $isConfirmedZero: Boolean!
    $description: String!
    $settlementStatus: String!
    $evidenceStatus: String
    $providerUuid: String
  ) {
    upsertBrandCostLine(
      visitUuid: $visitUuid
      category: $category
      sourceType: $sourceType
      amount: $amount
      isConfirmedZero: $isConfirmedZero
      description: $description
      settlementStatus: $settlementStatus
      evidenceStatus: $evidenceStatus
      providerUuid: $providerUuid
    ) {
      ok
      error
      targetUuid
    }
  }
`;
