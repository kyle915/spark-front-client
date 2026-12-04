import { graphql } from "react-relay";

export const PilotMutationsAttachExceptionProofMutation = graphql`
  mutation PilotMutationsAttachExceptionProofMutation(
    $exceptionUuid: String!
    $proofUrl: String!
    $label: String!
    $isItemized: Boolean!
    $verifiedAmount: String
  ) {
    attachFinanceExceptionProof(
      exceptionUuid: $exceptionUuid
      proofUrl: $proofUrl
      label: $label
      isItemized: $isItemized
      verifiedAmount: $verifiedAmount
    ) {
      ok
      error
      targetUuid
    }
  }
`;
