import { graphql } from "react-relay";

export const PilotMutationsSetContributionMutation = graphql`
  mutation PilotMutationsSetContributionMutation($contributionPerUnit: String!) {
    setWorkspaceDefaultContribution(contributionPerUnit: $contributionPerUnit) {
      ok
      error
      targetUuid
    }
  }
`;
