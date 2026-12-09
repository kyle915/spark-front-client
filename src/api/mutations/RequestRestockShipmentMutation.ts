import { graphql } from "react-relay";

export const RequestRestockShipmentMutation = graphql`
  mutation RequestRestockShipmentMutation(
    $stockItemId: ID!
    $recipientEmail: String!
    $casesRequested: Int!
    $notes: String!
    $tenantId: ID
  ) {
    requestRestockShipment(
      stockItemId: $stockItemId
      recipientEmail: $recipientEmail
      casesRequested: $casesRequested
      notes: $notes
      tenantId: $tenantId
    ) {
      ok
      message
      stockItem {
        id
        uuid
        quantityOnHand
        isLowStock
      }
    }
  }
`;
