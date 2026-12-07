import { graphql } from "react-relay";

export const ShelfOosRadarQuery = graphql`
  query ShelfOosRadarQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    shelfVoiceHub(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      status
      startDate
      endDate
      notFoundCount
      oosGapsCount
      stores {
        storeKey
        storeName
        market
        stateCode
        latestDate
        latestRecapUuid
        latestStatus
        notFoundVisits
        oosGapVisits
        latestFacings
        latestPrice
        stockoutSignal
        skus
      }
      shelfPhotos {
        fileId
        photoUrl
        bucketName
        storeKey
        storeName
        eventDate
        recapUuid
        productOnShelf
        outOfStockGap
      }
    }
  }
`;
