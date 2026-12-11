import { graphql } from "react-relay";

export const PilotQueriesDemoCostsPageQuery = graphql`
  query PilotQueriesDemoCostsPageQuery(
    $groupBy: String!
    $periodStart: String
    $periodEnd: String
    $providerUuid: String
    $states: [String!]
    $chains: [String!]
  ) {
    workspaceOverview {
      tenantName
      isBrandAdmin
      canViewConsolidated
      canEditFinance
      canApproveSpend
      providers {
        uuid
        name
      }
    }
    brandCostDashboard(
      groupBy: $groupBy
      periodStart: $periodStart
      periodEnd: $periodEnd
      providerUuid: $providerUuid
      states: $states
      chains: $chains
    ) {
      groupBy
      planGated
      planUpgradeMessage
      requiredPlan
      agreements {
        uuid
        providerUuid
        providerName
        name
        contractedDemoFee
        includedHours
        extraHourRate
        mileageRate
        adminFeePercent
        adminFeeBases
        taxPercent
      }
      rollups {
        key
        label
        visitCount
        completeVisitCount
        incompleteVisitCount
        totalCost
        knownTotalCost
        supportedCost
        invoicedCost
        paidCost
        estimatedCost
        hasIncompleteCosts
        costPerSample
        costPerObservedUnit
      }
    }
    canonicalVisits(
      periodStart: $periodStart
      periodEnd: $periodEnd
      providerUuid: $providerUuid
    ) {
      uuid
      storeKey
      storeLabel
      chainLabel
      market
      visitDate
      shiftKey
      status
      primaryProviderName
      excludeFromAggregates
      samplesDistributed
      consumersSampled
      repObservedUnits
      totalCost
      supportedCost
      isCostIncomplete
      settlementStatus
      evidenceStatus
      costPerSample
      costPerObservedUnit
      efficiencyWithheldReason
      submissions {
        uuid
        providerName
        sourceKind
        providerEventId
        recapStatus
        excludeFromAggregates
        version
        samplesDistributed
        consumersSampled
        repObservedUnits
      }
      costLines {
        uuid
        category
        sourceType
        description
        amount
        isConfirmedZero
        settlementStatus
        evidenceStatus
        allocationPercentage
        providerName
        evidenceCount
        hasUnitemizedProof
        evidences {
          uuid
          label
          proofUrl
          verifiedAmount
          isItemized
        }
      }
    }
  }
`;
