import { graphql } from "react-relay";

/**
 * Slim scalar header query for Program Reports (`SparkReports.tsx`).
 * Replaces 4× full `EventDashboardQuery` calls (current + 3 prior metric
 * deltas) with ONE lightweight query that fetches only scalar headline metrics
 * and — only when `comparePrior` is enabled — an aliased `priorDashboard` in
 * the same GraphQL round-trip.
 */
export const ProgramReportHeaderQuery = graphql`
  query ProgramReportHeaderQuery(
    $tenantId: ID!
    $startDate: String!
    $endDate: String!
    $states: [String!]
    $chains: [String!]
    $includeChannelSplit: Boolean!
    $filters: EventDashboardFiltersInput
    $priorFilters: EventDashboardFiltersInput
    $comparePrior: Boolean!
  ) {
    eventDashboard(filters: $filters) {
      metrics {
        totalEvents
        consumersSampled
        brandAwareness
        purchaseIntent
        brandAwarenessBase
        purchaseIntentBase
      }
      performanceInsights {
        willingToPurchase
        knewAboutBrand
      }
    }
    priorDashboard: eventDashboard(filters: $priorFilters)
      @include(if: $comparePrior) {
      metrics {
        totalEvents
        consumersSampled
        brandAwareness
        purchaseIntent
        brandAwarenessBase
        purchaseIntentBase
      }
      performanceInsights {
        willingToPurchase
        knewAboutBrand
      }
    }
    tenantChannelSplit(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) @include(if: $includeChannelSplit) {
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
