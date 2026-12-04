import { graphql } from "react-relay";

export const PilotMutationsSetBuyerDigestMutation = graphql`
  mutation PilotMutationsSetBuyerDigestMutation(
    $enabled: Boolean!
    $recipientEmails: String
  ) {
    setBuyerWeeklyDigest(
      enabled: $enabled
      recipientEmails: $recipientEmails
    ) {
      ok
      error
      targetUuid
    }
  }
`;
