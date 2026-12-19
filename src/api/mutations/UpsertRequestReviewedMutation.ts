import { graphql } from "react-relay";

export const UpsertRequestReviewedMutation = graphql`
  mutation UpsertRequestReviewedMutation($input: UpsertRequestReviewedInput!) {
    upsertRequestReviewed(input: $input) {
      success
      message
      request {
        id
        uuid
        reviewed
      }
    }
  }
`;
