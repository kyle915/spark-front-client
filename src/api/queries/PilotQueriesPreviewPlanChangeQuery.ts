import { graphql } from "react-relay";

export const PilotQueriesPreviewPlanChangeQuery = graphql`
  query PilotQueriesPreviewPlanChangeQuery($targetPlanCode: String!) {
    previewSubscriptionPlanChange(targetPlanCode: $targetPlanCode) {
      currentPlanCode
      targetPlanCode
      targetDisplayName
      isQuoteOnly
      canSelfServeConfirm
      monthlyPriceUsd
      chargeTodayUsd
      includedVisits
      changeKind
      effectiveDateLabel
      paidThroughDate
      disclosure
    }
  }
`;
