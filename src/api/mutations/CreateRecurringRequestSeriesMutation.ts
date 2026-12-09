import { graphql } from "react-relay";

/**
 * Generate a weekly (+7d) or biweekly (+14d) recurring request series from a
 * freshly created source request with DST-safe venue wall-clock arithmetic.
 */
export const CreateRecurringRequestSeriesMutation = graphql`
  mutation CreateRecurringRequestSeriesMutation(
    $input: CreateRecurringRequestSeriesInput!
  ) {
    createRecurringRequestSeries(input: $input) {
      success
      message
      createdCount
      createdRequestUuids
      createdDates
    }
  }
`;
