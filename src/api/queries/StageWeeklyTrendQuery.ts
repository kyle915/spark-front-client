import { graphql } from "react-relay";

/**
 * Weekly rows behind the main chart when the page covers only 7 days: six
 * full weeks plus the week in progress, on the same channel and territory as
 * the tiles. The tiles and ranked lists keep covering exactly the 7 days.
 * Both sides are asked for by date, so each week lines up with the same
 * weekdays seven weeks earlier.
 */
export const StageWeeklyTrendQuery = graphql`
  query StageWeeklyTrendQuery(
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
      byWeek {
        weekStart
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
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
    }
    currentConversion: tenantConversionKpis(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      channel: $channel
    ) {
      byWeek {
        weekStart
        sold
        base
        recaps
        events
        pct
      }
    }
    priorConversion: tenantConversionKpis(
      tenantId: $tenantId
      startDate: $priorStartDate
      endDate: $priorEndDate
      states: $states
      chains: $chains
      channel: $channel
    ) @include(if: $hasPrior) {
      byWeek {
        weekStart
        sold
        base
        recaps
        events
        pct
      }
    }
  }
`;
