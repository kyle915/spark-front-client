import { graphql } from "react-relay";

export const UpdateRequestStoreManagerMutation = graphql`
  mutation UpdateRequestStoreManagerMutation(
    $input: UpdateRequestStoreManagerInput!
  ) {
    updateRequestStoreManager(input: $input) {
      success
      message
      requestStoreManager {
        id
        uuid
        name
        phone
        requestId
      }
    }
  }
`;
