import { graphql } from "react-relay";

export const SetTenantRecapSkipEmailsMutation = graphql`
  mutation SetTenantRecapSkipEmailsMutation($tenantId: ID!, $emails: String!) {
    setTenantRecapSkipEmails(tenantId: $tenantId, emails: $emails) {
      id
      recapSkipEmails
    }
  }
`;
