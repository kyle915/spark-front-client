import { graphql } from "react-relay";

export const PilotMutationsImportPosMutation = graphql`
  mutation PilotMutationsImportPosMutation(
    $retailerBanner: String!
    $csvText: String!
    $filename: String!
    $feedCompleteness: String!
    $columnMapJson: String
    $presetKey: String
  ) {
    importRetailerPosSales(
      retailerBanner: $retailerBanner
      csvText: $csvText
      filename: $filename
      feedCompleteness: $feedCompleteness
      columnMapJson: $columnMapJson
      presetKey: $presetKey
    ) {
      ok
      error
      targetUuid
    }
  }
`;
