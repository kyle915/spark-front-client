import { graphql } from "react-relay";

export const MultiBrandPortfolioQuery = graphql`
  query PortfolioQueriesMultiBrandPortfolioQuery(
    $startDate: String
    $endDate: String
  ) {
    multiBrandPortfolio(startDate: $startDate, endDate: $endDate) {
      canAccessPortfolio
      brandCount
      startDate
      endDate
      totalRecapsApproved
      totalConversionBase
      totalConsumersSampled
      totalUnitsSold
      overallConversionPct
      totalSpendAmount
      totalBudgetTarget
      overallPacingPct
      totalUpcomingShifts
      totalPendingRecaps
      priorTotalRecapsApproved
      priorTotalConsumersSampled
      priorTotalUnitsSold
      conversionDeltaPp
      caveat
      brands {
        tenantId
        tenantUuid
        tenantName
        recapsApproved
        eventsApproved
        consumersSampled
        unitsSold
        conversionPct
        conversionSold
        conversionBase
        spendAmount
        budgetTarget
        pacingPct
        upcomingShifts
        pendingRecaps
        posActiveImports
      }
    }
  }
`;
