import { graphql } from "react-relay";

export const BrandKitQuery = graphql`
  query BrandKitQuery($tenantId: ID!) {
    brandKit(tenantId: $tenantId) {
      tenantId
      tenantName
      targetMsrp
      talkingPoints
      trainingUrl
      canReview
      activeSkus {
        id
        uuid
        name
        description
        category
        imageUrl
      }
      shopperFaqs {
        question
        answer
      }
      prepLinks {
        label
        kind
        url
        note
      }
      pendingProposals {
        id
        uuid
        status
        proposedTalkingPoints
        proposedShopperFaqs {
          question
          answer
        }
        proposedTargetMsrp
        clearTargetMsrp
        proposedPrepLinks {
          label
          kind
          url
          note
        }
        summaryNote
        createdByName
        createdByEmail
        createdAt
        reviewedByName
        reviewedAt
        reviewNote
      }
      recentProposals {
        id
        uuid
        status
        proposedTalkingPoints
        proposedShopperFaqs {
          question
          answer
        }
        proposedTargetMsrp
        clearTargetMsrp
        proposedPrepLinks {
          label
          kind
          url
          note
        }
        summaryNote
        createdByName
        createdByEmail
        createdAt
        reviewedByName
        reviewedAt
        reviewNote
      }
    }
  }
`;

export default BrandKitQuery;
