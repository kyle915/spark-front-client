import { graphql } from "react-relay";

export const AmbassadorDocumentsQuery = graphql`
  query ComplianceDocumentsQueriesAmbassadorDocsQuery($ambassadorId: ID!) {
    ambassadorDocuments(ambassadorId: $ambassadorId) {
      id
      uuid
      docType
      docTypeLabel
      title
      fileUrl
      originalFilename
      expiresOn
      expiryState
      status
      verificationStatus
      verifiedByName
      verifiedAt
      rejectionReason
      createdAt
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
`;

export const ComplianceDocumentsQueueQuery = graphql`
  query ComplianceDocumentsQueriesQueueQuery(
    $verificationStatus: String
    $docType: String
    $expiringWithinDays: Int
    $limit: Int = 100
  ) {
    complianceDocumentsSummary(expiringWithinDays: 30) {
      pendingCount
      expiringSoonCount
      expiredCount
      totalAttentionCount
    }
    complianceDocumentsQueue(
      verificationStatus: $verificationStatus
      docType: $docType
      expiringWithinDays: $expiringWithinDays
      limit: $limit
    ) {
      id
      uuid
      ambassadorId
      ambassadorUuid
      ambassadorName
      ambassadorEmail
      docType
      docTypeLabel
      title
      fileUrl
      originalFilename
      expiresOn
      expiryState
      status
      verificationStatus
      verifiedByName
      verifiedAt
      rejectionReason
      createdAt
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
`;

export const ComplianceDocumentsSummaryQuery = graphql`
  query ComplianceDocumentsQueriesSummaryQuery {
    complianceDocumentsSummary(expiringWithinDays: 30) {
      pendingCount
      expiringSoonCount
      expiredCount
      totalAttentionCount
    }
  }
`;
