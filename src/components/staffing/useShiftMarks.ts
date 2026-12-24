import { useEffect, useState } from "react";
import { fetchQuery, type GraphQLTaggedNode, type OperationType } from "relay-runtime";
import environment from "@/api/relay/environment";
import { AmbassadorEventsForEventQuery } from "@/api/queries/AmbassadorEventsForEventQuery";
import type { AmbassadorEventsForEventQuery as AmbassadorEventsForEventQueryType } from "@api/queries/__generated__/AmbassadorEventsForEventQuery.graphql";
import { AmbassadorsBookedOnDateQuery } from "@/api/queries/AmbassadorsBookedOnDateQuery";
import type { AmbassadorsBookedOnDateQuery as AmbassadorsBookedOnDateQueryType } from "@api/queries/__generated__/AmbassadorsBookedOnDateQuery.graphql";
import { ambassadorKeys } from "./ambassadorKey";

const NOBODY: ReadonlySet<string> = new Set();

/**
 * People to mark in a list, as `ambassadorKey`s. A mark is a help and never a
 * gate: if it cannot be read nobody is marked, and assigning still works
 * because the server checks both again.
 */
function useMarks<Q extends OperationType>(
  query: GraphQLTaggedNode,
  variables: Q["variables"] | null,
  idsIn: (answer: Q["response"]) => Iterable<string | null | undefined>,
): ReadonlySet<string> {
  const asked = variables ? JSON.stringify(variables) : null;
  const [marks, setMarks] = useState<{ asked: string; keys: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    if (!asked) return;
    const sub = fetchQuery<Q>(environment, query, JSON.parse(asked) as Q["variables"], {
      fetchPolicy: "network-only",
    }).subscribe({
      next: (answer: Q["response"]) => setMarks({ asked, keys: ambassadorKeys(idsIn(answer)) }),
      error: () => {},
    });
    return () => sub.unsubscribe();
  }, [asked, query, idsIn]);
  return marks && marks.asked === asked ? marks.keys : NOBODY;
}

/** Only who is booked. Somebody with an old offer or an application can still be assigned. */
const onRoster = (answer: AmbassadorEventsForEventQueryType["response"]) =>
  (answer?.ambassadorEvents?.edges ?? [])
    .filter((edge) => edge?.node?.isApproved)
    .map((edge) => edge?.node?.ambassador?.id);

const onThatDay = (answer: AmbassadorsBookedOnDateQueryType["response"]) =>
  answer?.ambassadorsBookedOnDate ?? [];

/** Everybody booked on this shift now. */
export const useOnThisShift = (eventId: string) =>
  useMarks<AmbassadorEventsForEventQueryType>(AmbassadorEventsForEventQuery, { eventId }, onRoster);

/** Everybody with another shift of this brand on that day. */
export const useOnOtherShiftsThatDay = (
  eventId: string,
  onDate: string | null | undefined,
  tenantId: string | null | undefined,
) =>
  useMarks<AmbassadorsBookedOnDateQueryType>(
    AmbassadorsBookedOnDateQuery,
    onDate ? { onDate, tenantId: tenantId ?? null, exceptEventId: eventId } : null,
    onThatDay,
  );
