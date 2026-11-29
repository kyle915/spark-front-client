import { graphql } from "react-relay";

/**
 * Slim lazy-loaded coordinates for today's live client map.
 * Intentionally omits street address and ambassador fields to guarantee zero BA PII exposure.
 */
export const ClientLiveEventCoordsQuery = graphql`
  query ClientLiveEventCoordsQuery($filters: EventFiltersInput, $first: Int) {
    events(filters: $filters, first: $first) {
      edges {
        node {
          uuid
          coordinates
        }
      }
    }
  }
`;
