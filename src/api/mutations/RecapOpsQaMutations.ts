import { graphql } from "react-relay";

export const RunRecapAiQaMutation = graphql`
  mutation RecapOpsQaMutationsSummarizeMutation($recapId: ID!, $isCustom: Boolean!) {
    summarizeRecap(recapId: $recapId, isCustom: $isCustom) {
      whatHappened
      followUpQuestion
      cached
      source
      looksOff {
        code
        label
        severity
      }
      feedback {
        themes
        competitorProducts
        objections
        purchaseIntent
      }
      visualQaNotes
      moderationFlags
      safetyWarning
    }
  }
`;

export const DeclineCustomRecapMutation = graphql`
  mutation RecapOpsQaMutationsDeclineCustomMutation($input: DeclineCustomRecapInput!) {
    declineCustomRecap(input: $input) {
      success
      message
      customRecap {
        id
        uuid
        approved
      }
    }
  }
`;

export const BulkApproveCleanRecapsMutation = graphql`
  mutation RecapOpsQaMutationsBulkApproveCleanMutation(
    $input: BulkApproveCleanRecapsInput!
  ) {
    bulkApproveCleanRecaps(input: $input) {
      success
      message
      updatedCount
      skippedCount
    }
  }
`;
