import { graphql } from "react-relay";

export const PilotMutationsRevokeProviderMutation = graphql`
  mutation PilotMutationsRevokeProviderMutation($providerUuid: String!) {
    revokeProviderWorkspaceAccess(providerUuid: $providerUuid) {
      ok
      error
      targetUuid
    }
  }
`;
