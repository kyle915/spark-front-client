import { graphql } from "react-relay";

export const ClientSheetSyncConfigQuery = graphql`
  query DataPortabilityQueriesClientSheetSyncConfigQuery($tenantId: ID!) {
    clientSheetSyncConfig(tenantId: $tenantId) {
      sheetUrl
      serviceAccountEmail
      configured
      availableTabs
      datasets {
        key
        label
        description
        urlPath
      }
    }
  }
`;
