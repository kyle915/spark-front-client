import { graphql } from "react-relay";

export const PilotMutationsInviteMemberMutation = graphql`
  mutation PilotMutationsInviteMemberMutation(
    $email: String!
    $workspaceRole: String!
    $providerUuid: String
    $canApproveRecaps: Boolean!
    $canApproveFinance: Boolean!
    $canApproveSpend: Boolean!
  ) {
    inviteWorkspaceMember(
      email: $email
      workspaceRole: $workspaceRole
      providerUuid: $providerUuid
      canApproveRecaps: $canApproveRecaps
      canApproveFinance: $canApproveFinance
      canApproveSpend: $canApproveSpend
    ) {
      ok
      error
      targetUuid
    }
  }
`;
