import { graphql } from "react-relay";

export const ResolveRecapClientFeedbackMutation = graphql`
  mutation ResolveRecapClientFeedbackMutation(
    $input: ResolveRecapClientFeedbackInput!
  ) {
    resolveRecapClientFeedback(input: $input) {
      success
      message
      recap {
        id
        approved
        clientSignoffStatus
        clientSignoffComment
        clientSignoffAt
        clientSignoffResolutionNote
        clientSignoffResolvedAt
        clientSignoffResolvedBy
      }
      customRecap {
        id
        approved
        clientSignoffStatus
        clientSignoffComment
        clientSignoffAt
        clientSignoffResolutionNote
        clientSignoffResolvedAt
        clientSignoffResolvedBy
      }
    }
  }
`;
