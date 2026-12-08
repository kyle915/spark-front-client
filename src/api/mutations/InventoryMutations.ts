import { graphql } from "react-relay";

export const UpsertStorageStockItemMutation = graphql`
  mutation InventoryMutationsUpsertStorageStockItemMutation(
    $tenantId: ID!
    $market: String!
    $skuLabel: String!
    $stockItemUuid: String
    $productId: ID
    $storageAddress: String
    $unitType: String!
    $quantityOnHand: Int
    $unitsPerCase: Int!
    $lowStockThreshold: Int!
    $notes: String!
  ) {
    upsertStorageStockItem(
      tenantId: $tenantId
      market: $market
      skuLabel: $skuLabel
      stockItemUuid: $stockItemUuid
      productId: $productId
      storageAddress: $storageAddress
      unitType: $unitType
      quantityOnHand: $quantityOnHand
      unitsPerCase: $unitsPerCase
      lowStockThreshold: $lowStockThreshold
      notes: $notes
    ) {
      ok
      message
    }
  }
`;

export const RecordInventoryMovementMutation = graphql`
  mutation InventoryMutationsRecordInventoryMovementMutation(
    $tenantId: ID!
    $stockItemUuid: String!
    $movementType: String!
    $quantityDelta: Int!
    $trackingNumber: String!
    $note: String!
  ) {
    recordInventoryMovement(
      tenantId: $tenantId
      stockItemUuid: $stockItemUuid
      movementType: $movementType
      quantityDelta: $quantityDelta
      trackingNumber: $trackingNumber
      note: $note
    ) {
      ok
      message
    }
  }
`;

export const DeleteStorageStockItemMutation = graphql`
  mutation InventoryMutationsDeleteStorageStockItemMutation(
    $tenantId: ID!
    $stockItemUuid: String!
  ) {
    deleteStorageStockItem(tenantId: $tenantId, stockItemUuid: $stockItemUuid) {
      ok
      message
    }
  }
`;

export const UpsertDemoKitMutation = graphql`
  mutation InventoryMutationsUpsertDemoKitMutation(
    $tenantId: ID!
    $kitName: String!
    $kitUuid: String
    $kitCode: String!
    $contents: String!
    $market: String!
    $status: String!
    $ambassadorId: ID
    $trackingNumber: String!
    $returnDueAt: String
    $notes: String!
  ) {
    upsertDemoKit(
      tenantId: $tenantId
      kitName: $kitName
      kitUuid: $kitUuid
      kitCode: $kitCode
      contents: $contents
      market: $market
      status: $status
      ambassadorId: $ambassadorId
      trackingNumber: $trackingNumber
      returnDueAt: $returnDueAt
      notes: $notes
    ) {
      ok
      message
    }
  }
`;

export const UpdateDemoKitCustodyMutation = graphql`
  mutation InventoryMutationsUpdateDemoKitCustodyMutation(
    $tenantId: ID!
    $kitUuid: String!
    $status: String!
    $ambassadorId: ID
    $trackingNumber: String
    $returnDueAt: String
    $notes: String
  ) {
    updateDemoKitCustody(
      tenantId: $tenantId
      kitUuid: $kitUuid
      status: $status
      ambassadorId: $ambassadorId
      trackingNumber: $trackingNumber
      returnDueAt: $returnDueAt
      notes: $notes
    ) {
      ok
      message
    }
  }
`;

export const DeleteDemoKitMutation = graphql`
  mutation InventoryMutationsDeleteDemoKitMutation(
    $tenantId: ID!
    $kitUuid: String!
  ) {
    deleteDemoKit(tenantId: $tenantId, kitUuid: $kitUuid) {
      ok
      message
    }
  }
`;

export const LogClientReplenishmentShipmentMutation = graphql`
  mutation InventoryMutationsLogClientReplenishmentShipmentMutation(
    $tenantId: ID!
    $stockItemUuid: String!
    $quantityDelta: Int!
    $trackingNumber: String!
    $note: String!
  ) {
    logClientReplenishmentShipment(
      tenantId: $tenantId
      stockItemUuid: $stockItemUuid
      quantityDelta: $quantityDelta
      trackingNumber: $trackingNumber
      note: $note
    ) {
      ok
      message
    }
  }
`;

export const NudgeOverdueDemoKitMutation = graphql`
  mutation InventoryMutationsNudgeOverdueDemoKitMutation(
    $tenantId: ID!
    $kitUuid: String!
  ) {
    nudgeOverdueDemoKit(tenantId: $tenantId, kitUuid: $kitUuid) {
      ok
      message
    }
  }
`;
