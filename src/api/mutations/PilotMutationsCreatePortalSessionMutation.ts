import { graphql } from "react-relay";

export const PilotMutationsCreatePortalSessionMutation = graphql`
  mutation PilotMutationsCreatePortalSessionMutation($returnUrl: String) {
    createSubscriptionPortalSession(returnUrl: $returnUrl) {
      ok
      error
      portalUrl
      mode
    }
  }
`;
