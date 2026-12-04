import { graphql } from "react-relay";

export const PilotMutationsProvisionProPilotMutation = graphql`
  mutation PilotMutationsProvisionProPilotMutation(
    $tenantUuid: String!
    $pilotFeeUsd: String!
    $durationDays: Int!
    $includedVisitsMonthly: Int!
  ) {
    provisionProPilotWorkspace(
      tenantUuid: $tenantUuid
      pilotFeeUsd: $pilotFeeUsd
      durationDays: $durationDays
      includedVisitsMonthly: $includedVisitsMonthly
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
