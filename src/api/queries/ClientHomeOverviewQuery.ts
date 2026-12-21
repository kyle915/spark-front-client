import { graphql } from "react-relay";

/**
 * Single composite GraphQL query that hydrates Relay's normalized store for
 * all 7 root slices of Client Home Overview in 1 network round-trip:
 *   1. ProgramPerformanceStage (`tenantConsumerBreakdown` current + prior,
 *      `tenantConversionKpis`, `tenantChannelSplit`)
 *   2. ClientProgramSnapshot (`eventDashboard` current + prior metrics)
 *   3. WeeklySummaryCard (`tenantWeeklySummary`)
 *   4. ClientFieldProofStrip (`customRecaps` field photography)
 *   5. ClientRecommendedActionsWorkbench (`clientSignalCounts`)
 *   6. ProgramPacingBar (`programPacing`, `activationPlans`)
 *   7. WeekAheadPanel (`tenantRequestsRollup`)
 *
 * Every field argument and selection mirrors its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so child panels read synchronously from
 * the Relay store without firing parallel cold-mount waterfalls.
 */
export const ClientHomeOverviewQuery = graphql`
  query ClientHomeOverviewQuery(
    $tenantId: ID!
    $rollupTenantId: ID
    $startDate: String!
    $endDate: String!
    $priorStartDate: String!
    $priorEndDate: String!
    $hasPrior: Boolean!
    $states: [String!]
    $chains: [String!]
    $channel: String
    $currentFilters: EventDashboardFiltersInput
    $priorFilters: EventDashboardFiltersInput
    $photoFirst: Int
    $photoFilters: CustomRecapFiltersInput
    $pacingStartDate: String
    $pacingEndDate: String
    $activationPlanId: ID
    $aheadStartDate: Date
    $aheadEndDate: Date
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
    tenantWeeklySummary(tenantId: $tenantId) {
      weekStart
      weekEnd
      text
      isDraft
      reviewedAt
    }
    customRecaps(first: $photoFirst, filters: $photoFilters) {
      edges {
        node {
          id
          uuid
          eventDate
          eventAddress
          eventRetailer
          eventState
          customRecapFiles {
            url
            displayUrl
            fileType {
              name
            }
            fileRecapCategory {
              name
            }
          }
        }
      }
    }
    clientSignalCounts(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      oosCount
      leadsCount
      deckActivityCount
    }
    programPacing(
      tenantId: $tenantId
      startDate: $pacingStartDate
      endDate: $pacingEndDate
      activationPlanId: $activationPlanId
      states: $states
      chains: $chains
    ) {
      completed
      scheduled
      target
      remaining
      pacePct
      planName
      startDate
      endDate
    }
    activationPlans(tenantId: $tenantId, first: 20) {
      id
      uuid
      name
      startDate
      endDate
      targetCount
      requestCount
    }
    tenantRequestsRollup(
      tenantId: $rollupTenantId
      startDate: $aheadStartDate
      endDate: $aheadEndDate
      dateField: "date"
      states: $states
      chains: $chains
    ) {
      totalCount
      byDay {
        date
        count
      }
      byRequestType {
        name
        count
      }
      topRetailers {
        name
        count
      }
    }
  }
`;
