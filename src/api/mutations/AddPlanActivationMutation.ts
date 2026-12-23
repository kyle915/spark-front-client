import { graphql } from "react-relay";

export const AddPlanActivationMutation = graphql`
  mutation AddPlanActivationMutation($input: AddPlanActivationInput!) {
    addPlanActivation(input: $input) {
      success
      message
      clientMutationId
      requestUuid
      activationPlan {
        id
        uuid
        requestCount
        activationTypes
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
