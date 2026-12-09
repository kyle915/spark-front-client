import { graphql } from "react-relay";

export const PilotMutationsCreateWorkspaceSharedLinkMutation = graphql`
  mutation PilotWorkspaceSharedLinkMutationsCreateMutation(
    $resourceType: String!
    $visitUuid: String
  ) {
    createWorkspaceSharedLink(
      resourceType: $resourceType
      visitUuid: $visitUuid
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;

export const PilotMutationsRevokeWorkspaceSharedLinkMutation = graphql`
  mutation PilotWorkspaceSharedLinkMutationsRevokeMutation($token: String!) {
    revokeWorkspaceSharedLink(token: $token) {
      ok
      error
      targetUuid
      status
    }
  }
`;
