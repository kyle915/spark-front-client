import { graphql } from "react-relay";

export const RescheduleEventMutation = graphql`
  mutation RescheduleEventMutation($input: RescheduleEventInput!) {
    rescheduleEvent(input: $input) {
      success
      message
    }
  }
`;
