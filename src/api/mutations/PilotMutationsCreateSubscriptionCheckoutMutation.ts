import { graphql } from "react-relay";

export const PilotMutationsCreateSubscriptionCheckoutMutation = graphql`
  mutation PilotMutationsCreateSubscriptionCheckoutMutation(
    $targetPlanCode: String!
    $explicitTermsAccepted: Boolean!
    $idempotencyKey: String
    $successUrl: String
    $cancelUrl: String
  ) {
    createSubscriptionCheckout(
      targetPlanCode: $targetPlanCode
      explicitTermsAccepted: $explicitTermsAccepted
      idempotencyKey: $idempotencyKey
      successUrl: $successUrl
      cancelUrl: $cancelUrl
    ) {
      ok
      error
      stripeSessionId
      checkoutUrl
      mode
      alreadyCompleted
      disclosure
    }
  }
`;
