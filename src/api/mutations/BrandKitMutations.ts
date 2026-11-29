import { graphql } from "react-relay";

export const ProposeBrandKitUpdateMutation = graphql`
  mutation BrandKitMutationsProposeMutation(
    $input: ProposeBrandKitUpdateInput!
  ) {
    proposeBrandKitUpdate(input: $input) {
      success
      message
      proposal {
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
      brandKit {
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
  }
`;

export const ReviewBrandKitProposalMutation = graphql`
  mutation BrandKitMutationsReviewMutation(
    $input: ReviewBrandKitProposalInput!
  ) {
    reviewBrandKitProposal(input: $input) {
      success
      message
      proposal {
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
      brandKit {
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
  }
`;
