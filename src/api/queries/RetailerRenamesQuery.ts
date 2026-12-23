import { graphql } from "react-relay";

/**
 * The names staff combined for a brand, each with the retailer row it counts
 * under in reports. Lists that filter by retailer in the browser need it: their
 * rows still carry the name as typed.
 */
export const RetailerRenamesQuery = graphql`
  query RetailerRenamesQuery($tenantId: ID!) {
    retailerRenames(tenantId: $tenantId) {
      name
      retailer
      wholeChain
    }
  }
`;
