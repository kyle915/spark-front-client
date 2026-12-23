import { graphql } from "react-relay";

export const BulkAddPlanActivationsMutation = graphql`
  mutation BulkAddPlanActivationsMutation(
    $input: BulkAddPlanActivationsInput!
  ) {
    bulkAddPlanActivations(input: $input) {
      success
      message
      clientMutationId
      createdCount
      failedCount
      requestUuids
      errors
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
