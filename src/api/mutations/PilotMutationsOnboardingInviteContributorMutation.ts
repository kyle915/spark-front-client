import { graphql } from "react-relay";

export const PilotMutationsOnboardingInviteContributorMutation = graphql`
  mutation PilotMutationsOnboardingInviteContributorMutation(
    $email: String!
    $workspaceRole: String!
    $providerName: String!
  ) {
    onboardingInviteContributor(
      email: $email
      workspaceRole: $workspaceRole
      providerName: $providerName
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
