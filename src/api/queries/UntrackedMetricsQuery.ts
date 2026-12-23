import { graphql } from "react-relay";

/** Numbers no recap form of this brand has a field for. */
export const UntrackedMetricsQuery = graphql`
  query UntrackedMetricsQuery($tenantId: ID!) {
    tenantKpiStatus(tenantId: $tenantId) {
      untrackedMetrics
    }
  }
`;
