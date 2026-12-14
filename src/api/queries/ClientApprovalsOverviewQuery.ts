import { graphql } from "react-relay";

/**
 * Single composite GraphQL query hydrating the Relay store for Client Approvals
 * (`/my-approvals` and Client Home's embedded Approvals drawer) in 1 HTTP POST:
 *   1. `recapListKinds` (exact mirror of `RecapListKindsQuery`)
 *   2. `recaps` (exact mirror of `RecapsListQuery`)
 *   3. `customRecaps` (exact mirror of `CustomRecapsListQuery`)
 *
 * Every root field argument and selection mirrors its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so child queues read synchronously from
 * the Relay normalized store without firing a 3-query cold-mount waterfall.
 */
export const ClientApprovalsOverviewQuery = graphql`
  query ClientApprovalsOverviewQuery(
    $tenantId: ID
    $first: Int
    $recapFilters: RecapFiltersInput
    $customRecapFilters: CustomRecapFiltersInput
  ) {
    recapListKinds(tenantId: $tenantId) {
      hasLegacy
      hasCustom
    }
    recaps(first: $first, filters: $recapFilters) {
      totalCount
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        cursor
        node {
          id
          uuid
          name
          approved
          approvedAt
          approvedBy {
            firstName
            lastName
            email
          }
          shareToken
          sharedAt
          archivedAt
          createdAt
          submittedAt
          totalEngagements
          productsSold
          totalCansSold
          totalPacksSold
          accountSpendAmount
          externalBaName
          recapFilesCount
          recapPhotosCount
          heroFile {
            file
          }
          eventId
          eventDate
          eventRetailer
          eventState
          requestUuid
          requestTypeName
          recapType
          ambassador {
            id
            user {
              firstName
              lastName
            }
          }
        }
      }
    }
    customRecaps(first: $first, filters: $customRecapFilters) {
      totalCount
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        cursor
        node {
          id
          uuid
          name
          createdAt
          totalEngagements
          approved
          approvedAt
          approvedBy {
            firstName
            lastName
            email
          }
          isThirdParty
          excludeFromAggregates
          sourceLabel
          coActivation {
            brandNames
          }
          storeMappingStatus
          shareToken
          sharedAt
          archivedAt
          eventId
          eventDate
          eventAddress
          eventRetailer
          eventState
          ambassador {
            id
            user {
              firstName
              lastName
            }
          }
          customRecapTemplate {
            id
            name
          }
          recapType
          soldUnits
          consumersSampled
          isDryDemo
          peopleEngaged
          heroImageUrl
          customRecapFilesCount
          customRecapPhotosCount
          accountSpend
          baDisplayName
        }
      }
    }
  }
`;
