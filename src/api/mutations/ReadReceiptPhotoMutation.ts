import { graphql } from "react-relay";

/**
 * Authenticated pre-submit receipt scan for SparkRecapCreate.
 * Mirrors the public check-in receipt-read endpoint (multiple receipts in one
 * photo, store/date mismatch, duplicate receipt, and brand spend reading).
 */
export const ReadReceiptPhotoMutation = graphql`
  mutation ReadReceiptPhotoMutation($input: ReadReceiptPhotoInput!) {
    readReceiptPhoto(input: $input) {
      success
      available
      message
      proposedSpend
      receiptTotal
      brandProductSubtotal
      excludedNonBrandTotal
      excludedNonBrandCount
      merchant
      storeNumber
      receiptDate
      dedupeKey
      advisories {
        kind
        message
        receiptCount
      }
    }
  }
`;
