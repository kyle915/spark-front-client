import { graphql } from "react-relay";

/** Staff only: on-time check-ins and recaps filed within 24 hours. */
export const FieldReliabilityQuery = graphql`
  query FieldReliabilityQuery($tenantId: ID, $days: Int!) {
    fieldReliability(tenantId: $tenantId, days: $days) {
      days
      scheduledShifts
      checkedInShifts
      onTimeCheckIns
      demosDueRecap
      recapsWithinDay
      recapsMissing
    }
  }
`;
