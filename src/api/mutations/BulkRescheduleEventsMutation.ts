import { graphql } from "react-relay";

/**
 * Bulk-shift up to 50 events by a relative day delta or onto one target date,
 * preserving each venue's local wall-clock times.
 */
export const BulkRescheduleEventsMutation = graphql`
  mutation BulkRescheduleEventsMutation($input: BulkRescheduleEventsInput!) {
    bulkRescheduleEvents(input: $input) {
      success
      message
      movedCount
      skippedCount
      movedEventIds
      skippedReasons
    }
  }
`;
