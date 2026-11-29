import { graphql } from "react-relay";

export const AccountMapNearbyProspectsQuery = graphql`
  query AccountMapNearbyProspectsQuery(
    $tenantId: ID
    $lat: Float!
    $lng: Float!
    $radiusMiles: Float!
    $category: String!
  ) {
    accountMapNearbyProspects(
      tenantId: $tenantId
      lat: $lat
      lng: $lng
      radiusMiles: $radiusMiles
      category: $category
    ) {
      placeId
      name
      address
      city
      stateCode
      zipCode
      lat
      lng
      rating
      userRatingCount
      primaryType
      googleMapsUri
    }
  }
`;
