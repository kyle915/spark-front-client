import { graphql } from "react-relay";

export const BulkApproveCleanReceiptsMutation = graphql`
  mutation ReceiptBulkMutationsBulkApproveCleanReceiptsMutation(
    $input: BulkApproveCleanReceiptsInput!
  ) {
    bulkApproveCleanReceipts(input: $input) {
      success
      message
      approvedCount
      skippedCount
    }
  }
`;

export const BulkMarkReceiptsPaidMutation = graphql`
  mutation ReceiptBulkMutationsBulkMarkReceiptsPaidMutation(
    $input: BulkMarkReceiptsPaidInput!
  ) {
    bulkMarkReceiptsPaid(input: $input) {
      success
      message
      paidCount
      totalAmount
    }
  }
`;

export const ExportReceiptsPaypalMassPayCsvMutation = graphql`
  mutation ReceiptBulkMutationsExportReceiptsPaypalMassPayCsvMutation(
    $input: ExportReceiptsPayPalMassPayInput!
  ) {
    exportReceiptsPaypalMassPayCsv(input: $input) {
      success
      message
      filename
      csvText
      rowCount
      skippedCount
      totalAmount
    }
  }
`;
