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
  ) {
    currentBreakdown: tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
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
  }
`;
