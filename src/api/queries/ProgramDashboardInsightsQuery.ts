import { graphql } from "react-relay";

/**
 * Program Dashboard Insights — powers Retailer MSRP Dispersion Strip,
 * Trial-to-Sale Funnel & SKU Quadrant, Store Action Matrix, and
 * Repeat-Visit Before/After Shelf Progress on Program Reports.
 */
export const ProgramDashboardInsightsQuery = graphql`
  query ProgramDashboardInsightsQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantProgramDashboardInsights(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      startDate
      endDate
      msrpDispersion {
        targetMsrp
        overallMedianPrice
        totalObservations
        totalMissingPriceTags
        chains {
          chain
          observations
          shelfObservations
          receiptObservations
          minPrice
          medianPrice
          maxPrice
          avgPrice
          variancePct
          missingPriceTagCount
          auditedShelfPhotos
        }
      }
      funnel {
        visitsCount
        consumersSampled
        samplesPoured
        unitsSold
        conversionPct
        samplesPerConsumer
        brandSpend
        costPerTrial
        costPerUnit
      }
      skuQuadrant {
        medianSamples
        medianConversionPct
        items {
          productId
          productName
          category
          demosCount
          samplesCount
          unitsSold
          conversionPct
          quadrant
        }
      }
      storeActionMatrix {
        medianConversionPct
        totalStores
        scaleCount
        restockCount
        fixPlacementCount
        deprioritizeCount
        rows {
          storeKey
          storeName
          chain
          state
          visitsCount
          auditedVisits
          consumersSampled
          unitsSold
          conversionPct
          inStockPct
          avgFacings
          oosCount
          missingPriceTagCount
          bucket
          reason
        }
      }
      shelfBeforeAfter {
        storeKey
        storeName
        chain
        state
        visitCount
        firstDate
        latestDate
        firstFacings
        latestFacings
        facingsDelta
        beforePhotoUrl
        afterPhotoUrl
        beforePhotoDate
        afterPhotoDate
        timeline {
          recapId
          visitDate
          facings
          inStock
          price
          photoUrl
        }
      }
    }
  }
`;
