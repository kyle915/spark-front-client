import { graphql } from "react-relay";

export const UpdateActivationPlanMutation = graphql`
  mutation UpdateActivationPlanMutation($input: UpdateActivationPlanInput!) {
    updateActivationPlan(input: $input) {
      success
      message
      clientMutationId
      activationPlan {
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
  }
`;
