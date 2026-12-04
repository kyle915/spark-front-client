import { graphql } from "react-relay";

export const PilotMutationsRunBillingTestCheckMutation = graphql`
  mutation PilotMutationsRunBillingTestCheckMutation($tenantUuid: String) {
    runBillingTestCheck(tenantUuid: $tenantUuid) {
      ok
      error
      billingMode
      transport
      signatureVerified
      idempotencyVerified
      probeEventId
      summary
    }
  }
`;
