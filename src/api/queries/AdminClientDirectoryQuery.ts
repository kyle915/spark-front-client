import { graphql } from "react-relay";

export const AdminClientDirectoryQuery = graphql`
  query AdminClientDirectoryQuery {
    adminClientDirectory {
      totalBrands
      totalStakeholders
      multiBrandCount
      awaitingSignInCount
      brandCounts {
        tenantId
        tenantRelayId
        tenantUuid
        tenantName
        stakeholderCount
        awaitingSignInCount
        activeCount
      }
      stakeholders {
        userId
        userUuid
        email
        firstName
        lastName
        passwordSet
        lastLogin
        brands {
          tenantId
          tenantRelayId
          tenantUuid
          tenantName
          tenantSlug
          workspaceRole
        }
      }
    }
  }
`;

export default AdminClientDirectoryQuery;
