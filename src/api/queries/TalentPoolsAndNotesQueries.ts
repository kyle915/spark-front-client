import { graphql } from "react-relay";

export const TalentPoolsQuery = graphql`
  query TalentPoolsAndNotesQueriesPoolsQuery($tenantId: ID, $search: String) {
    groupTypes(first: 20) {
      edges {
        node {
          id
          uuid
          name
        }
      }
    }
    ambassadorGroups(
      first: 50
      filters: { tenantId: $tenantId, search: $search }
    ) {
      edges {
        node {
          id
          uuid
          name
          description
          private
          tenantId
          createdAt
          groupType {
            id
            name
          }
          members {
            id
            uuid
            user {
              id
              uuid
              firstName
              lastName
              email
            }
            ambassador {
              id
              uuid
            }
          }
        }
      }
    }
  }
`;

export const InvitedGroupsByJobQuery = graphql`
  query TalentPoolsAndNotesQueriesInvitedGroupsQuery(
    $tenantId: ID
    $jobId: ID
    $jobUuid: ID
  ) {
    invitedGroupsByJob(
      first: 30
      filters: { tenantId: $tenantId, jobId: $jobId, jobUuid: $jobUuid }
    ) {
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
    ambassadorGroups(first: 50, filters: { tenantId: $tenantId }) {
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

export const AmbassadorNotesReviewsQuery = graphql`
  query TalentPoolsAndNotesQueriesNotesReviewsQuery(
    $ambassadorId: ID!
    $tenantId: ID
  ) {
    ambassadorNotes(
      first: 50
      filters: { ambassadorId: $ambassadorId, tenantId: $tenantId }
    ) {
      edges {
        node {
          id
          uuid
          note
          createdAt
          updatedAt
        }
      }
    }
    ambassadorReviews(
      first: 50
      filters: { ambassadorId: $ambassadorId, tenantId: $tenantId }
    ) {
      edges {
        node {
          id
          uuid
          score
          review
          createdAt
        }
      }
    }
  }
`;

export const AmbassadorAvailabilityQuery = graphql`
  query TalentPoolsAndNotesQueriesAvailabilityQuery($ambassadorId: ID!) {
    ambassadorAvailability(ambassadorId: $ambassadorId) {
      id
      uuid
      isRecurring
      weekday
      weekdayLabel
      date
      startTime
      endTime
      isBlackout
      note
    }
  }
`;
