import { graphql } from "react-relay";

/**
 * Single composite GraphQL query that hydrates Relay's normalized store for
 * all 6 cold-mount root slices of Program Reports (`SparkReports.tsx`) in 1
 * network round-trip:
 *   1. ProgramReportHeaderQuery (`eventDashboard` current + prior scalar metrics)
 *   2. ConsumerBreakdownQuery (`tenantConsumerBreakdown` current + prior splits)
 *   3. TenantConversionKpisQuery (`tenantConversionKpis` — shared by
 *      `PeriodUnitsSoldHeadline` & `PeriodConversionSupport`)
 *   4. TenantSkuPulseQuery (`tenantSkuPulse` — top catalog SKUs by samples)
 *   5. TenantRequestsRollupQuery (`tenantRequestsRollup` with `dateField: "created_at"`)
 *   6. ReportsBestPhotosQuery (`tenantPhotoGallery` with `picksOnly: true`, `offset: 0`)
 *
 * Every field argument and selection mirrors its child `useLazyLoadQuery`
 * (`fetchPolicy: "store-or-network"`) so standalone `/reports` and Client
 * Home's embedded Program Report tab hydrate without cold-mount waterfalls.
 * overviewCoverage.test.ts fails when a child asks for a field missing here.
 */
export const ProgramReportOverviewQuery = graphql`
  query ProgramReportOverviewQuery(
    $tenantId: ID!
    $rollupTenantId: ID
    $filters: EventDashboardFiltersInput
    $priorFilters: EventDashboardFiltersInput
    $comparePrior: Boolean!
    $startDate: String!
    $endDate: String!
    $priorStartDate: String!
    $priorEndDate: String!
    $hasPrior: Boolean!
    $rollupStartDate: Date
    $rollupEndDate: Date
    $photoFirst: Int!
    $states: [String!]
    $chains: [String!]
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
      approvedRecaps
      approvedEvents
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byMonth {
        monthStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byStore {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byState {
        label
        kind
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
    ) @include(if: $hasPrior) {
      total
      recaps
      events
      approvedRecaps
      approvedEvents
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byMonth {
        monthStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byStore {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byState {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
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
    tenantSkuPulse(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      mode
      totalSamples
      items {
        product
        samples
      }
    }
    tenantRequestsRollup(
      tenantId: $rollupTenantId
      startDate: $rollupStartDate
      endDate: $rollupEndDate
      dateField: "created_at"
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
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      picksOnly: true
      first: $photoFirst
      offset: 0
      states: $states
      chains: $chains
    ) {
      total
      photos {
        id
        url
        caption
        store
        state
        eventDate
      }
    }
  }
`;
