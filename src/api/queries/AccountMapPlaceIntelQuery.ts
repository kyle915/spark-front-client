import { graphql } from "react-relay";

export const AccountMapPlaceIntelQuery = graphql`
  query AccountMapPlaceIntelQuery(
    $tenantId: ID
    $storeKey: String!
    $name: String!
    $address: String!
    $lat: Float!
    $lng: Float!
  ) {
    accountMapPlaceIntel(
      tenantId: $tenantId
      storeKey: $storeKey
      name: $name
      address: $address
      lat: $lat
      lng: $lng
    ) {
      storeKey
      placeId
      businessStatus
      openNow
      hoursSummary
      weekdayHours
      rating
      userRatingCount
      googleMapsUri
      hasStreetView
      streetViewPanoId
      streetViewHeading
      aiBrief
    }
  }
`;
