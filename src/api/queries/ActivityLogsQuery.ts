import { graphql } from "react-relay";

export const ActivityLogsQuery = graphql`
  query ActivityLogsQuery($first: Int = 50, $kind: String) {
    activityLogs(first: $first, kind: $kind) {
      uuid
      kind
      summary
      metadataJson
      actorEmail
      actorName
      createdAt
    }
  }
`;
