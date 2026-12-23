import { graphql } from "react-relay";

/**
 * The program's totals for the page's dates, beside the dates before them,
 * and the same dates by calendar month (counted by event date).
 */
export const ProgramTotalsQuery = graphql`
  query ProgramTotalsQuery(
    $tenantId: ID!
    $startDate: String!
    $endDate: String!
    $priorStartDate: String!
    $priorEndDate: String!
    $states: [String!]
    $chains: [String!]
  ) {
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      total
      events
      recaps
      byMonth {
        monthStart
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
    ) {
      total
      events
      recaps
    }
    tenantKpiComparison(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      currentLabel
      previousLabel
      current {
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
          cansSold
          packsSold
          dryDemos
          dryPeopleEngaged
          firstTimeConsumers
          firstTimeBase
          brandAwareConsumers
          willingToPurchase
        }
      }
      previous {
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
          cansSold
          packsSold
          dryDemos
          dryPeopleEngaged
          firstTimeConsumers
          firstTimeBase
          brandAwareConsumers
          willingToPurchase
        }
      }
      months {
        month
        recaps
        engagements
        samples
      }
    }
    tenantConversionKpis(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      byMonth {
        monthStart
        sold
        base
        pct
      }
    }
  }
`;
