import { graphql } from "react-relay";

export const PilotMutationsUpsertPosFeedMutation = graphql`
  mutation PilotMutationsUpsertPosFeedMutation(
    $retailerBanner: String!
    $presetKey: String!
    $sourceKind: String!
    $enabled: Boolean!
    $defaultFeedCompleteness: String!
    $notes: String!
    $remintToken: Boolean!
    $feedUuid: String
  ) {
    upsertPosFeedConfig(
      retailerBanner: $retailerBanner
      presetKey: $presetKey
      sourceKind: $sourceKind
      enabled: $enabled
      defaultFeedCompleteness: $defaultFeedCompleteness
      notes: $notes
      remintToken: $remintToken
      feedUuid: $feedUuid
    ) {
      ok
      error
      targetUuid
    }
  }
`;
