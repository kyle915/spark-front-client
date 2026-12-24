import { graphql } from "react-relay";

/**
 * Returns the ids of the ambassadors already booked on a given date (any
 * AmbassadorEvent.event.date on that day), as bare numbers: compare them with
 * `ambassadorKey`. Powers the "Other shift that day" mark in the Assign
 * window and the Smart staffing panel.
 *
 * Includes BOTH approved (already accepted) and pending (invited but
 * not yet responded) shifts so the chip catches in-flight conflicts
 * too. `exceptEventId` leaves out the shift that is being staffed: an offer
 * for it is not another shift.
 */
export const AmbassadorsBookedOnDateQuery = graphql`
  query AmbassadorsBookedOnDateQuery($onDate: String!, $tenantId: ID, $exceptEventId: ID) {
    ambassadorsBookedOnDate(
      onDate: $onDate
      tenantId: $tenantId
      exceptEventId: $exceptEventId
    )
  }
`;
