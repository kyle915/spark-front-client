import { graphql } from "react-relay";

export const CreateActivationPlanMutation = graphql`
  mutation CreateActivationPlanMutation($input: CreateActivationPlanInput!) {
    createActivationPlan(input: $input) {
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
