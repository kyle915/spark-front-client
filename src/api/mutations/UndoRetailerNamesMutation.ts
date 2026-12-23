import { graphql } from "react-relay";

/** Put back what one save of the Edit retailer panel changed. */
export const UndoRetailerNamesMutation = graphql`
  mutation UndoRetailerNamesMutation($tenantId: ID!, $undoId: ID!) {
    undoRetailerNames(tenantId: $tenantId, undoId: $undoId) {
      ok
      message
    }
  }
`;
