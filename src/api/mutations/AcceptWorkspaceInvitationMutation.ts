import { graphql } from "react-relay";

export const AcceptWorkspaceInvitationMutation = graphql`
  mutation AcceptWorkspaceInvitationMutation($token: String!) {
    acceptWorkspaceInvitation(token: $token) {
      ok
      error
      targetUuid
      status
    }
  }
`;
