import { graphql } from "react-relay";

export const RecapAiQaQuery = graphql`
  query RecapAiQaQueriesSummaryQuery($recapId: ID!, $isCustom: Boolean!) {
    recapReviewerSummary(
      recapId: $recapId
      isCustom: $isCustom
      generateIfMissing: false
    ) {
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
