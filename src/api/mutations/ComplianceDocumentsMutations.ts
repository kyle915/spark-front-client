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
        expiresOn
        expiryState
        verificationStatus
        verifiedByName
        verifiedAt
        rejectionReason
      }
    }
  }
`;

export const AnalyzeAmbassadorDocumentMutation = graphql`
  mutation ComplianceDocumentsMutationsAnalyzeMutation($documentId: ID!) {
    analyzeAmbassadorDocument(documentId: $documentId) {
      success
      message
      document {
        id
        expiresOn
        expiryState
        aiVerification {
          checked
          detectedDocType
          holderName
          holderNameMatches
          issuingState
          certificateNumber
          expiresOn
          isExpired
          isBlurryOrUnreadable
          confidence
          warnings
          summary
          checkedAt
        }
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
