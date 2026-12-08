import { graphql } from "react-relay";

export const LinkTenantToCloseMutation = graphql`
  mutation SalesAssistMutationsLinkTenantMutation(
    $tenantId: ID!
    $closeLeadId: String!
    $closeOpportunityId: String
    $renewalDate: String
    $contactEmail: String
  ) {
    linkTenantToClose(
      tenantId: $tenantId
      closeLeadId: $closeLeadId
      closeOpportunityId: $closeOpportunityId
      renewalDate: $renewalDate
      contactEmail: $contactEmail
    ) {
      ok
      reason
      link {
        id
        tenantId
        tenantName
        closeLeadId
        closeOpportunityId
        renewalDate
        contactEmail
        active
      }
    }
  }
`;

export const UnlinkTenantFromCloseMutation = graphql`
  mutation SalesAssistMutationsUnlinkTenantMutation($tenantId: ID!) {
    unlinkTenantFromClose(tenantId: $tenantId) {
      ok
      reason
    }
  }
`;
