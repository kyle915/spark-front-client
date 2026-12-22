import React from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useLocation } from "react-router";
import { TenantRepeatVisitCurveQuery } from "@/api/queries/CohortAnalyticsQueries";
import type { CohortAnalyticsQueriesRepeatVisitCurveQuery as RepeatQueryType } from "@/api/queries/__generated__/CohortAnalyticsQueriesRepeatVisitCurveQuery.graphql";
import { repeatVisitSentence } from "./clientHomeInsights";

/** One line on whether second visits sell more. Nothing when the groups are small. */
const RepeatVisitLine: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
}> = (variables) => {
  const { search } = useLocation();
  const data = useLazyLoadQuery<RepeatQueryType>(
    TenantRepeatVisitCurveQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );
  const sentence = repeatVisitSentence(
    data.tenantRepeatVisitCurve?.byVisitOrdinal ?? [],
  );
  if (!sentence) return null;
  return (
    <p
      data-testid="client-home-repeat-visits"
      className="text-sm m-0 tab-num text-spark-secondary"
    >
      {sentence}{" "}
      <Link
        to={{ search, hash: "#report-repeat" }}
        className="font-medium underline underline-offset-4 decoration-spark-border hover:decoration-spark-text text-spark-text"
      >
        See repeat visits
      </Link>
    </p>
  );
};

export default RepeatVisitLine;
