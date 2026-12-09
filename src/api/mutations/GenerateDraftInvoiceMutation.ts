import { graphql } from "react-relay";

/**
 * 1-click draft invoice generator from completed, unbilled events in a date
 * window using the brand's active ProviderAgreement rate card (Spark admins).
 */
export const GenerateDraftInvoiceMutation = graphql`
  mutation GenerateDraftInvoiceMutation($input: GenerateDraftInvoiceInput!) {
    generateDraftInvoiceFromEvents(input: $input) {
      success
      message
      clientMutationId
      invoice {
        id
        uuid
        number
        status
        clientName
        issueDate
        dueDate
        currency
        notes
        subtotal
        taxRate
        taxAmount
        total
        lineItems {
          id
          description
          quantity
          unitPrice
          amount
          eventId
          sortOrder
        }
        sentAt
        paidAt
        shareToken
        createdAt
        updatedAt
      }
    }
  }
`;
