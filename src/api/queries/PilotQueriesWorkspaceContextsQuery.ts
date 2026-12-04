import { graphql } from "react-relay";

export const PilotQueriesWorkspaceContextsQuery = graphql`
  query PilotQueriesWorkspaceContextsQuery {
    myWorkspaceContexts {
      membershipUuid
      tenantUuid
      tenantName
      tenantSlug
      workspaceRole
      providerUuid
      providerName
      canApproveRecaps
      canApproveFinance
      canApproveSpend
      displayLabel
      isCurrent
    }
  }
`;
