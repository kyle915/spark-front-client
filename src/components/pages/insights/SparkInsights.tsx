import { Navigate } from "react-router";
import useSparkRole from "@/hooks/useSparkRole";
import { resolveInsightsRedirectTarget } from "./insightsHelpers";

/** Legacy `/insights` bookmarks go to the results on the dashboard (staff) or Home (clients). */
export default function SparkInsights() {
  const { isClient } = useSparkRole();
  return <Navigate to={resolveInsightsRedirectTarget(isClient)} replace />;
}
