import { graphql } from "react-relay";

/**
 * Consumers sampled for one client over a date range, split by week, by
 * store and by state.
 *
 * All three splits come from one pass on the server, so each adds up to
 * `total`: the weekly trend, the store ranking and the state ranking can
 * sit under one headline and agree with it. Counted on the same basis as
 * `tenantKpis.consumersReached`: approved recaps, dated by the event (not
 * by when the recap was filed), leaving out deleted requests, events kept
 * off the dashboard and agency filings.
 *
 * `byStore` is the largest stores, then one `kind: "other"` row for the
 * rest, then one `kind: "missing"` row for recaps whose event has no store
 * recorded. A festival or event activation with no store is a
 * `kind: "venue"` row named from its walk-in event title; it ranks with the
 * stores by consumers. `byState` has the same `missing` row for events with no state.
 * `storeCount` / `stateCount` are how many named ones exist in all.
 *
 * `approvedEvents` is how many events ran (what an "Events" label prints).
 * `events` is only the ones whose recap has a sampled number: the divisor
 * for "per demo", never a count to print as events.
 *
 * Resolves to null when the client is out of scope or the rollup fails, so
 * a chart shows nothing rather than a partial number.
 */
export const ConsumerBreakdownQuery = graphql`
  query ConsumerBreakdownQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      total
      recaps
      events
      approvedRecaps
      approvedEvents
      storeCount
      stateCount
      byWeek {
        weekStart
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byStore {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
        storeKey
      }
      retailerCount
      byRetailer {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
      byState {
        label
        kind
        consumers
        recaps
        events
        approvedRecaps
        approvedEvents
      }
    }
  }
`;
