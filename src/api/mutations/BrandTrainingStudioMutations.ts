import { graphql } from "react-relay";

export const UpsertTrainingHubMutation = graphql`
  mutation BrandTrainingStudioMutationsUpsertHubMutation(
    $input: UpsertTrainingHubInput!
  ) {
    upsertTrainingHub(input: $input) {
      success
      message
      studio {
        hubId
        code
        publicUrl
        title
        subtitle
        intro
        isActive
        enforcementMode
        requiredCredentials
        passingScorePct
        quizVersion
        attestationText
        certValidDays
      }
    }
  }
`;

export const UpsertTrainingResourceMutation = graphql`
  mutation BrandTrainingStudioMutationsUpsertResourceMutation(
    $input: UpsertTrainingResourceInput!
  ) {
    upsertTrainingResource(input: $input) {
      success
      message
      studio {
        hubId
        code
        publicUrl
        resources {
          id
          order
          kind
          title
          description
          url
          embedUrl
          metaLabel
          published
        }
      }
    }
  }
`;

export const DeleteTrainingResourceMutation = graphql`
  mutation BrandTrainingStudioMutationsDeleteResourceMutation(
    $tenantId: ID!
    $resourceId: ID!
  ) {
    deleteTrainingResource(tenantId: $tenantId, resourceId: $resourceId) {
      success
      message
    }
  }
`;

export const SaveTrainingQuizQuestionsMutation = graphql`
  mutation BrandTrainingStudioMutationsSaveQuizMutation(
    $input: SaveTrainingQuizInput!
  ) {
    saveTrainingQuizQuestions(input: $input) {
      success
      message
      studio {
        quizVersion
        passingScorePct
        attestationText
        quizQuestions {
          id
          order
          prompt
          choices
          correctIndex
          explanation
          isActive
        }
      }
    }
  }
`;

export const DraftBrandKitWithAiMutation = graphql`
  mutation BrandTrainingStudioMutationsDraftKitAiMutation($tenantId: ID!) {
    draftBrandKitWithAi(tenantId: $tenantId) {
      success
      message
      talkingPoints
      shopperFaqs {
        question
        answer
      }
    }
  }
`;

export const DraftTrainingQuizWithAiMutation = graphql`
  mutation BrandTrainingStudioMutationsDraftQuizAiMutation($tenantId: ID!) {
    draftTrainingQuizWithAi(tenantId: $tenantId) {
      success
      message
      attestationText
      questions {
        order
        prompt
        choices
        correctIndex
        explanation
      }
    }
  }
`;

export const PromoteBaQuestionToFaqMutation = graphql`
  mutation BrandTrainingStudioMutationsPromoteFaqMutation(
    $input: PromoteBaQuestionInput!
  ) {
    promoteBaQuestionToFaq(input: $input) {
      success
      message
    }
  }
`;

export const NudgeUncertifiedBaMutation = graphql`
  mutation BrandTrainingStudioMutationsNudgeBaMutation(
    $input: NudgeUncertifiedBaInput!
  ) {
    nudgeUncertifiedBa(input: $input) {
      success
      message
      channels
    }
  }
`;
