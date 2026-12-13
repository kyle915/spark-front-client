import { graphql } from "react-relay";

export const TenantCohortMatrixQuery = graphql`
  query CohortAnalyticsQueriesCohortMatrixQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $groupBy: String!
    $states: [String!]
    $chains: [String!]
  ) {
    tenantCohortMatrix(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      groupBy: $groupBy
      states: $states
      chains: $chains
    ) {
      groupBy
      startDate
      endDate
      targetMsrp
      totalVisits
      totalConsumers
      totalUnitsSold
      overallConversionPct
      rows {
        cohortKey
        label
        visits
        uniqueStores
        consumers
        unitsSold
        conversionPct
        avgUnitsPerDemo
        avgConsumersPerDemo
        osaRatePct
        auditedVisits
        avgShelfPrice
        priceVariancePct
        posLiftPct
        demoSpend
        costPerUnit
      }
    }
  }
`;

export const TenantRepeatVisitCurveQuery = graphql`
  query CohortAnalyticsQueriesRepeatVisitCurveQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantRepeatVisitCurve(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      startDate
      endDate
      totalVisits
      repeatStoreCount
      headline
      recommendedCadence
      sweetSpotCallout
      byVisitOrdinal {
        key
        label
        visits
        uniqueStores
        consumers
        unitsSold
        avgConsumers
        avgUnitsSold
        conversionPct
        firstTimePct
      }
      byCadence {
        key
        label
        visits
        uniqueStores
        consumers
        unitsSold
        avgConsumers
        avgUnitsSold
        conversionPct
        firstTimePct
      }
      oneVisitWinners {
        storeKey
        storeName
        address
        city
        state
        retailer
        visits
        lastVisitDate
        consumers
        unitsSold
        conversionPct
      }
      fatiguedStores {
        storeKey
        storeName
        address
        city
        state
        retailer
        visits
        lastVisitDate
        earlyConversionPct
        recentConversionPct
        conversionDropPp
        earlyAvgUnits
        recentAvgUnits
      }
    }
  }
`;
