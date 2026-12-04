import { graphql } from "react-relay";

export const PilotMutationsAssignWorkMutation = graphql`
  mutation PilotMutationsAssignWorkMutation(
    $providerUuid: String!
    $scopeType: String!
    $eventTypeId: Int
    $visitUuid: String
    $dueDate: String
    $notes: String!
  ) {
    assignProviderWork(
      providerUuid: $providerUuid
      scopeType: $scopeType
      eventTypeId: $eventTypeId
      visitUuid: $visitUuid
      dueDate: $dueDate
      notes: $notes
    ) {
      ok
      error
      targetUuid
    }
  }
`;
