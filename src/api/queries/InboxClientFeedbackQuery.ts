import { graphql } from "react-relay";

/**
 * Slim query for the Client Feedback stream inside the unified Inbox & Activity hub.
 * Uses the server `hasClientFeedback: true` filter so only recaps with recorded
 * client sign-off / feedback are returned (sorted newest sign-off first).
 */
export const InboxClientFeedbackQuery = graphql`
  query InboxClientFeedbackQuery($tenantId: ID, $first: Int = 50) {
    customRecaps(
      first: $first
      filters: {
        tenantId: $tenantId
        hasClientFeedback: true
        archived: false
      }
    ) {
      totalCount
      edges {
        node {
          id
          uuid
          name
          eventDate
          eventRetailer
          eventState
          heroImageUrl
          consumersSampled
          soldUnits
          clientSignoffStatus
          clientSignoffComment
          clientSignoffAt
          clientSignoffResolutionNote
          clientSignoffResolvedAt
          clientSignoffResolvedBy
        }
      }
    }
    recaps(
      first: $first
      filters: {
        tenantId: $tenantId
        hasClientFeedback: true
        archived: false
      }
    ) {
      totalCount
      edges {
        node {
          id
          uuid
          name
          eventDate
          eventRetailer
          eventState
          heroFile {
            file
          }
          totalEngagements
          productsSold
          clientSignoffStatus
          clientSignoffComment
          clientSignoffAt
          clientSignoffResolutionNote
          clientSignoffResolvedAt
          clientSignoffResolvedBy
        }
      }
    }
  }
`;
