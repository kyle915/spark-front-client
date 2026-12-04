import { graphql } from "react-relay";

export const PilotMutationsScheduleStandaloneVisitMutation = graphql`
  mutation PilotMutationsScheduleStandaloneVisitMutation(
    $storeName: String!
    $visitDate: String!
    $address: String!
    $city: String!
    $stateCode: String!
    $notes: String!
  ) {
    scheduleStandaloneVisit(
      storeName: $storeName
      visitDate: $visitDate
      address: $address
      city: $city
      stateCode: $stateCode
      notes: $notes
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
