import { graphql } from "react-relay";

export const PilotMutationsUpsertAgreementMutation = graphql`
  mutation PilotMutationsUpsertAgreementMutation(
    $providerUuid: String!
    $name: String!
    $contractedDemoFee: String
    $includedHours: String!
    $extraHourRate: String
    $mileageRate: String
    $adminFeePercent: String!
    $adminFeeBases: [String!]
    $taxPercent: String!
  ) {
    upsertProviderAgreement(
      providerUuid: $providerUuid
      name: $name
      contractedDemoFee: $contractedDemoFee
      includedHours: $includedHours
      extraHourRate: $extraHourRate
      mileageRate: $mileageRate
      adminFeePercent: $adminFeePercent
      adminFeeBases: $adminFeeBases
      taxPercent: $taxPercent
    ) {
      ok
      error
      targetUuid
    }
  }
`;
