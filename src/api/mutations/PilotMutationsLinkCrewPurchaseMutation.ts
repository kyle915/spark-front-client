import { graphql } from "react-relay";

export const PilotMutationsLinkCrewPurchaseMutation = graphql`
  mutation PilotMutationsLinkCrewPurchaseMutation(
    $visitUuid: String!
    $productId: Int!
    $unitsPurchased: Int!
    $purchaseDate: String
    $retailerBanner: String!
    $transactionRef: String!
  ) {
    linkCrewPurchaseAdjustment(
      visitUuid: $visitUuid
      productId: $productId
      unitsPurchased: $unitsPurchased
      purchaseDate: $purchaseDate
      retailerBanner: $retailerBanner
      transactionRef: $transactionRef
    ) {
      ok
      error
      targetUuid
    }
  }
`;
