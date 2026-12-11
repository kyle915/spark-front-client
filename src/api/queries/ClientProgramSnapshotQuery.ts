import { graphql } from "react-relay";

/**
 * Single combined GraphQL query for ClientProgramSnapshot (current + prior
 * eventDashboard metrics, tenantConversionKpis, and upcoming 90-day
 * tenantRequestsRollup) — eliminates 4 sequential Suspense round-trips on
 * Client Home while fetching only the scalar KPI fields rendered by the card.
 */
export const ClientProgramSnapshotQuery = graphql`
  query ClientProgramSnapshotQuery(
    $tenantId: ID!
    $currentFilters: EventDashboardFiltersInput
    $priorFilters: EventDashboardFiltersInput
    $startDate: String!
    $endDate: String!
    $upcomingStartDate: Date
    $upcomingEndDate: Date
    $states: [String!]
    $chains: [String!]
  ) {
    currentDashboard: eventDashboard(filters: $currentFilters) {
      metrics {
        totalEvents
        consumersSampled
        purchaseIntent
        purchaseIntentBase
      }
    }
    priorDashboard: eventDashboard(filters: $priorFilters) {
      metrics {
        totalEvents
        consumersSampled
        purchaseIntent
        purchaseIntentBase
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
      recaps
      previousRecaps
    }
    tenantRequestsRollup(
      tenantId: $tenantId
      startDate: $upcomingStartDate
      endDate: $upcomingEndDate
      dateField: "date"
      states: $states
      chains: $chains
    ) {
      byDay {
        date
        count
      }
      topRetailers {
        name
        count
      }
    }
  }
`;
