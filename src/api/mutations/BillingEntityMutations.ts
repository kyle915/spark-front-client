import { graphql } from "react-relay";

export const CreateBillingEntityMutation = graphql`
  mutation BillingEntityMutationsCreateMutation(
    $input: CreateBillingEntityInput!
  ) {
    createBillingEntity(input: $input) {
      success
      message
      billingEntity {
        id
        uuid
        name
        state {
          id
          name
          code
        }
      }
    }
  }
`;

export const UpdateBillingEntityMutation = graphql`
  mutation BillingEntityMutationsUpdateMutation(
    $input: UpdateBillingEntityInput!
  ) {
    updateBillingEntity(input: $input) {
      success
      message
      billingEntity {
        id
        uuid
        name
        state {
          id
          name
          code
        }
      }
    }
  }
`;
