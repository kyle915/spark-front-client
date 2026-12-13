import { graphql } from "react-relay";

/**
 * Single indexed lookup of pinned Photo Wall photo references for a brand.
 * Replaces hydrating 600 Photo Wall rows on Client Home mount just to sync pin badges.
 */
export const PinnedPhotoRefsQuery = graphql`
  query PinnedPhotoRefsQuery($tenantId: ID) {
    pinnedPhotoRefs(tenantId: $tenantId) {
      photoId
      recapUuid
      url
    }
  }
`;
