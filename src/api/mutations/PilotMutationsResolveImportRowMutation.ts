import { graphql } from "react-relay";

export const PilotMutationsResolveImportRowMutation = graphql`
  mutation PilotMutationsResolveImportRowMutation(
    $rowUuid: String!
    $retailerId: Int
    $confirmedStoreNumber: String
    $confirmedAddress: String
    $confirmedCity: String
    $confirmedState: String
    $saveStoreAlias: Boolean!
    $productId: Int
    $saveProductAlias: Boolean!
  ) {
    resolveProviderImportRow(
      rowUuid: $rowUuid
      retailerId: $retailerId
      confirmedStoreNumber: $confirmedStoreNumber
      confirmedAddress: $confirmedAddress
      confirmedCity: $confirmedCity
      confirmedState: $confirmedState
      saveStoreAlias: $saveStoreAlias
      productId: $productId
      saveProductAlias: $saveProductAlias
    ) {
      ok
      error
      targetUuid
    }
  }
`;
