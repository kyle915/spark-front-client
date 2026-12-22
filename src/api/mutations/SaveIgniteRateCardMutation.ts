import { graphql } from "react-relay";

export const SaveIgniteRateCardMutation = graphql`
  mutation SaveIgniteRateCardMutation(
    $tenantId: ID!
    $demoFee: String!
    $includedHours: String
    $extraHourRate: String
    $mileageRate: String
    $adminFeePercent: String
    $adminFeeBases: [String!]
  ) {
    saveIgniteRateCard(
      tenantId: $tenantId
      demoFee: $demoFee
      includedHours: $includedHours
      extraHourRate: $extraHourRate
      mileageRate: $mileageRate
      adminFeePercent: $adminFeePercent
      adminFeeBases: $adminFeeBases
    ) {
      ok
      error
    }
  }
`;
