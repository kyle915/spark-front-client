import { graphql } from "react-relay";

export const PilotQueriesFinanceQueuePageQuery = graphql`
  query PilotQueriesFinanceQueuePageQuery(
    $exceptionType: String
    $status: String
    $providerUuid: String
    $periodStart: String
    $periodEnd: String
  ) {
    workspaceOverview {
      tenantName
      isBrandAdmin
      canEditFinance
      members {
        uuid
        userId
        email
        fullName
        workspaceRole
        status
      }
      providers {
        uuid
        name
      }
    }
    financeExceptionQueue(
      exceptionType: $exceptionType
      status: $status
      providerUuid: $providerUuid
      periodStart: $periodStart
      periodEnd: $periodEnd
    ) {
      planGated
      planUpgradeMessage
      requiredPlan
      exceptions {
        uuid
        exceptionType
        severity
        status
        affectedAmount
        sourceLabel
        explanation
        visitUuid
        storeLabel
        visitDate
        costLineUuid
        providerName
        ownerUserId
        ownerEmail
        clarificationNote
        resolutionReason
        createdAt
        disputePack {
          summary
          source
          facts
          suggestedNextStep
        }
        audits {
          uuid
          actorEmail
          action
          note
          createdAt
        }
      }
      operationalNotices {
        id
        kind
        status
        detail
        eventId
        createdAt
      }
    }
    canonicalVisits(periodStart: $periodStart, periodEnd: $periodEnd) {
      uuid
      storeLabel
      visitDate
    }
  }
`;
