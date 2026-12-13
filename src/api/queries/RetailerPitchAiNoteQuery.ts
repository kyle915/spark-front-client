import { graphql } from "react-relay";

export const RetailerPitchAiNoteQuery = graphql`
  query RetailerPitchAiNoteQuery(
    $tenantId: ID!
    $retailerBanner: String
    $market: String
    $startDate: String
    $endDate: String
    $deckType: String!
  ) {
    retailerPitchAiNote(
      tenantId: $tenantId
      retailerBanner: $retailerBanner
      market: $market
      startDate: $startDate
      endDate: $endDate
      deckType: $deckType
    ) {
      ok
      headline
      summary
      bullets
      generatedAt
      reason
    }
  }
`;
