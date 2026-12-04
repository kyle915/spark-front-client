import { graphql } from "react-relay";

export const PilotMutationsRegisterProviderMutation = graphql`
  mutation PilotMutationsRegisterProviderMutation(
    $name: String!
    $contactEmail: String!
    $slug: String!
  ) {
    registerProviderOrganization(
      name: $name
      contactEmail: $contactEmail
      slug: $slug
    ) {
      ok
      error
      targetUuid
    }
  }
`;
