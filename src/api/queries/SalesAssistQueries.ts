import { graphql } from "react-relay";

export const SalesAssistWorkspaceQuery = graphql`
  query SalesAssistQueriesWorkspaceQuery($kind: String, $first: Int = 50) {
    salesAssistLinks {
      id
      tenantId
      tenantName
      closeLeadId
      closeOpportunityId
      renewalDate
      contactEmail
      active
      linkedByName
    }
    salesAssistDrafts(kind: $kind, first: $first) {
      id
      kind
      status
      reason
      tenantName
      closeLeadId
      leadName
      periodStart
      periodEnd
      noteText
      emailTo
      emailSubject
      emailBody
      closeNoteId
      closeEmailId
      estCostUsd
      createdAt
    }
  }
`;
