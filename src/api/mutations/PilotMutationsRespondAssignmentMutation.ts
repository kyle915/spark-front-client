import { graphql } from "react-relay";

export const PilotMutationsRespondAssignmentMutation = graphql`
  mutation PilotMutationsRespondAssignmentMutation(
    $assignmentUuid: String!
    $decision: String!
    $responseNote: String!
  ) {
    respondProviderAssignment(
      assignmentUuid: $assignmentUuid
      decision: $decision
      responseNote: $responseNote
    ) {
      ok
      error
      targetUuid
    }
  }
`;
