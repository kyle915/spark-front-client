import { graphql } from "react-relay";

export const BrandTrainingStudioQuery = graphql`
  query BrandTrainingStudioQueriesStudioQuery($tenantId: ID!) {
    brandTrainingStudio(tenantId: $tenantId) {
      tenantId
      tenantName
      hubId
      code
      publicUrl
      title
      subtitle
      intro
      isActive
      enforcementMode
      requiredCredentials
      availableCredentials {
        docType
        label
      }
      passingScorePct
      quizVersion
      attestationText
      certValidDays
      certifiedCount
      needsRecertCount
      canManageEnforcement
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
      quizQuestions {
        id
        order
        prompt
        choices
        correctIndex
        explanation
        isActive
      }
      recentQuestions {
        question
        answer
        outcome
        askedAt
        source
      }
    }
  }
`;

export const BrandReadinessRosterQuery = graphql`
  query BrandTrainingStudioQueriesRosterQuery($tenantId: ID!, $daysAhead: Int!) {
    brandReadinessRoster(tenantId: $tenantId, daysAhead: $daysAhead) {
      tenantId
      trainingUrl
      hasQuiz
      enforcementMode
      requiredCredentials
      totalUpcomingBas
      certifiedBas
      needsRecertBas
      uncertifiedBas
      missingCredBas
      rows {
        ambassadorId
        ambassadorUuid
        name
        email
        phone
        nextShiftDate
        nextShiftVenue
        upcomingShiftCount
        status
        certified
        needsRecert
        certificationId
        certifiedAt
        quizVersion
        currentVersion
        missingCredentials
        missingCredentialLabels
        canNudgeEmail
        canNudgeSms
      }
    }
  }
`;

export const TrainingAssetDownloadUrlQuery = graphql`
  query BrandTrainingStudioQueriesDownloadUrlQuery($filePath: String!) {
    getDownloadUrl(filePath: $filePath)
  }
`;
