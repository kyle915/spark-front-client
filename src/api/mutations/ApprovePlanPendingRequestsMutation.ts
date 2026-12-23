import { graphql } from "react-relay";

export const ApprovePlanPendingRequestsMutation = graphql`
  mutation ApprovePlanPendingRequestsMutation(
    $input: ApprovePlanPendingRequestsInput!
  ) {
    approvePlanPendingRequests(input: $input) {
      success
      message
      clientMutationId
      approvedCount
      activationPlan {
        id
        uuid
        stage
        requestCount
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
