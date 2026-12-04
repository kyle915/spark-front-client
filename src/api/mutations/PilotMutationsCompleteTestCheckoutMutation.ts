import { graphql } from "react-relay";

export const PilotMutationsCompleteTestCheckoutMutation = graphql`
  mutation PilotMutationsCompleteTestCheckoutMutation(
    $stripeSessionId: String!
  ) {
    completeTestSubscriptionCheckout(stripeSessionId: $stripeSessionId) {
      ok
      error
      targetUuid
      status
    }
  }
`;
