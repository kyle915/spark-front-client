import { graphql } from "react-relay";

export const ActivationPlanAiBriefQuery = graphql`
  query ActivationPlanAiBriefQuery($id: ID, $uuid: String) {
    activationPlanAiBrief(id: $id, uuid: $uuid) {
      ok
      headline
      summary
      bullets
      generatedAt
      reason
    }
  }
`;
