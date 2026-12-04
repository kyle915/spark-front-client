import { graphql } from "react-relay";

export const PilotMutationsSelectStarterProgramMutation = graphql`
  mutation PilotMutationsSelectStarterProgramMutation(
    $starterKey: String!
    $customProgramName: String!
    $starterSkuName: String!
  ) {
    selectOnboardingStarterProgram(
      starterKey: $starterKey
      customProgramName: $customProgramName
      starterSkuName: $starterSkuName
    ) {
      ok
      error
      targetUuid
      status
    }
  }
`;
