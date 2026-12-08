import { graphql } from "react-relay";

export const RescheduleRequestMutation = graphql`
  mutation RescheduleRequestMutation($input: RescheduleRequestInput!) {
    rescheduleRequest(input: $input) {
      success
      message
      request {
        id
        uuid
        date
        startTime
        endTime
      }
    }
  }
`;
