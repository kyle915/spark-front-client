import { graphql } from "react-relay";

export const PilotMutationsResolvePosRowMutation = graphql`
  mutation PilotMutationsResolvePosRowMutation(
    $rowUuid: String!
    $retailerId: Int
    $storeKey: String
    $storeLabel: String
    $productId: Int
    $saveProductAlias: Boolean!
  ) {
    resolveUnmatchedPosRow(
      rowUuid: $rowUuid
      retailerId: $retailerId
      storeKey: $storeKey
      storeLabel: $storeLabel
      productId: $productId
      saveProductAlias: $saveProductAlias
    ) {
      ok
      error
      targetUuid
    }
  }
`;
