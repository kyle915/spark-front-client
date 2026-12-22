import { graphql } from "react-relay";

/** Staff only: what Ignite bills one brand per demo. Null when none is set. */
export const IgniteRateCardQuery = graphql`
  query IgniteRateCardQuery($tenantId: ID!) {
    igniteRateCard(tenantId: $tenantId) {
      demoFee
      includedHours
      extraHourRate
      mileageRate
      adminFeePercent
      adminFeeBases
    }
  }
`;
