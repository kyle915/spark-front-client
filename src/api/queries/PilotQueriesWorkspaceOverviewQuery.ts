import { graphql } from "react-relay";

export const PilotQueriesWorkspaceOverviewQuery = graphql`
  query PilotQueriesWorkspaceOverviewQuery {
    workspaceOverview {
      tenantUuid
      tenantName
      mode
      planTier
      defaultContributionPerUnit
      viewerRole
      viewerProviderUuid
      viewerProviderName
      isBrandAdmin
      canViewConsolidated
      canEditBrandOps
      canApproveRecaps
      canEditFinance
      canApproveSpend
      canManagePos
      providers {
        uuid
        name
        slug
        contactEmail
        isIgniteManaged
        includeInCombinedReporting
        inclusionNotes
      }
      members {
        uuid
        userId
        email
        fullName
        workspaceRole
        providerUuid
        providerName
        canApproveRecaps
        canApproveFinance
        canApproveSpend
        status
        createdAt
      }
      invitations {
        uuid
        email
        workspaceRole
        providerName
        status
        token
        expiresAt
      }
      assignments {
        uuid
        providerUuid
        providerName
        scopeType
        programName
        visitUuid
        storeLabel
        status
        submissionCode
        dueDate
        notes
        responseNote
      }
      auditLogs {
        uuid
        actorEmail
        category
        action
        summary
        createdAt
      }
      programs {
        id
        name
        subtitle
      }
      stores {
        id
        name
        subtitle
      }
      products {
        id
        name
        subtitle
      }
    }
  }
`;
