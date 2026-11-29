import { graphql } from "react-relay";

export const ProgramPacingBarQuery = graphql`
  query ProgramPacingBarQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $activationPlanId: ID
    $states: [String!]
    $chains: [String!]
  ) {
    programPacing(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      activationPlanId: $activationPlanId
      states: $states
      chains: $chains
    ) {
      completed
      scheduled
      target
      remaining
      pacePct
      planName
      startDate
      endDate
    }
    activationPlans(tenantId: $tenantId, first: 20) {
      id
      uuid
      name
      startDate
      endDate
      targetCount
      requestCount
    }
  }
`;
