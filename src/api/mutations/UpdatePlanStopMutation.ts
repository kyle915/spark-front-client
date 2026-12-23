import { graphql } from "react-relay";

export const UpdatePlanStopMutation = graphql`
  mutation UpdatePlanStopMutation($input: UpdatePlanStopInput!) {
    updatePlanStop(input: $input) {
      success
      message
      clientMutationId
      requestUuid
      statusSlug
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
