import { graphql } from "react-relay";

export const UpdateBuyerInquiryStatusMutation = graphql`
  mutation UpdateBuyerInquiryStatusMutation(
    $inquiryUuid: String!
    $status: String!
    $note: String
    $tenantId: ID
  ) {
    updateBuyerInquiryStatus(
      inquiryUuid: $inquiryUuid
      status: $status
      note: $note
      tenantId: $tenantId
    ) {
      ok
      error
      inquiry {
        uuid
        status
        statusUpdatedAt
        statusNote
      }
    }
  }
`;
