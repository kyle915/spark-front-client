import { graphql } from "react-relay";

/**
 * Email-invite a new Brand Ambassador to the tenant.
 *
 * Backend creates an AmbassadorInvitation row and emails a magic-link
 * activation URL. The BA accepts via `acceptAmbassadorInvitation`
 * (already wired) which finishes account creation.
 *
 * Used from the /talent page header — admins can onboard fresh BAs
 * without leaving the roster. Nevena flagged this gap after Yvette
 * went missing from the list (no path to add a new BA).
 *
 * Only used while AMBASSADOR_SIGN_IN_ENABLED is on. With it off, the Talent
 * page adds people directly (see talent/addAmbassador.ts).
 */
export const CreateAmbassadorInvitationMutation = graphql`
  mutation CreateAmbassadorInvitationMutation(
    $input: CreateAmbassadorInvitationInput!
  ) {
    createAmbassadorInvitation(input: $input) {
      success
      message
      invitation {
        id
        email
      }
    }
  }
`;
