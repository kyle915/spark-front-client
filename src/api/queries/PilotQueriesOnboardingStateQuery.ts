import { graphql } from "react-relay";

export const PilotQueriesOnboardingStateQuery = graphql`
  query PilotQueriesOnboardingStateQuery {
    onboardingState {
      tenantUuid
      tenantName
      tenantSlug
      workspaceMode
      planCode
      planDisplayName
      businessTimezone
      stepsCompleted
      totalSteps
      stepWorkspaceCreated
      stepProgramSelected
      stepContributorInvited
      stepMobileLinkOpened
      stepFirstVisitCompleted
      starterTemplateKey
      starterProgramName
      starterRecapTemplateName
      submissionCode
      firstVisitUuid
      firstVisitStoreLabel
      firstVisitStatus
      firstSharedToken
      completedVisitsUsed
      includedVisits
      recentVisits {
        uuid
        storeLabel
        visitDate
        status
        samplesDistributed
        consumersSampled
        repObservedUnits
        completedAt
        submissionCount
      }
      starters {
        key
        name
        slug
        description
        templateName
        defaultSkuHint
      }
    }
  }
`;
