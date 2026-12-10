import { graphql } from "react-relay";

export const PilotQueriesRetailerPosPageQuery = graphql`
  query PilotQueriesRetailerPosPageQuery(
    $periodStart: String
    $periodEnd: String
    $contributionPerUnit: String
    $states: [String!]
    $chains: [String!]
  ) {
    workspaceOverview {
      tenantName
      defaultContributionPerUnit
      canManagePos
      stores {
        id
        name
        subtitle
      }
      products {
        id
        name
        subtitle
      }
    }
    posAutomationWorkspace {
      presets {
        key
        label
        columnMapJson
        defaultBanner
      }
      feeds {
        uuid
        retailerBanner
        presetKey
        sourceKind
        ingestToken
        enabled
        defaultFeedCompleteness
        notes
        lastIngestedAt
        dropUrlPath
        emailDropAddress
        createdAt
      }
      recentDrops {
        uuid
        feedUuid
        retailerBanner
        status
        filename
        sourceFromEmail
        errorMessage
        salesImportUuid
        matchedRows
        unmatchedRows
        receivedAt
        processedAt
      }
    }
    retailerPosDashboard(
      periodStart: $periodStart
      periodEnd: $periodEnd
      contributionPerUnit: $contributionPerUnit
      states: $states
      chains: $chains
    ) {
      available
      unavailableMessage
      planGated
      planUpgradeMessage
      requiredPlan
      retailerBanners
      halo {
        available
        note
        baselineAvgUnits
        demoWeekLiftPct
        postDemoHaloPct
        matchedStores
        weeks {
          offset
          label
          avgUnits
          totalUnits
          storeWeeks
          liftPct
        }
      }
      matchedStoreSkuWeeks
      eligibleStoreSkuWeeks
      coverageRatio
      unmatchedRowCount
      missingRows {
        storeKey
        storeLabel
        productId
        productName
        weekStart
        status
      }
      repObservedUnits
      registerUnits
      crewPurchasedUnits
      adjustedRegisterUnits
      observedVsBaselineDiff
      incrementalLiftUnits
      incrementalContribution
      eligibleBrandCost
      roi
      liftWithheldReason
      roiWithheldReason
      imports {
        uuid
        retailerBanner
        periodStart
        periodEnd
        version
        isActiveVersion
        feedCompleteness
        filename
        totalRows
        matchedRows
        unmatchedRows
        createdAt
      }
      unmatchedRows {
        uuid
        rowNumber
        rawRetailer
        rawStoreId
        rawStoreName
        rawSku
        rawWeekStart
        registerUnits
        matchStatus
        matchNote
      }
      storeWeeks {
        storeKey
        storeLabel
        weekStart
        weekEnd
        demoCount
        sharedStoreWeek
        repObservedUnits
        registerUnits
        crewPurchasedUnits
        adjustedRegisterUnits
        observedVsBaselineDiff
        incrementalLiftUnits
        eligibleBrandCost
        incrementalContribution
        roi
        roiWithheldReason
        skuCellsJson
      }
    }
    canonicalVisits(periodStart: $periodStart, periodEnd: $periodEnd) {
      uuid
      storeKey
      storeLabel
      visitDate
    }
  }
`;
