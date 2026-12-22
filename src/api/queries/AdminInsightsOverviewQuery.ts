import { graphql } from "react-relay";

/**
 * Single composite GraphQL query hydrating the Relay store for Admin Insights
 * above the fold in 1 HTTP POST behind 1 <DashboardSkeleton />. Every field,
 * alias, and argument mirrors the child `store-or-network` queries so
 * ProgramPerformanceStage, ExecutiveInsightsStrip, WhatChangedLine, Callouts,
 * LatestMonthHighlight, StoreInsightsCards, and WeeklySummaryCard read
 * synchronously from the store without triggering a waterfall.
 */
export const AdminInsightsOverviewQuery = graphql`
  query AdminInsightsOverviewQuery(
    $tenantId: ID!
    $startDate: String!
    $endDate: String!
    $priorStartDate: String!
    $priorEndDate: String!
    $hasPrior: Boolean!
    $comparisonPeriod: String!
    $highlightMonth: String!
    $includeNarration: Boolean!
    $states: [String!]
    $chains: [String!]
    $channel: String
  ) {
    currentBreakdown: tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      channel: $channel
    ) {
      total
      recaps
      events
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
      }
      byStore {
        label
        kind
        consumers
        recaps
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
      }
      byState {
        label
        kind
        consumers
        recaps
      }
    }
    priorBreakdown: tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $priorStartDate
      endDate: $priorEndDate
      states: $states
      chains: $chains
      channel: $channel
    ) @include(if: $hasPrior) {
      total
      recaps
      events
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
      }
      byStore {
        label
        kind
        consumers
        recaps
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
      }
      byState {
        label
        kind
        consumers
        recaps
      }
    }
    tenantConversionKpis(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      channel: $channel
    ) {
      sold
      engagements
      pct
      previousSold
      previousEngagements
      previousPct
      drySold
      dryEngagements
      dryRecaps
      unpairedDryRecaps
      recaps
      previousRecaps
      sparseNote
      currentLabel
      previousLabel
    }
    tenantChannelSplit(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      hasMultipleChannels
      retailRecaps
      onpremRecaps
      fieldRecaps
      totalRecaps
      storeEvents
      storeSampled
      storeUnitsSold
      storeConversionBase
      storeConversionPct
      storeDoorsHit
      retailEvents
      retailSampled
      retailUnitsSold
      retailConversionPct
      retailDoorsHit
      onpremEvents
      onpremSampled
      onpremUnitsSold
      onpremConversionPct
      onpremAccountSpend
      onpremAccountsHit
      fieldEvents
      fieldSampled
      fieldPeopleEngaged
      fieldHours
      fieldSamplesPerHour
      fieldAvgPerEvent
      fieldPurchaseIntentPct
      fieldVenuesHit
    }
    tenantActivationBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
    ) {
      startDate
      endDate
      buckets {
        key
        label
        count
      }
    }
    tenantFieldCadence(tenantId: $tenantId) {
      scheduledNext7
      approvedRecapsLast7
      scheduleStart
      scheduleEnd
      approvedStart
      approvedEnd
    }
    tenantKpiComparison(tenantId: $tenantId, period: $comparisonPeriod) {
      period
      currentLabel
      previousLabel
      sparseNote
      current {
        events
        recaps
        consumersReached
        samplesDistributed
        productsSold
        cansSold
        packsSold
        totalEngagements
        firstTimeConsumers
        brandAwareConsumers
        willingToPurchase
        program {
          recaps
          demos
          consumersSampled
          unitsSold
          cansSold
          packsSold
          conversionPct
          dryDemos
          dryPeopleEngaged
          firstTimeConsumers
          firstTimeBase
          brandAwareConsumers
          willingToPurchase
        }
      }
      previous {
        events
        recaps
        consumersReached
        samplesDistributed
        productsSold
        cansSold
        packsSold
        totalEngagements
        firstTimeConsumers
        brandAwareConsumers
        willingToPurchase
        program {
          recaps
          demos
          consumersSampled
          unitsSold
          cansSold
          packsSold
          conversionPct
          dryDemos
          dryPeopleEngaged
          firstTimeConsumers
          firstTimeBase
          brandAwareConsumers
          willingToPurchase
        }
      }
    }
    tenantSkuPulse(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
    ) {
      mode
      totalSamples
      items {
        product
        samples
      }
    }
    tenantWhatChanged(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      text
      source
      previousStartDate
      previousEndDate
      conversionDeltaPts
      drivers {
        dimension
        key
        label
        metric
        delta
        priorValue
        currentValue
        direction
        shareOfChangePct
      }
    }
    tenantCallouts(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      key
      kind
      text
      numbers {
        label
        value
      }
      link {
        store
        state
        startDate
        endDate
      }
    }
    monthHighlight(tenantId: $tenantId, month: $highlightMonth) {
      month
      label
      caption
      captionSource
      recaps
      store {
        storeKey
        name
        market
        conversion
        consumers
        unitsSold
        recaps
        recapUuid
        recapKind
        linkedConsumers
        linkedUnitsSold
      }
      quote {
        text
        recapUuid
        recapKind
      }
      photo {
        url
        category
        recapUuid
      }
    }
    tenantStoreInsights(tenantId: $tenantId) @include(if: $includeNarration) {
      recommendations {
        id
        kind
        code
        subject
        text
        periodStart
        periodEnd
        isDraft
        scopeKey
        visitCount
        comparisonPeriod
        supportedCost
        adjustedPosUnits
        eligibleStores {
          storeKey
          storeLabel
        }
        currentActionUuid
        currentActionType
        currentActionStatus
        currentActionOwner
        currentActionProvider
      }
      alerts {
        id
        kind
        code
        subject
        text
        periodStart
        periodEnd
        isDraft
        scopeKey
        visitCount
        comparisonPeriod
      }
    }
    tenantWeeklySummary(tenantId: $tenantId) @include(if: $includeNarration) {
      weekStart
      weekEnd
      text
      isDraft
      reviewedAt
    }
  }
`;
