import { graphql } from "react-relay";

/** Everything the panel shows that both the new server and the one before it
 * can answer. */
export const VoiceIntelligenceBasicsFragment = graphql`
  fragment VoiceIntelligenceQueriesBasics on TenantVoiceIntelligence {
    tenantId
    startDate
    endDate
    recapsAnalyzed
    purchaseIntent {
      likely
      mixed
      unlikely
      unknown
    }
    topObjections {
      label
      count
      topMarkets
      topRetailers
      topSkus
      sampleQuotes
    }
    topCompetitors {
      label
      count
      topMarkets
      topRetailers
      topSkus
      sampleQuotes
    }
    topThemes {
      label
      count
      topMarkets
      topRetailers
      topSkus
      sampleQuotes
    }
    bySku {
      dimension
      label
      recapsCount
      topObjections
      topCompetitors
    }
    byRetailer {
      dimension
      label
      recapsCount
      topObjections
      topCompetitors
    }
    byMarket {
      dimension
      label
      recapsCount
      topObjections
      topCompetitors
    }
    verbatimQuotes {
      quote
      intent
      retailer
      stateCode
      eventDate
      skus
    }
    quoteClusters {
      theme
      count
      representativeQuote
      sampleQuotes
      topMarkets
      topRetailers
    }
  }
`;

export const TenantVoiceIntelligenceQuery = graphql`
  query VoiceIntelligenceQueriesTenantQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantVoiceIntelligence(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      ...VoiceIntelligenceQueriesBasics @relay(mask: false)
      commentTone {
        recapsRead
        praiseRecaps
        complaintRecaps
        requestRecaps
      }
      bySku {
        label
        likelyRecaps
        intentRecaps
      }
      byRetailer {
        label
        likelyRecaps
        intentRecaps
      }
      byMarket {
        label
        likelyRecaps
        intentRecaps
      }
    }
  }
`;

/** The same panel without the recap counts. A server that does not have those
 * fields yet refuses the whole query above, so the panel falls back to this. */
export const TenantVoiceIntelligenceBasicsQuery = graphql`
  query VoiceIntelligenceQueriesBasicsQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantVoiceIntelligence(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      ...VoiceIntelligenceQueriesBasics @relay(mask: false)
    }
  }
`;

export const TenantSentimentQuery = graphql`
  query VoiceIntelligenceQueriesSentimentQuery($tenantId: ID!, $year: Int) {
    tenantSentiment(tenantId: $tenantId, year: $year) {
      summary
      sampleSize
      themes {
        label
        tone
      }
    }
  }
`;
