import { graphql } from "react-relay";

export const MergeRetailersMutation = graphql`
  mutation MergeRetailersMutation(
    $sourceRetailerId: ID!
    $targetRetailerId: ID!
  ) {
    mergeRetailers(
      sourceRetailerId: $sourceRetailerId
      targetRetailerId: $targetRetailerId
    ) {
      ok
      message
      mergedCount
      movedEvents
      movedRequests
      movedRecaps
      targetRetailerId
    }
  }
`;
