import { graphql } from "react-relay";

export const TenantSkuScorecardQuery = graphql`
  query TenantSkuScorecardQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
    $productIds: [ID!]
    $limit: Int
  ) {
    tenantSkuScorecard(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      productIds: $productIds
      limit: $limit
    ) {
      totalSkus
      totalDemos
      totalSamples
      totalUnitsSold
      unattributedUnitsSold
      retailers {
        retailerName
        demosCount
        samplesCount
        unitsSold
        unitsPerDemo
        conversionPct
      }
      startDate
      endDate
      items {
        productId
        productName
        category
        imageUrl
        demosCount
        samplesCount
        unitsSold
        unitsPerDemo
        conversionPct
        firstTimePct
        conversionSampledBase
        firstTimeBase
        themesSource
        priorDemosCount
        priorSamplesCount
        priorUnitsSold
        priorConversionPct
        unitsDeltaPct
        conversionDeltaPp
        weeklyTrend {
          weekStart
          demos
          samples
          unitsSold
          conversionPct
        }
        topRetailers {
          retailerName
          demosCount
          samplesCount
          unitsSold
          unitsPerDemo
          conversionPct
        }
        feedbackThemes {
          category
          label
          sentiment
          mentionCount
          quote
        }
        sampleQuotes {
          text
          retailerName
          state
          eventDate
        }
      }
    }
  }
`;

export default TenantSkuScorecardQuery;
