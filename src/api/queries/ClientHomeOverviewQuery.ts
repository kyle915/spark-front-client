import { graphql } from "react-relay";

/**
 * Lean composite GraphQL query hydrating Relay's normalized store for the
 * above-the-fold Client Home Overview core slices in 1 network round-trip:
 *   - `tenantConsumerBreakdown` (current + prior)
 *   - `tenantConversionKpis`
 *   - `tenantChannelSplit`
 *
 * Mirrors `ProgramPerformanceStageQuery` variable-for-variable so the summary
 * sentence, applicable KPIs, and weekly chart render without waiting on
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
  }
`;
