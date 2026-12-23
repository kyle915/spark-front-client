import { graphql } from "react-relay";

/**
 * Single combined GraphQL query for ProgramPerformanceStageInner — replaces
 * sequential Suspense round-trips (`currentBreakdown`, `priorBreakdown`,
 * `ConsumerBreakdownQuery` weekly/state/store splits, and `tenantConversionKpis`)
 * with 1 parallel server execution so the initial chart renders without a
 * second Suspense waterfall.
 */
export const ProgramPerformanceStageQuery = graphql`
  query ProgramPerformanceStageQuery(
    $tenantId: ID!
    $startDate: String!
    $endDate: String!
    $priorStartDate: String!
    $priorEndDate: String!
    $hasPrior: Boolean!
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
      approvedRecaps
      approvedEvents
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byMonth {
        monthStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byStore {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byState {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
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
      approvedRecaps
      approvedEvents
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byMonth {
        monthStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byStore {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byState {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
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
      events
      previousEvents
      sparseNote
      currentLabel
      previousLabel
      byWeek {
        weekStart
        sold
        base
        recaps
        events
        pct
      }
      byMonth {
        monthStart
        sold
        base
        recaps
        events
        pct
      }
      previousByWeek {
        weekStart
        sold
        base
        recaps
        events
        pct
      }
      previousByMonth {
        monthStart
        sold
        base
        recaps
        events
        pct
      }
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
      totalEvents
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
  }
`;
