import { graphql } from "react-relay";

/**
 * One store of one brand: visits, totals from approved recaps, products,
 * consumer comments, photos, persistent logistics notes, and a short summary.
 * `staff` is null for anyone who is not Ignite staff. Null when the key is
 * not a store of the brand the viewer may read.
 */
export const StoreProfileQuery = graphql`
  query StoreProfileQuery(
    $tenantId: ID!
    $storeKey: String!
    $isClient: Boolean = false
  ) {
    storeProfile(tenantId: $tenantId, storeKey: $storeKey) {
      storeKey
      name
      address
      city
      state
      lat
      lng
      summary
      summarySource
      visitTotal
      logisticsNotes
      logisticsNotesUpdatedAt
      totals {
        visits
        upcoming
        approvedRecaps
        consumers
        unitsSold
        conversion
        conversionBase
        averageConsumers
        averageUnitsSold
        firstVisit
        lastVisit
      }
      visits {
        eventId
        eventUuid
        requestUuid
        title
        date
        activationType
        status
        recapUuid
        recapKind
        consumers
        unitsSold
        conversion
        conversionBase
      }
      products {
        label
        samples
        sold
      }
      comments {
        text
        kind
        recapUuid
        recapKind
      }
      photos {
        url
        category
        recapUuid
        eventDate
      }
      rebates {
        submitted
        validated
        paid
        rejected
        rebatePaid
        rebateCommitted
        receiptPurchaseTotal
        redemptionRatePct
      }
      shareToken
      benchmark {
        brandAvgConversion
        brandAvgConsumers
        brandAvgUnitsSold
        chainName
        chainAvgConversion
        chainAvgConsumers
        chainAvgUnitsSold
        conversionVsBrandPp
        conversionVsChainPp
      }
      shelfAudit {
        auditedVisits
        osaRatePct
        priceTagRatePct
        oosGapVisits
        avgFacings
        latestPrice
        targetMsrp
        priceDriftPct
        recentChecks {
          eventDate
          recapUuid
          productOnShelf
          priceTagVisible
          outOfStockGap
          facings
          price
          photoUrl
        }
      }
      shelfBeforeAfter {
        beforePhotoUrl
        afterPhotoUrl
        beforeDate
        afterDate
        firstFacings
        latestFacings
        facingsDelta
        visitCount
      }
      fieldSignals {
        hasSignals
        managerContact
        managerNote
        managerDate
        reorderDetail
        reorderDate
        competitorBrand
        competitorDetail
        competitorDate
        stockoutDetail
        stockoutDate
      }
      posHalo {
        available
        note
        baselineAvgUnits
        demoWeekLiftPct
        postDemoHaloPct
        weeks {
          offset
          label
          avgUnits
          totalUnits
          storeWeeks
          liftPct
        }
      }
      staff @skip(if: $isClient) {
        inReview
        people {
          name
          visits
          lastDate
        }
        flags {
          recapUuid
          recapKind
          date
          labels
        }
      }
    }
  }
`;
