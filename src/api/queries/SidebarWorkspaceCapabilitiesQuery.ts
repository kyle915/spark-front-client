import { graphql } from "react-relay";

export const SidebarWorkspaceCapabilitiesQuery = graphql`
  query SidebarWorkspaceCapabilitiesQuery {
    myWorkspaceContexts {
      tenantUuid
      providerUuid
      workspaceRole
    }
    workspaceOverview {
      mode
      planTier
      viewerProviderUuid
      providers {
        uuid
        isIgniteManaged
      }
    }
  }
`;
