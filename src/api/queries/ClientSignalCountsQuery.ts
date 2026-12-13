import { graphql } from "react-relay";

/**
 * Lightweight badge counts for Client Home's Field Signals ledger
 * (OOS Radar, Reorder Leads & Notes, Shared Deck Activity). Replaces 3 hidden
 * probe components firing 4 full GraphQL queries on cold Home mount.
 */
export const ClientSignalCountsQuery = graphql`
  query ClientSignalCountsQuery(
    $tenantId: ID
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    clientSignalCounts(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      oosCount
      leadsCount
      deckActivityCount
    }
  }
`;
