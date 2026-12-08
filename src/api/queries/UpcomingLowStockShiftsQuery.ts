import { graphql } from "react-relay";

export const UpcomingLowStockShiftsQuery = graphql`
  query UpcomingLowStockShiftsQuery($tenantId: ID, $hours: Int!) {
    upcomingLowStockShifts(tenantId: $tenantId, hours: $hours) {
      eventUuid
      brandName
      storeKey
      store
      retailerName
      address
      city
      state
      startTime
      startLocal
      localDate
      hoursUntilStart
      riskSource
      riskDetail
      lastAuditDate
      latestFacings
      distributorName
    }
  }
`;
