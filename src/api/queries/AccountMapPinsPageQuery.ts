import { graphql } from "react-relay";

/**
 * Lightweight follow-up page query for Account Map (`offset > 0`).
 *
 * Omits `accountMapPinTotal` and `accountMapCoverage` (already fetched on
 * page 0) so follow-up pages only read the pin slice.
 */
export const AccountMapPinsPageQuery = graphql`
  query AccountMapPinsPageQuery($tenantId: ID, $first: Int, $offset: Int) {
    accountMapPins(tenantId: $tenantId, first: $first, offset: $offset) {
      id
      name
      address
      lat
      lng
      statusSlug
      date
      retailerName
      locationName
      stateCode
      coverageClass
      visitCount
      planned
      storeKey
      locationSource
      lastVisitDate
    }
  }
`;
