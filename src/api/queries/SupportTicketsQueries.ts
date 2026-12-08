import { graphql } from "react-relay";

export const TenantSupportTicketsQuery = graphql`
  query SupportTicketsQueriesTenantQuery($tenantId: ID!) {
    tenantSupportTickets(tenantId: $tenantId) {
      id
      uuid
      subject
      body
      category
      status
      createdAt
      createdBy {
        id
        firstName
        lastName
        email
      }
      tenant {
        id
        name
      }
    }
  }
`;

export const SupportTicketsQueueQuery = graphql`
  query SupportTicketsQueriesQueueQuery(
    $status: String
    $category: String
    $tenantId: ID
    $limit: Int = 100
  ) {
    supportTicketsQueue(
      status: $status
      category: $category
      tenantId: $tenantId
      limit: $limit
    ) {
      id
      uuid
      subject
      body
      category
      status
      createdAt
      createdBy {
        id
        firstName
        lastName
        email
      }
      tenant {
        id
        name
      }
    }
  }
`;
