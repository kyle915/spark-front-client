import { graphql } from "react-relay";

/**
 * The names behind one retailer row of the reports, what is already combined
 * into it, and the brand's other retailers (closest spelling first). Without
 * `retailer`, only the list of retailers. Counts cover all dates. Staff only.
 */
export const RetailerNamesQuery = graphql`
  query RetailerNamesQuery($tenantId: ID!, $retailer: String) {
    retailerNames(tenantId: $tenantId, retailer: $retailer) {
      retailer
      events
      recaps
      movesAsOne
      typedNames {
        name
        spellings
        events
        recaps
        movesWith
      }
      combined {
        uuid
        name
        canonicalName
        events
        recaps
      }
      retailers {
        name
        events
        recaps
      }
    }
  }
`;
