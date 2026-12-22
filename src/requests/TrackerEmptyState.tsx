import { Suspense } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import ErrorBoundary from "@/components/ErrorBoundary";
import { TrackerStatusCountsQuery } from "@/api/queries/TrackerStatusCountsQuery";
import type { TrackerStatusCountsQuery as TrackerStatusCountsQueryType } from "@api/queries/__generated__/TrackerStatusCountsQuery.graphql";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useTerritoryStore } from "@/store/territoryStore";
import { trackerEmptyReason } from "./masterTrackerFilters";

interface TrackerEmptyStateProps {
  tenantId: string | null;
  territoryArgs: { states?: string[] | null; chains?: string[] | null };
  territoryActive: boolean;
  /** The server has more pages, so a zero here only covers the loaded rows. */
  moreToLoad: boolean;
  onClearFilters: () => void;
}

function EmptyLine({
  text,
  action,
  onAction,
}: {
  text: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <p
      className="m-0 px-4 py-10 text-center text-sm tab-num"
      style={{ color: "var(--spark-text-secondary)" }}
    >
      {text} ·{" "}
      <button
        type="button"
        onClick={onAction}
        className="bg-transparent border-0 p-0 font-semibold underline underline-offset-2 cursor-pointer"
        style={{ color: "var(--spark-text)" }}
      >
        {action}
      </button>
    </p>
  );
}

function CountedEmptyState({
  tenantId,
  territoryArgs,
  territoryActive,
  moreToLoad,
  onClearFilters,
}: TrackerEmptyStateProps & { tenantId: string }) {
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  // Only the brand and pinned territory: every other filter, including the
  // default Active status, is what the count is measuring.
  const data = useLazyLoadQuery<TrackerStatusCountsQueryType>(
    TrackerStatusCountsQuery,
    { filters: { tenantId, ...territoryArgs }, q: null },
    { fetchPolicy: "store-and-network" },
  );
  const reason = trackerEmptyReason({
    total: data?.trackerStatusCounts?.total ?? null,
    territoryActive,
    moreToLoad,
  });

  if (reason.kind === "none-yet") {
    return (
      <SparkEmptyState
        className="border-0 rounded-none"
        title="No requests yet"
        action={
          <Link
            to="/requests/create"
            className="spark-btn-primary no-underline"
          >
            Create request
          </Link>
        }
      />
    );
  }
  if (reason.kind === "territory") {
    return (
      <EmptyLine
        text="No requests in this territory"
        action="Show all national"
        onAction={() => setTerritoryMode("national")}
      />
    );
  }
  return (
    <EmptyLine text={reason.text} action="Clear" onAction={onClearFilters} />
  );
}

/** Why the tracker is empty: nothing requested yet, or hidden by filters. */
export function TrackerEmptyState(props: TrackerEmptyStateProps) {
  const uncounted = (
    <EmptyLine
      text="No requests match these filters"
      action="Clear"
      onAction={props.onClearFilters}
    />
  );
  if (!props.tenantId) return uncounted;
  return (
    <ErrorBoundary fallback={uncounted}>
      <Suspense fallback={<div className="h-28" aria-busy="true" />}>
        <CountedEmptyState {...props} tenantId={props.tenantId} />
      </Suspense>
    </ErrorBoundary>
  );
}

export default TrackerEmptyState;
