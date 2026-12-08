import { graphql } from "react-relay";

export const InventoryWorkspaceQuery = graphql`
  query InventoryQueriesWorkspaceQuery($tenantId: ID!) {
    inventoryWorkspace(tenantId: $tenantId) {
      tenantId
      tenantName
      canManage
      lowStockCount
      totalCasesOnHand
      activeBaKits
      returnPendingKits
      storageUnits {
        market
        address
      }
      stockItems {
        id
        uuid
        market
        storageAddress
        productId
        productName
        skuLabel
        unitType
        quantityOnHand
        unitsPerCase
        lowStockThreshold
        isLowStock
        notes
        lastLowStockAlertAt
        updatedAt
        upcomingDemosInMarket
        estimatedCasesNeeded
        estimatedWeeksOfSupply
        projectedRunoutDate
      }
      recentMovements {
        id
        uuid
        stockItemUuid
        market
        skuLabel
        movementType
        quantityDelta
        quantityAfter
        eventName
        trackingNumber
        trackingUrl
        note
        actorName
        createdAt
      }
      kits {
        id
        uuid
        kitCode
        kitName
        contents
        market
        status
        ambassadorId
        ambassadorName
        ambassadorEmail
        ambassadorPhone
        trackingNumber
        carrier
        trackingUrl
        assignedAt
        confirmedAt
        returnDueAt
        notes
        updatedAt
      }
    }
  }
`;
