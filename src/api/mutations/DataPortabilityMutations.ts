import { graphql } from "react-relay";

export const SaveClientSheetSyncUrlMutation = graphql`
  mutation DataPortabilityMutationsSaveClientSheetSyncUrlMutation(
    $tenantId: ID!
    $sheetUrl: String!
  ) {
    saveClientSheetSyncUrl(tenantId: $tenantId, sheetUrl: $sheetUrl) {
      ok
      message
      sheetUrl
    }
  }
`;

export const TriggerClientSheetSyncMutation = graphql`
  mutation DataPortabilityMutationsTriggerClientSheetSyncMutation(
    $tenantId: ID!
    $sheetUrl: String
  ) {
    triggerClientSheetSync(tenantId: $tenantId, sheetUrl: $sheetUrl) {
      ok
      message
      sheetUrl
      tabsSynced
      totalRows
    }
  }
`;

export const ExportFullBrandDataPackMutation = graphql`
  mutation DataPortabilityMutationsExportFullBrandDataPackMutation(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    exportFullBrandDataPack(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      ok
      message
      filename
      mimeType
      isBase64
      content
      totalRows
    }
  }
`;

export const MintBiFeedTokenMutation = graphql`
  mutation DataPortabilityMutationsMintBiFeedTokenMutation(
    $tenantId: ID!
    $revokePrevious: Boolean = false
  ) {
    mintBiFeedToken(tenantId: $tenantId, revokePrevious: $revokePrevious) {
      ok
      message
      token
      expiresAt
      datasets {
        key
        label
        description
        urlPath
      }
    }
  }
`;

export const RevokeBiFeedTokensMutation = graphql`
  mutation DataPortabilityMutationsRevokeBiFeedTokensMutation($tenantId: ID!) {
    revokeBiFeedTokens(tenantId: $tenantId) {
      ok
      message
    }
  }
`;

export const CreatePhotoAlbumShareLinkMutation = graphql`
  mutation DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation(
    $tenantId: ID!
    $photoIds: [String!]!
    $title: String!
    $note: String!
  ) {
    createPhotoAlbumShareLink(
      tenantId: $tenantId
      photoIds: $photoIds
      title: $title
      note: $note
    ) {
      ok
      message
      token
      urlPath
      photoCount
      expiresAt
    }
  }
`;
