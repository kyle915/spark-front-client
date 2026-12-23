import { graphql } from "react-relay";

/**
 * Count a retailer, or some of the names typed for it, under another name in
 * reports. `needsConfirm` means nothing was saved: ask `message` first.
 */
export const CombineRetailerNamesMutation = graphql`
  mutation CombineRetailerNamesMutation(
    $tenantId: ID!
    $retailer: String!
    $canonicalName: String!
    $names: [String!]
    $confirm: Boolean!
  ) {
    combineRetailerNames(
      tenantId: $tenantId
      retailer: $retailer
      canonicalName: $canonicalName
      names: $names
      confirm: $confirm
    ) {
      ok
      message
      needsConfirm
      retailer
      undoId
    }
  }
`;
