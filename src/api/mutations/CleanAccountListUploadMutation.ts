import { graphql } from "react-relay";

export const CleanAccountListUploadMutation = graphql`
  mutation CleanAccountListUploadMutation(
    $tenantId: ID!
    $accounts: [AccountListEntryInput!]!
  ) {
    cleanAccountListUpload(tenantId: $tenantId, accounts: $accounts) {
      cleanedNames
      extractedChains
      splitAddresses
      dedupedInFile
      usedAi
      rows {
        name
        address
        city
        state
        zip
        chain
        notes
        lat
        lng
      }
    }
  }
`;
