import { graphql } from "react-relay";

export const PilotQueriesImportsPageQuery = graphql`
  query PilotQueriesImportsPageQuery {
    workspaceOverview {
      tenantName
      viewerRole
      viewerProviderUuid
      viewerProviderName
      isBrandAdmin
      canViewConsolidated
      canEditBrandOps
      providers {
        uuid
        name
        includeInCombinedReporting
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
    providerImportWorkspace {
      presets {
        key
        label
        columnMapJson
      }
      savedMappings {
        uuid
        providerUuid
        providerName
        name
        presetKey
        columnMapJson
        isDefault
      }
      recentJobs {
        uuid
        providerUuid
        providerName
        filename
        status
        isHistorical
        totalRows
        createdCount
        updatedCount
        unchangedCount
        reviewCount
        errorCount
        createdAt
      }
      reviewQueue {
        rowUuid
        rowNumber
        status
        errorCode
        message
        rawRowJson
        normalizedRowJson
      }
    }
  }
`;
