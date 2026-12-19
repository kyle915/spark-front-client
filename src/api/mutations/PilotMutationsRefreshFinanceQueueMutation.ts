import { graphql } from "react-relay";

export const PilotMutationsRefreshFinanceQueueMutation = graphql`
  mutation PilotMutationsRefreshFinanceQueueMutation(
    $tenantId: ID
    $syncVisits: Boolean!
  ) {
    refreshFinanceQueue(tenantId: $tenantId, syncVisits: $syncVisits) {
      ok
      error
      targetUuid
      status
    }
  }
`;
