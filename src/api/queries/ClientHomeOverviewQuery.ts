import { graphql } from "react-relay";

/**
 * Lean composite GraphQL query hydrating Relay's normalized store for the
 * above-the-fold Client Home Overview core slices in 1 network round-trip:
 *   - `tenantConsumerBreakdown` (current + prior)
 *   - `tenantConversionKpis`
 *   - `tenantChannelSplit`
 *
 * Mirrors `ProgramPerformanceStageQuery` variable-for-variable and field-for-field
 * (overviewCoverage.test.ts checks it), so the summary sentence, applicable KPIs,
 * and weekly chart render without a second request and without waiting on
 * deleted PR 2 widgets (`tenantWeeklySummary`, `clientSignalCounts`,
 * `programPacing`, `activationPlans`, `priorDashboard`) or below-the-fold
 * `customRecaps` photos and `tenantRequestsRollup` (which stream in their own
 * non-blocking Suspense boundaries).
 */
export const ClientHomeOverviewQuery = graphql`
  query ClientHomeOverviewQuery(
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
