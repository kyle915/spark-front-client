import { graphql } from "react-relay";

export const PilotQueriesBuyerReportPageQuery = graphql`
  query PilotQueriesBuyerReportPageQuery(
    $periodStart: String
    $periodEnd: String
    $retailerFilter: String
    $marketFilter: String
    $providerUuid: String
    $states: [String!]
    $chains: [String!]
  ) {
    workspaceOverview {
      tenantName
      isBrandAdmin
      canEditBrandOps
      canApproveSpend
      canManagePos
      buyerWeeklyDigestEnabled
      buyerDigestRecipientEmails
      viewerProviderUuid
      providers {
        uuid
        name
      }
      members {
        uuid
        userId
        email
        fullName
        workspaceRole
        status
      }
    }
    weeklyBuyerStoreReport(
      periodStart: $periodStart
      periodEnd: $periodEnd
      retailerFilter: $retailerFilter
      marketFilter: $marketFilter
      providerUuid: $providerUuid
      states: $states
      chains: $chains
    ) {
      periodStart
      periodEnd
      posAvailable
      totalVisits
      totalSupportedCost
      planGated
      planUpgradeMessage
      requiredPlan
      rows {
        storeKey
        storeLabel
        retailerBanner
        market
        providers
        visitCount
        supportedBrandCost
        totalBrandCost
        hasIncompleteCost
        samplesDistributed
        repObservedUnits
        matchedRegisterUnits
        adjustedRegisterUnits
        posCoverageLabel
        recommendationId
        recommendationCode
        recommendationSummary
        currentActionUuid
        currentActionType
        currentActionStatus
        currentActionOwner
        currentActionProvider
      }
    }
    storeRecommendationActions {
      uuid
      findingId
      findingCode
      findingScopeKey
      storeKey
      storeLabel
      actionType
      status
      providerUuid
      providerName
      previousProviderName
      ownerEmail
      targetDate
      dueDate
      holdReason
      nextReviewDate
      providerResponseStatus
      providerResponseNote
      restockVerificationMethod
      restockVerificationNote
      submissionCode
      linkedRequestUuid
      outcomeVisitUuid
      decisionSnapshotJson
      outcomeSummaryJson
      historyLogJson
      createdAt
    }
  }
`;
