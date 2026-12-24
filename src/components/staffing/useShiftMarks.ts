import { useMemo } from "react";
import { AmbassadorEventsForEventQuery } from "@/api/queries/AmbassadorEventsForEventQuery";
import type { AmbassadorEventsForEventQuery as AmbassadorEventsForEventQueryType } from "@api/queries/__generated__/AmbassadorEventsForEventQuery.graphql";
import { AmbassadorsBookedOnDateQuery } from "@/api/queries/AmbassadorsBookedOnDateQuery";
import type { AmbassadorsBookedOnDateQuery as AmbassadorsBookedOnDateQueryType } from "@api/queries/__generated__/AmbassadorsBookedOnDateQuery.graphql";
import { ambassadorKeys } from "./ambassadorKey";
import { useAnswer } from "./useAnswer";

// People to mark in a list, as `ambassadorKey`s. A mark is a help and never a
// gate: if it cannot be read nobody is marked, and assigning still works
// because the server checks both again.

/**
 * Everybody booked on this shift now. A change of `readAgain` looks again. Only
 * who is booked: somebody with an old offer or an application can be assigned.
 */
export function useOnThisShift(eventId: string, readAgain: number): ReadonlySet<string> {
  const { answer } = useAnswer<AmbassadorEventsForEventQueryType>(
    AmbassadorEventsForEventQuery,
    { eventId },
    readAgain,
  );
  return useMemo(
    () =>
      ambassadorKeys(
        (answer?.ambassadorEvents?.edges ?? [])
          .filter((edge) => edge?.node?.isApproved)
          .map((edge) => edge?.node?.ambassador?.id),
      ),
    [answer],
  );
}

/** Everybody with another shift of this brand on that day. */
export function useOnOtherShiftsThatDay(
  eventId: string,
  onDate: string | null | undefined,
  tenantId: string | null | undefined,
): ReadonlySet<string> {
  const { answer } = useAnswer<AmbassadorsBookedOnDateQueryType>(
    AmbassadorsBookedOnDateQuery,
    onDate ? { onDate, tenantId: tenantId ?? null, exceptEventId: eventId } : null,
  );
  return useMemo(() => ambassadorKeys(answer?.ambassadorsBookedOnDate ?? []), [answer]);
}
