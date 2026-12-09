import { graphql } from "react-relay";

/**
 * Agency-wide staff-only rollup of completed unbilled shifts and estimated
 * billable revenue per brand over [startDate, endDate].
 */
export const UnbilledRevenueRollupQuery = graphql`
  query UnbilledRevenueRollupQuery($startDate: String!, $endDate: String!) {
    unbilledRevenueRollup(startDate: $startDate, endDate: $endDate) {
      startDate
      endDate
      totalUnbilledEvents
      totalEstimatedRevenue
      rows {
        tenantId
        tenantName
        unbilledEventsCount
        estimatedRevenue
        earliestDate
        latestDate
      }
    }
  }
`;
