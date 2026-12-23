import { graphql } from "react-relay";

export const ActivationPlanResultsQuery = graphql`
  query ActivationPlanResultsQuery($id: ID, $uuid: String) {
    activationPlanResults(id: $id, uuid: $uuid) {
      planId
      planUuid
      kpis {
        plannedCount
        approvedCount
        staffedCount
        executedCount
        verifiedCount
        consumersSampled
        samplesDistributed
        unitsSold
        cansSold
        packsSold
        casesCommitted
        conversionPct
        firstTimeConsumers
        actualSpend
        costPerSample
        costPerUnit
      }
      byChannel {
        channel
        label
        planned
        verified
        samples
        unitsSold
        casesCommitted
      }
      weekly {
        weekStart
        planned
        completed
        samples
        unitsSold
      }
      topVenues {
        venue
        city
        state
        channel
        visits
        consumersSampled
        unitsSold
        conversionPct
        casesCommitted
      }
      byMarket {
        market
        planned
        verified
        samples
        unitsSold
        conversionPct
      }
      skus {
        name
        samples
        visits
      }
      photos {
        url
        caption
        venue
        date
        recapUuid
      }
      quotes {
        text
        source
      }
    }
  }
`;
