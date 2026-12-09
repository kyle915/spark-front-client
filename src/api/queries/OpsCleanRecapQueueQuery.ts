import { graphql } from "react-relay";

export const OpsCleanRecapQueueQuery = graphql`
  query OpsCleanRecapQueueQuery(
    $perTenantLimit: Int = 50
    $maxTenants: Int = 50
  ) {
    opsCleanRecapQueue(
      perTenantLimit: $perTenantLimit
      maxTenants: $maxTenants
    ) {
      tenantId
      tenantName
      cleanCount
      needsEyesCount
      totalPendingCount
      oldestPendingDays
      sampleRecapUuids
    }
  }
`;
