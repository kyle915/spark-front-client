import { graphql } from "react-relay";

export const FinanceExceptionDisputePackQuery = graphql`
  query FinanceDisputePackQuery($exceptionUuid: String!, $polish: Boolean!) {
    financeExceptionDisputePack(exceptionUuid: $exceptionUuid, polish: $polish) {
      summary
      source
      facts
      suggestedNextStep
    }
  }
`;
