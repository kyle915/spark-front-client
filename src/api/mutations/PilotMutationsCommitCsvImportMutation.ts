import { graphql } from "react-relay";

export const PilotMutationsCommitCsvImportMutation = graphql`
  mutation PilotMutationsCommitCsvImportMutation(
    $providerUuid: String!
    $csvText: String!
    $filename: String!
    $mappingUuid: String
    $presetKey: String
    $columnMapJson: String
    $confirmColumnMap: Boolean!
    $saveMappingName: String
    $isHistorical: Boolean!
  ) {
    commitProviderCsvImport(
      providerUuid: $providerUuid
      csvText: $csvText
      filename: $filename
      mappingUuid: $mappingUuid
      presetKey: $presetKey
      columnMapJson: $columnMapJson
      confirmColumnMap: $confirmColumnMap
      saveMappingName: $saveMappingName
      isHistorical: $isHistorical
    ) {
      ok
      error
      targetUuid
    }
  }
`;
