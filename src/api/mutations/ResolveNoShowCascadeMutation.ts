import { graphql } from "react-relay";

/** Staff-only closeout for a no-show backup cascade alert (covered, resolved, or dismissed). */
export const ResolveNoShowCascadeMutation = graphql`
  mutation ResolveNoShowCascadeMutation($input: ResolveNoShowCascadeInput!) {
    resolveNoShowCascade(input: $input) {
      success
      message
      alert {
        uuid
        status
        notes
        resolvedAt
      }
    }
  }
`;
