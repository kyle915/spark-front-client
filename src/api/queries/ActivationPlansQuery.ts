import { graphql } from "react-relay";

export const ActivationPlansQuery = graphql`
  query ActivationPlansQuery($tenantId: ID, $first: Int) {
    activationPlans(tenantId: $tenantId, first: $first) {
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
