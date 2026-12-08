import { graphql } from "react-relay";

export const AssignUserDistributorMutation = graphql`
  mutation DistributorScopeMutationsAssignMutation(
    $userId: ID!
    $distributorId: ID!
  ) {
    assignUserDistributor(userId: $userId, distributorId: $distributorId) {
      success
      message
      assignment {
        id
        userId
        userEmail
        userName
        distributorId
        distributorName
      }
    }
  }
`;

export const RemoveUserDistributorMutation = graphql`
  mutation DistributorScopeMutationsRemoveMutation(
    $userId: ID!
    $distributorId: ID!
  ) {
    removeUserDistributor(userId: $userId, distributorId: $distributorId) {
      success
      message
    }
  }
`;
