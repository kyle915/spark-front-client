import { graphql } from "react-relay";

/**
 * Single composite GraphQL query hydrating the Relay store for Admin Approvals
 * (`/approvals`) in 1 HTTP POST:
 *   1. `queueRequests: requests(...)` (exact mirror of `ApprovalsListQuery` for pending/queue)
 *   2. `decidedRequests: requests(...)` (exact mirror of `ApprovalsListQuery` for approved/declined)
 *   3. `opsCleanRecapQueue(...) @include(if: $includeOpsCleanQueue)` (exact mirror of
 *      `OpsCleanRecapQueueQuery`, gated on `isAdmin` so client users never trigger
 *      staff-only GraphQL permission errors)
 *
 * Every root field argument and selection mirrors its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so `ApprovalsInner` and `OpsCleanQueueInner`
 * read synchronously from the Relay store without firing a cold-mount waterfall.
 */
export const AdminApprovalsOverviewQuery = graphql`
  query AdminApprovalsOverviewQuery(
    $first: Int
    $queueFilters: RequestFiltersInput
    $decidedFilters: RequestFiltersInput
    $includeOpsCleanQueue: Boolean!
    $perTenantLimit: Int = 50
    $maxTenants: Int = 50
  ) {
    queueRequests: requests(first: $first, filters: $queueFilters) {
      edges {
        node {
          id
          uuid
          tenantId
          name
          address
          coordinates
          date
          startTime
          endTime
          productNames
          createdAt
          updatedAt
          status {
            id
            name
            slug
          }
          market
          location {
            id
            name
          }
          state {
            id
            code
          }
          retailer {
            id
            name
            location {
              id
              name
              state {
                id
                code
              }
            }
          }
          client {
            id
            name
          }
          distributor {
            id
            name
          }
          requestType {
            id
            name
          }
        }
      }
    }
    decidedRequests: requests(first: $first, filters: $decidedFilters) {
      edges {
        node {
          id
          uuid
          tenantId
          name
          address
          coordinates
          date
          startTime
          endTime
          productNames
          createdAt
          updatedAt
          status {
            id
            name
            slug
          }
          market
          location {
            id
            name
          }
          state {
            id
            code
          }
          retailer {
            id
            name
            location {
              id
              name
              state {
                id
                code
              }
            }
          }
          client {
            id
            name
          }
          distributor {
            id
            name
          }
          requestType {
            id
            name
          }
        }
      }
    }
    opsCleanRecapQueue(
      perTenantLimit: $perTenantLimit
      maxTenants: $maxTenants
    ) @include(if: $includeOpsCleanQueue) {
      tenantId
      tenantName
      cleanCount
      needsEyesCount
      totalPendingCount
      oldestPendingDays
      sampleRecapUuids
    }
  }
`;
