import { graphql } from "react-relay";

export const RoiPacingPageQuery = graphql`
  query RoiPacingQueriesPageQuery(
    $month: String
    $groupBy: String!
    $sortBy: String!
    $states: [String!]
    $chains: [String!]
  ) {
    demoBudgetPacingAndLeaderboard(
      month: $month
      groupBy: $groupBy
      sortBy: $sortBy
      states: $states
      chains: $chains
    ) {
      month
      monthEnd
      targetAmount
      spentAmount
      committedAmount
      projectedAmount
      elapsedDays
      daysInMonth
      elapsedPct
      expectedSpendToDate
      paceStatus
      paceNote
      visitCount
      incompleteCostVisits
      laborMissingVisits
      canEditBudget
      groupBy
      sortBy
      ntbConsumers
      ntbSharePct
      costPerNtbTrier
      targets {
        uuid
        scopeType
        scopeKey
        scopeLabel
        targetAmount
        notes
      }
      leaderboard {
        groupKey
        groupLabel
        visitCount
        demoDollars
        units
        salesDollars
        unitsPerDollar
        revenuePerDollar
        note
        ntbConsumers
        ntbSharePct
        costPerNtbTrier
      }
      monthlyTrend {
        month
        label
        targetAmount
        spentAmount
        committedAmount
        projectedAmount
        visitCount
      }
    }
  }
`;

export const TodayAttentionQueueQuery = graphql`
  query RoiPacingQueriesTodayAttentionQueueQuery {
    todayAttentionQueue {
      totalCount
      buckets {
        key
        label
        count
        items {
          bucket
          title
          subtitle
          severity
          actionUrl
          actionLabel
          refId
        }
      }
    }
  }
`;
