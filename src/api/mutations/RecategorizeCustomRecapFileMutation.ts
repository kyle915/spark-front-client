import { graphql } from "react-relay";

/**
 * Staff-only in-place photo re-bucketing on a custom recap.
 *
 * Moves one CustomRecapFile into a target FileRecapCategory section by name
 * (or categoryId) without deleting or re-uploading the GCS blob. Returns the
 * FULL customRecapFiles list mirroring GetCustomRecapQuery so Relay merges the
 * updated section grouping directly into the store without a full page reload.
 */
export const RecategorizeCustomRecapFileMutation = graphql`
  mutation RecategorizeCustomRecapFileMutation(
    $input: RecategorizeCustomRecapFileInput!
  ) {
    recategorizeCustomRecapFile(input: $input) {
      success
      message
      customRecap {
        id
        uuid
        customRecapFiles {
          id
          name
          url
          displayUrl
          approved
          fileRecapCategory {
            name
          }
          fileType {
            name
          }
        }
      }
    }
  }
`;
