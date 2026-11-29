import { graphql } from "react-relay";

export const RepairAccountMapPinsMutation = graphql`
  mutation RepairAccountMapPinsMutation($tenantId: ID, $limit: Int) {
    repairAccountMapPins(tenantId: $tenantId, limit: $limit) {
      repaired
      notFound
      remaining
      lookupAvailable
    }
  }
`;
