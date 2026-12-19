import { graphql } from "react-relay";

export const RecapFileDownloadUrlMutation = graphql`
  mutation RecapFileDownloadUrlMutation($input: RecapFileDownloadUrlInput!) {
    recapFileDownloadUrl(input: $input) {
      success
      message
      fileUrl
    }
  }
`;
