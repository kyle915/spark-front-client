import { graphql } from "react-relay";

/**
 * Deferred store-level field intelligence (OOS alerts, buyer reorder leads,
 * manager contacts, competitor promos). Kept separate from AccountMapQuery so
 * primary map pin rendering stays skinny and rolling deploys degrade gracefully.
 */
export const AccountMapStoreSignalsQuery = graphql`
  query AccountMapStoreSignalsQuery(
    $tenantId: ID
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
    $limit: Int
  ) {
    accountMapStoreSignals(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      limit: $limit
    ) {
      recapUuid
      storeKey
      storeName
      chain
      address
      city
      stateCode
      eventDate
      stockoutRisk
      reorderOpportunity
      managerContact
      managerNote
      competitorBrand
      competitorPromo
      rmmEmail
      distributorName
      photoUrl
    }
  }
`;
