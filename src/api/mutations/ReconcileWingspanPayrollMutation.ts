import { graphql } from "react-relay";

/**
 * Reconcile paid Wingspan contractor disbursements against approved-but-unpaid
 * PayrollApproval rows for a date window. Pass dryRun=true to preview matches
 * before stamping paid_at with dryRun=false.
 */
export const ReconcileWingspanPayrollMutation = graphql`
  mutation ReconcileWingspanPayrollMutation(
    $startDate: String!
    $endDate: String!
    $dryRun: Boolean!
  ) {
    reconcileWingspanPayrollApprovals(
      startDate: $startDate
      endDate: $endDate
      dryRun: $dryRun
    ) {
      success
      connected
      dryRun
      checkedApprovals
      checkedPayments
      matchedCount
      updatedCount
      unmatchedApprovals
      message
      matches {
        approvalUuid
        ambassadorUuid
        ambassadorEmail
        tenantName
        paymentId
        amount
        expectedAmount
        paidAt
      }
    }
  }
`;
