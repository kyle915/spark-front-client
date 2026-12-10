import { graphql } from "react-relay";

export const PilotQueriesStarterCatalogQuery = graphql`
  query PilotQueriesStarterCatalogQuery {
    selfServeStarterCatalog {
      signupEnabled
      starters {
        key
        name
        slug
        description
        templateName
        defaultSkuHint
      }
    }
  }
`;
