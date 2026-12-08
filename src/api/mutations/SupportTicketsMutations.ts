import { graphql } from "react-relay";

export const UpdateSupportTicketStatusMutation = graphql`
  mutation SupportTicketsMutationsUpdateStatusMutation(
    $input: UpdateSupportTicketStatusInput!
  ) {
    updateSupportTicketStatus(input: $input) {
      success
      message
      ticket {
        id
        uuid
        status
      }
    }
  }
`;
