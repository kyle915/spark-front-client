import { graphql } from "react-relay";

export const ClientLiveActivationsQuery = graphql`
  query ClientLiveActivationsQuery(
    $tenantId: ID
    $date: String
    $states: [String!]
    $chains: [String!]
  ) {
    clientLiveActivations(
      tenantId: $tenantId
      date: $date
      states: $states
      chains: $chains
    ) {
      date
      totalToday
      onFloorCount
      startingSoonCount
      wrappedCount
      states
      activations {
        eventUuid
        store
        retailerName
        city
        state
        startLocal
        endLocal
        clockInLocal
        status
      }
      photos {
        id
        url
        store
        state
        category
        eventDate
      }
    }
  }
`;
