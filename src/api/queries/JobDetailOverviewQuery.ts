import { graphql } from "react-relay";

/**
 * Composite Relay store hydrator for `/job/view/:uuid` (`SparkJobDetail`).
 * Combines the above-fold mount slices into one GraphQL POST:
 *   1. `jobs(first, filters)` — mirrors `JobsQuery`
 *   2. `jobApplications(jobId)` — mirrors `JobApplicationsQuery`
 *   3. `invitedGroupsByJob` + `ambassadorGroups` — mirrors `InvitedGroupsByJobQuery`
 *
 * Every field argument and selection mirrors its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so child sections read synchronously from
 * the Relay store without firing parallel cold-mount waterfalls.
 */
export const JobDetailOverviewQuery = graphql`
  query JobDetailOverviewQuery(
    $first: Int
    $filters: JobFiltersInput
    $tenantId: ID
    $jobId: ID!
    $jobUuid: ID
    $includeJobs: Boolean!
    $includeJobScoped: Boolean!
    $includeAdminPools: Boolean!
  ) {
    jobs(first: $first, filters: $filters) @include(if: $includeJobs) {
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
          __typename
          id
          uuid
          name
          code
          startDate
          endDate
          public
          closed
          ongoing
          national
          lifecycleStatus
          postedAt
          tenantId
          coordinates
          jobTitle {
            __typename
            id
            name
          }
          otherTitle {
            __typename
            id
          }
          event {
            __typename
            id
            uuid
            name
            request {
              id
            }
          }
          rate {
            __typename
            id
          }
          description
          address
          briefing {
            title
            body
            templateUuid
            attachments {
              uuid
              name
              url
              contentType
              size
            }
          }
        }
      }
    }
    jobApplications(jobId: $jobId) @include(if: $includeJobScoped) {
      uuid
      status
      note
      appliedAt
      decidedAt
      ambassadorId
      ambassadorFirstName
      ambassadorLastName
      ambassadorEmail
      ambassadorPhone
      ambassadorImage
      ambassadorUuid
    }
    invitedGroupsByJob(
      first: 30
      filters: { tenantId: $tenantId, jobId: $jobId, jobUuid: $jobUuid }
    ) @include(if: $includeAdminPools) {
      edges {
        node {
          id
          uuid
          name
          members {
            id
          }
        }
      }
    }
    ambassadorGroups(first: 50, filters: { tenantId: $tenantId })
      @include(if: $includeAdminPools) {
      edges {
        node {
          id
          uuid
          name
          members {
            id
          }
        }
      }
    }
  }
`;
