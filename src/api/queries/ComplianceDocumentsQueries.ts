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
    }
  }
`;
