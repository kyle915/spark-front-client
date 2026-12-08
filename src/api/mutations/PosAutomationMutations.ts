import { graphql } from "react-relay";

export const DeletePosFeedConfigMutation = graphql`
  mutation PosAutomationMutationsDeletePosFeedConfigMutation(
    $feedUuid: String!
  ) {
    deletePosFeedConfig(feedUuid: $feedUuid) {
      ok
      targetUuid
      error
    }
  }
`;

export const SuggestPosAliasesWithAiMutation = graphql`
  mutation PosAutomationMutationsSuggestPosAliasesWithAiMutation($limit: Int!) {
    suggestPosAliasesWithAi(limit: $limit) {
      source
      suggestions {
        kind
        rawKey
        rowCount
        sampleRowUuids
        suggestedId
        suggestedLabel
        confidence
        reason
      }
    }
  }
`;

export const BulkResolvePosAliasesMutation = graphql`
  mutation PosAutomationMutationsBulkResolvePosAliasesMutation(
    $mappings: [PosAliasResolutionInput!]!
  ) {
    bulkResolvePosAliases(mappings: $mappings) {
      ok
      resolvedRows
      aliasesSaved
      importsUpdated
      error
    }
  }
`;
