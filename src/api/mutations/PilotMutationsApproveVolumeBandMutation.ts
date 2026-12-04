import { graphql } from "react-relay";

export const PilotMutationsApproveVolumeBandMutation = graphql`
  mutation PilotMutationsApproveVolumeBandMutation(
    $agreedVolumeBandVisits: Int
    $overageAgreementApproved: Boolean!
    $overageUnitPriceUsd: String
  ) {
    approveVolumeBandOrOverage(
      agreedVolumeBandVisits: $agreedVolumeBandVisits
      overageAgreementApproved: $overageAgreementApproved
      overageUnitPriceUsd: $overageUnitPriceUsd
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
