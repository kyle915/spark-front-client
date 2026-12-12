import { graphql } from "react-relay";

/**
 * Top-performer BA leaderboard for one tenant. Optional `startDate` /
 * `endDate`, `states`, and `chains` scope to the Insights/Reports filter.
 * Includes sales velocity (`unitsSold`, `conversionPct`, `samplesPerHour`,
 * `unitsPerHour`), reliability (`reliabilityPct`), and banner-normalized
 * conversion delta (`conversionVsBannerAvgPts`).
 */
export const TenantBaLeaderboardQuery = graphql`
  query TenantBaLeaderboardQuery(
    $tenantId: ID!
    $year: Int
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantBaLeaderboard(
      tenantId: $tenantId
      year: $year
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      baId
      name
      shiftsWorked
      recapsFiled
      consumersReached
      samplesDistributed
      unitsSold
      conversionPct
      hoursWorked
      samplesPerHour
      unitsPerHour
      avgRating
      ratingsCount
      reliabilityPct
      conversionVsBannerAvgPts
    }
  }
`;
