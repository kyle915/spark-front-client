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

export const DeleteAmbassadorDocumentAdminMutation = graphql`
  mutation ComplianceDocumentsMutationsDeleteAdminMutation($documentId: ID!) {
    deleteAmbassadorDocumentAdmin(documentId: $documentId) {
      success
      message
    }
  }
`;

export const RevokeBrandCertificationMutation = graphql`
  mutation ComplianceDocumentsMutationsRevokeCertMutation($certificationId: ID!) {
    revokeBrandCertification(certificationId: $certificationId) {
      success
      message
    }
  }
`;
