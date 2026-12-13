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
      priorOverallConversionPct
      recapsDeltaPct
      consumersSampledDeltaPct
      unitsSoldDeltaPct
      conversionDeltaPp
      caveat
      brands {
        tenantId
        tenantUuid
        tenantName
        recapsApproved
        consumersSampled
        unitsSold
        conversionPct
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
