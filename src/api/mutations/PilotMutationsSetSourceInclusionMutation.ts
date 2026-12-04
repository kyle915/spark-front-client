import { graphql } from "react-relay";

export const PilotMutationsSetSourceInclusionMutation = graphql`
  mutation PilotMutationsSetSourceInclusionMutation(
    $providerUuid: String!
    $includeInCombinedReporting: Boolean!
    $notes: String!
  ) {
    setProviderSourceInclusion(
      providerUuid: $providerUuid
      includeInCombinedReporting: $includeInCombinedReporting
      notes: $notes
    ) {
      ok
      error
      targetUuid
    }
  }
`;
