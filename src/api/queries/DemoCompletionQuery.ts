import { graphql } from "react-relay";

/**
 * How far booked demos got, and whether the team was on time. One request, so
 * both halves of the card cover the same days. Staff only; null for clients.
 */
export const DemoCompletionQuery = graphql`
  query DemoCompletionQuery($tenantId: ID, $days: Int!) {
    demoCompletion(tenantId: $tenantId, days: $days) {
      days
      booked
      worked
      filed
      approved
      clientWaitHours
      clientWaitDemos
    }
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
