import { graphql } from "react-relay";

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
      tenantId
      startDate
      endDate
      recapsAnalyzed
      purchaseIntent {
        likely
        mixed
        unlikely
        unknown
        likelyPct
      }
      topObjections {
        label
        count
        sharePct
        topMarkets
        topRetailers
        topSkus
        sampleQuotes
      }
      topCompetitors {
        label
        count
        sharePct
        topMarkets
        topRetailers
        topSkus
        sampleQuotes
      }
      topThemes {
        label
        count
        sharePct
        topMarkets
        topRetailers
        topSkus
        sampleQuotes
      }
      bySku {
        dimension
        label
        recapsCount
        likelyPct
        topObjections
        topCompetitors
      }
      byRetailer {
        dimension
        label
        recapsCount
        likelyPct
        topObjections
        topCompetitors
      }
      byMarket {
        dimension
        label
        recapsCount
        likelyPct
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
  }
`;

export const TenantSentimentQuery = graphql`
  query VoiceIntelligenceQueriesSentimentQuery($tenantId: ID!, $year: Int) {
    tenantSentiment(tenantId: $tenantId, year: $year) {
      overallSentiment
      positivePct
      summary
      sampleSize
      themes {
        label
        tone
      }
    }
  }
`;

export const TenantWeeklyNarrationQuery = graphql`
  query VoiceIntelligenceQueriesWeeklyNarrationQuery($tenantId: ID!) {
    tenantWeeklyNarration(tenantId: $tenantId) {
      weekStart
      weekEnd
      body
      filedRecaps
      generatedAt
    }
  }
`;
