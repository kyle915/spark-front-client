import { graphql } from "react-relay";

/**
 * Per-campaign (brand) cost, live billable revenue, gross margin, and unbilled
 * shift roll-up over a date range.
 */
export const CampaignCostQuery = graphql`
  query CampaignCostQuery($startDate: String!, $endDate: String!, $tenantId: ID) {
    campaignCost(startDate: $startDate, endDate: $endDate, tenantId: $tenantId) {
      startDate
      endDate
      totalLabor
      totalSpend
      totalCost
      billableRevenue
      invoicedRevenue
      grossMargin
      grossMarginPct
      unbilledEventsCount
      unbilledEstimatedRevenue
      rows {
        tenantId
        tenantName
        events
        shifts
        hours
        laborCost
        spend
        totalCost
        eventsMissingRates
        billableRevenue
        invoicedRevenue
        grossMargin
        grossMarginPct
        unbilledEventsCount
        unbilledEstimatedRevenue
        samples
        engagements
        unitsSold
        costPerSample
        costPerEngagement
        costPerUnitSold
      }
    }
  }
`;
