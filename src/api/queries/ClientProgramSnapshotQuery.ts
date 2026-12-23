import { graphql } from "react-relay";

/**
 * Single combined GraphQL query for ClientProgramSnapshot (current + prior
 * eventDashboard metrics, plus optional tenantConversionKpis and upcoming
 * 90-day tenantRequestsRollup). When mounted on Client Home Overview with
 * `hideDuplicateKpis` enabled (`includeKpiSnapshot: false`), skips the
 * redundant `tenantConversionKpis` and `tenantRequestsRollup` fields already
 * loaded by ProgramPerformanceStage and WeekAheadPanel.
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
    $includeKpiSnapshot: Boolean!
  ) {
    currentDashboard: eventDashboard(filters: $currentFilters) {
      metrics {
        totalEvents
        consumersSampled
        purchaseIntent
        purchaseIntentBase
      }
      performanceInsights {
        willingToPurchase
      }
    }
    priorDashboard: eventDashboard(filters: $priorFilters) {
      metrics {
        totalEvents
        consumersSampled
        purchaseIntent
        purchaseIntentBase
      }
      performanceInsights {
        willingToPurchase
      }
    }
    tenantConversionKpis(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) @include(if: $includeKpiSnapshot) {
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
    ) @include(if: $includeKpiSnapshot) {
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
