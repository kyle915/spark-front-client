import { graphql } from "react-relay";

/**
 * Single composite GraphQL query that hydrates Relay's normalized store for
 * both Master Tracker mount slices in 1 network round-trip:
 *   1. `requests(first, after, q, filters: $listFilters)` — mirrors `TrackerListQuery`
 *   2. `trackerStatusCounts(filters: $countsFilters, q)` — mirrors `TrackerStatusCountsQuery`
 *
 * Every field argument and selection matches its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so both the status counts bar and the
 * requests table read synchronously from the Relay store on initial `/requests`
 * mount with 1 POST.
 */
export const MasterTrackerOverviewQuery = graphql`
  query MasterTrackerOverviewQuery(
    $first: Int
    $after: String
    $q: String
    $listFilters: RequestFiltersInput
    $countsFilters: RequestFiltersInput
  ) {
    requests(first: $first, after: $after, q: $q, filters: $listFilters) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          id
          uuid
          name
          date
          startTime
          endTime
          address
          market
          schedulingStatus
          isNonActiveProductRequired
          activationPlan {
            id
            name
          }
          retailer {
            id
            name
          }
          requestType {
            id
            name
          }
          productNames
          openShiftsOpen
          openShiftsTotal
          openShiftsTooltip
          status {
            id
            name
            slug
          }
          rmmAsigned {
            id
            firstName
            lastName
          }
          event {
            id
            uuid
            date
            startTime
            assignedAmbassadorsCount
            confirmedAmbassadorsCount
          }
          recapsFiledCount
          recapEventUuid
          eventsCount
          recapDismissed
        }
      }
    }
    trackerStatusCounts(filters: $countsFilters, q: $q) {
      total
      buckets {
        slug
        count
      }
      marketCodes
    }
  }
`;
