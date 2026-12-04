import { graphql } from "react-relay";

export const PilotMutationsStartSelfServeOnboardingMutation = graphql`
  mutation PilotMutationsStartSelfServeOnboardingMutation(
    $email: String!
    $password: String!
    $firstName: String!
    $lastName: String!
    $brandName: String!
    $businessTimezone: String!
    $acceptTerms: Boolean!
    $forceNewWorkspace: Boolean!
    $invitationToken: String!
    $utmSource: String!
    $utmMedium: String!
    $utmCampaign: String!
    $utmId: String!
    $utmContent: String!
    $utmTerm: String!
    $landingPath: String!
  ) {
    startSelfServeOnboarding(
      email: $email
      password: $password
      firstName: $firstName
      lastName: $lastName
      brandName: $brandName
      businessTimezone: $businessTimezone
      acceptTerms: $acceptTerms
      forceNewWorkspace: $forceNewWorkspace
      invitationToken: $invitationToken
      utmSource: $utmSource
      utmMedium: $utmMedium
      utmCampaign: $utmCampaign
      utmId: $utmId
      utmContent: $utmContent
      utmTerm: $utmTerm
      landingPath: $landingPath
    ) {
      ok
      error
      token
      refreshToken
      tenantUuid
      tenantName
      tenantSlug
      membershipUuid
      workspaceRole
      resumedExisting
      resolvedManaged
      joinedInvitation
    }
  }
`;
