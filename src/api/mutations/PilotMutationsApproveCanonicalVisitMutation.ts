import { graphql } from "react-relay";

export const PilotMutationsApproveCanonicalVisitMutation = graphql`
  mutation PilotMutationsApproveCanonicalVisitMutation($visitUuid: String!) {
    approveCanonicalVisitRecap(visitUuid: $visitUuid) {
      ok
      error
      targetUuid
      status
    }
  }
`;
