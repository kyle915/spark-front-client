import { graphql } from "react-relay";

/** The signed-in person's optional email categories and their choices. */
export const MyNotificationPreferencesQuery = graphql`
  query MyNotificationPreferencesQuery($audience: String) {
    myNotificationPreferences(audience: $audience) {
      category
      label
      description
      emailEnabled
    }
  }
`;

export default MyNotificationPreferencesQuery;
