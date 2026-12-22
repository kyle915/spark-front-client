import { graphql } from "react-relay";

/** Booked → worked → filed → approved demos. Staff only; null for clients. */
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
  }
`;
