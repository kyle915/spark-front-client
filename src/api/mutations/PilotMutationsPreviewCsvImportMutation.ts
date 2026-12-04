import { graphql } from "react-relay";

export const PilotMutationsPreviewCsvImportMutation = graphql`
  mutation PilotMutationsPreviewCsvImportMutation(
    $providerUuid: String!
    $csvText: String!
    $mappingUuid: String
    $presetKey: String
    $columnMapJson: String
    $confirmColumnMap: Boolean!
  ) {
    previewProviderCsvImport(
      providerUuid: $providerUuid
      csvText: $csvText
      mappingUuid: $mappingUuid
      presetKey: $presetKey
      columnMapJson: $columnMapJson
      confirmColumnMap: $confirmColumnMap
    ) {
      headers
      resolvedMapJson
      columnGuessesJson
      totalRows
      createdCount
      updatedCount
      unchangedCount
      reviewCount
      errorCount
      rows {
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
