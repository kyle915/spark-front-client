import { graphql } from "react-relay";

export const SetProductArchivedMutation = graphql`
  mutation SetProductArchivedMutation($input: SetProductArchivedInput!) {
    setProductArchived(input: $input) {
      success
      message
      clientMutationId
      product {
        id
        uuid
        name
        description
        image
        isArchived
        archivedAt
        productType {
          id
          name
        }
        tenantId
        createdAt
        updatedAt
      }
    }
  }
`;
