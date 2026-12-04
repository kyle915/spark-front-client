import { graphql } from "react-relay";

export const PilotMutationsRevokeMembershipMutation = graphql`
  mutation PilotMutationsRevokeMembershipMutation($membershipUuid: String!) {
    revokeWorkspaceMembership(membershipUuid: $membershipUuid) {
      ok
      error
      targetUuid
    }
  }
`;
