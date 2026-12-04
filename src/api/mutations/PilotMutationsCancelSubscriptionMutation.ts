import { graphql } from "react-relay";

export const PilotMutationsCancelSubscriptionMutation = graphql`
  mutation PilotMutationsCancelSubscriptionMutation(
    $immediate: Boolean!
    $reason: String!
  ) {
    cancelSubscription(immediate: $immediate, reason: $reason) {
      ok
      error
      targetUuid
      status
    }
  }
`;
