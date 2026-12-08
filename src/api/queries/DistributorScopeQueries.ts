import { graphql } from "react-relay";

export const MyDistributorScopeQuery = graphql`
  query DistributorScopeQueriesMyScopeQuery($tenantId: ID) {
    myDistributorScope(tenantId: $tenantId) {
      isDistributorScoped
      distributorIds
      distributorNames
    }
  }
`;

export const UserDistributorsQuery = graphql`
  query DistributorScopeQueriesUserDistributorsQuery($tenantId: ID, $userId: ID) {
    userDistributors(tenantId: $tenantId, userId: $userId) {
      id
      userId
      userEmail
      userName
      distributorId
      distributorName
    }
  }
`;
