import { graphql } from "react-relay";

export const PilotMutationsSwitchContextMutation = graphql`
  mutation PilotMutationsSwitchContextMutation(
    $membershipUuid: String
    $tenantUuid: String
  ) {
    switchWorkspaceContext(
      membershipUuid: $membershipUuid
      tenantUuid: $tenantUuid
    ) {
      ok
      error
      targetUuid
    }
  }
`;
