import { graphql } from "react-relay";

export const ReceiptCampaignAnalyticsQuery = graphql`
  query ClientRebatesQueriesReceiptCampaignAnalyticsQuery(
    $tenantId: ID
    $campaignId: ID
    $startDate: String
    $endDate: String
  ) {
    receiptCampaignAnalytics(
      tenantId: $tenantId
      campaignId: $campaignId
      startDate: $startDate
      endDate: $endDate
    ) {
      startDate
      endDate
      sampledConsumers
      submitted
      pending
      validated
      paid
      rejected
      rebatePaid
      rebateCommitted
      receiptPurchaseTotal
      costPerVerifiedBuyer
      redemptionRatePct
      approvalRatePct
      medianDaysToRedeem
      campaigns {
        id
        uuid
        name
        slug
        publicUrl
        isActive
        rewardAmount
        budgetCap
        totalPaid
        totalCommitted
        budgetRemaining
        submitted
        validated
        paid
        rejected
      }
      topStores {
        storeName
        submitted
        validated
        paid
        rebatePaid
        receiptPurchaseTotal
      }
      topProducts {
        productName
        submitted
        validated
        paid
        rebatePaid
        receiptPurchaseTotal
      }
      weeklyTrend {
        weekStart
        submitted
        validated
        paid
        rebatePaid
      }
    }
  }
`;
