import { graphql } from "react-relay";

export const VerifyAmbassadorDocumentMutation = graphql`
  mutation ComplianceDocumentsMutationsVerifyMutation(
    $input: VerifyAmbassadorDocumentInput!
  ) {
    verifyAmbassadorDocument(input: $input) {
      success
      message
      document {
        id
        verificationStatus
        verifiedByName
        verifiedAt
        rejectionReason
      }
    }
  }
`;
