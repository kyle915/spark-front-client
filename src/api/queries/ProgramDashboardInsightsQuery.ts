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
        conversionBase
        conversionPct
        brandSpend
        costPerTrial
        costPerUnit
        firstTimeConsumers
        firstTimeBase
        ntbSharePct
        costPerNtbTrier
        topNtbRetailers {
          retailer
          visitsCount
          firstTimeConsumers
          sampledBase
          ntbSharePct
        }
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
          firstTimePct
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
        needsDataCount
        rows {
          storeKey
          storeName
          chain
          state
          visitsCount
          auditedVisits
          consumersSampled
          unitsSold
          conversionBase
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
          emptySpot
          price
          photoUrl
        }
      }
      weeklyUnits {
        weekStart
        demosCount
        consumersSampled
        unitsSold
        avgUnitsPerDemo
        conversionPct
      }
      shelfPlacementLift {
        auditedVisits
        aisleAvgUnits
        secondaryDisplayMultiplier
        placements {
          level
          label
          visits
          unitsSold
          avgUnitsPerDemo
          conversionPct
          liftVsAislePct
        }
        promoTag {
          promoVisits
          promoAvgUnits
          promoConversionPct
          regularVisits
          regularAvgUnits
          regularConversionPct
          unitsMultiplier
          conversionDeltaPts
        }
        adjacentCompetitors {
          brand
          sightings
          sharePct
        }
      }
      priceElasticity {
        referencePrice
        referenceSource
        totalPricedVisits
        optimalTierLabel
        promoVsPremiumMultiplier
        tiers {
          tierKey
          label
          visits
          minPrice
          maxPrice
          avgPrice
          unitsSold
          avgUnitsPerDemo
          conversionPct
          volumeMultiplier
        }
      }
      posHaloCurve {
        matchedStores
        preDemoAvgUnits
        demoWeekAvgUnits
        postDemoAvgUnits
        duringDemoLiftPct
        postDemoHaloPct
        points {
          offsetWeeks
          label
          storeWeeks
          avgRegisterUnits
          avgBaselineUnits
          liftPct
        }
      }
      visionTelemetry {
        taggedPhotoCount
        avgQualityScore
        issueCounts {
          blurry
          dark
          overexposed
          obstructed
          lowResolution
        }
        settingLift {
          setting
          label
          photoCount
          demosCount
          unitsSold
          avgUnitsPerDemo
          conversionPct
        }
        crowdSizeBreakdown {
          bucket
          label
          photoCount
          demosCount
          avgUnitsPerDemo
          conversionPct
        }
        skuVisualMatchRatePct
        skuMatchedRecaps
        skuEvaluatedRecaps
      }
    }
  }
`;
