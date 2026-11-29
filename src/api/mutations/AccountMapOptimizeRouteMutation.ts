import { graphql } from "react-relay";

export const AccountMapOptimizeRouteMutation = graphql`
  mutation AccountMapOptimizeRouteMutation(
    $stops: [AccountMapRouteStopInput!]!
    $optimizeOrder: Boolean!
  ) {
    accountMapOptimizeRoute(stops: $stops, optimizeOrder: $optimizeOrder) {
      ok
      source
      totalMiles
      totalMinutes
      orderedKeys
      error
      legs {
        fromKey
        toKey
        miles
        minutes
      }
      path {
        lat
        lng
      }
    }
  }
`;
