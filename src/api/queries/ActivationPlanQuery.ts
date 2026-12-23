import { graphql } from "react-relay";

export const ActivationPlanQuery = graphql`
  query ActivationPlanQuery($id: ID, $uuid: String) {
    activationPlan(id: $id, uuid: $uuid) {
      id
      uuid
      name
      conceptBrief
      startDate
      endDate
      markets
      activationTypes
      stage
      requestCount
      targetCount
      targetSamples
      targetUnitsSold
      targetCases
      budgetDollars
      focusRetailers
      focusSkus
      ownerId
      ownerName
      ownerEmail
      pipeline {
        planned
        approved
        staffed
        executed
        verified
        recapsDue
      }
      outcomes {
        consumersSampled
        samplesDistributed
        unitsSold
        casesCommitted
        conversionPct
        conversionUnits
        conversionBase
        actualSpend
        pendingApprovalCount
        channelCounts {
          channel
          label
          count
        }
      }
    }
  }
`;
