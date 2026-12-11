import { graphql } from "react-relay";

/**
 * Single combined GraphQL query for ProgramPerformanceStageInner — replaces
 * 3 sequential Suspense round-trips (`currentBreakdown`, `priorBreakdown`,
 * and `tenantConversionKpis`) with 1 parallel server execution.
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
      byStore {
        label
        kind
        consumers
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
