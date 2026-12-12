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
    }
  }
`;
