import { graphql } from "react-relay";

/**
 * Lightweight count-only query for the sidebar Approvals badge when
 * R10 "My Territory" is active in Client view.
 */
export const ApprovalsTerritoryCountQuery = graphql`
  query ApprovalsTerritoryCountQuery($filters: RequestFiltersInput) {
    requests(first: 1, filters: $filters) {
      totalCount
    }
  }
`;

export default ApprovalsTerritoryCountQuery;
