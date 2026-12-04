import { graphql } from "react-relay";

export const PilotMutationsChangeSubscriptionPlanMutation = graphql`
  mutation PilotMutationsChangeSubscriptionPlanMutation(
    $targetPlanCode: String!
    $explicitTermsAccepted: Boolean!
  ) {
    changeSubscriptionPlan(
      targetPlanCode: $targetPlanCode
      explicitTermsAccepted: $explicitTermsAccepted
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
