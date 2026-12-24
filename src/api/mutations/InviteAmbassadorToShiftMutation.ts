import { graphql } from "react-relay";

/**
 * Admin books a specific BA on a specific event. Send `approved: true`:
 * without it the server refuses, because an offer could only be accepted in
 * the phone app, which is retired. See `useAssignToShift`.
 */
export const InviteAmbassadorToShiftMutation = graphql`
  mutation InviteAmbassadorToShiftMutation(
    $input: InviteAmbassadorToShiftInput!
  ) {
    inviteAmbassadorToShift(input: $input) {
      success
      message
      ambassadorEventUuid
    }
  }
`;
