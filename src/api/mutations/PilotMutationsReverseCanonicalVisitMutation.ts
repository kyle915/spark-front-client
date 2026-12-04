import { graphql } from "react-relay";

export const PilotMutationsReverseCanonicalVisitMutation = graphql`
  mutation PilotMutationsReverseCanonicalVisitMutation(
    $visitUuid: String!
    $newStatus: String!
    $reason: String!
  ) {
    reverseCanonicalVisit(
      visitUuid: $visitUuid
      newStatus: $newStatus
      reason: $reason
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
