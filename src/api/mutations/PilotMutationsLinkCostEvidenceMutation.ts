import { graphql } from "react-relay";

export const PilotMutationsLinkCostEvidenceMutation = graphql`
  mutation PilotMutationsLinkCostEvidenceMutation(
    $costLineUuid: String!
    $proofUrl: String!
    $label: String!
    $verifiedAmount: String
    $isItemized: Boolean!
  ) {
    linkCostEvidence(
      costLineUuid: $costLineUuid
      proofUrl: $proofUrl
      label: $label
      verifiedAmount: $verifiedAmount
      isItemized: $isItemized
    ) {
      ok
      error
      targetUuid
    }
  }
`;
