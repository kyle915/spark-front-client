import { graphql } from "react-relay";

/**
 * Request rows for a single Activation Plan detail page (Roster, Calendar & Map).
 */
export const PlanRequestsQuery = graphql`
  query PlanRequestsQuery(
    $first: Int
    $q: String
    $filters: RequestFiltersInput
  ) {
    requests(first: $first, q: $q, filters: $filters) {
      edges {
        node {
          id
          uuid
          name
          date
          startTime
          endTime
          address
          coordinates
          casesToBeShipped
          onsitePoc
          baCount
          loadInTime
          eventAssetsNeeded
          additionalTeamDetails
          notes
          caseDropProofToken
          carrierTrackingUrl
          caseDropDeliveryProof {
            confirmedAt
            recipientName
            note
            photoUrl
          }
          retailerName
          productNames
          schedulingStatus
          recapEventUuid
          timezone {
            code
          }
          status {
            id
            name
            slug
          }
          retailer {
            id
            name
          }
          location {
            id
            name
          }
          state {
            id
            code
          }
          requestType {
            id
            name
          }
          event {
            id
            date
            assignedAmbassadorsCount
            confirmedAmbassadorsCount
          }
          recapsFiledCount
        }
      }
    }
  }
`;
