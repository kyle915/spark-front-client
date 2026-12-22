import { lazy, Suspense, useEffect, type FC } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import type { ActiveTerritoryScope } from "@/store/territoryStore";

const LazyRecentActivityStream = lazy(() =>
  import("./InboxActivityStreams").then((m) => ({
    default: m.RecentActivityStream,
  })),
);
const LazyClientFeedbackStream = lazy(() =>
  import("./InboxActivityStreams").then((m) => ({
    default: m.ClientFeedbackStream,
  })),
);

export const StreamFallback: FC<{ label: string }> = ({ label }) => (
  <div className="spark-card p-5 space-y-3" aria-busy="true" aria-label={label}>
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="skeleton-block" style={{ height: 58 }} />
    ))}
  </div>
);

type SidebarSummary = { unread: number; approvals: number };

const SidebarCountsSync: FC<{ onChange: (counts: SidebarSummary) => void }> = ({
  onChange,
}) => {
  const { alertsUnread, approvals } = useSidebarCounts();
  useEffect(() => {
    onChange({ unread: alertsUnread, approvals });
  }, [alertsUnread, approvals, onChange]);
  return null;
};

/** Reports the sidebar badge counts without blocking the inbox on them. */
export const InboxSidebarCounts: typeof SidebarCountsSync = ({ onChange }) => (
  <ErrorBoundary fallback={null}>
    <Suspense fallback={null}>
      <SidebarCountsSync onChange={onChange} />
    </Suspense>
  </ErrorBoundary>
);

export type ActivitySummary = {
  total: number;
  unread: number;
  markAll: (() => void) | null;
};

/** The two streams staff and clients share under the inbox tabs. */
export const InboxStreamPane: FC<{
  stream: "activity" | "feedback";
  searchQuery: string;
  scope: ActiveTerritoryScope;
  onActivitySummary: (summary: ActivitySummary) => void;
  onFeedbackCount: (summary: { total: number; open: number }) => void;
}> = ({ stream, searchQuery, scope, onActivitySummary, onFeedbackCount }) => {
  const name = stream === "activity" ? "recent activity" : "client feedback";
  return (
    <ErrorBoundary
      key={stream}
      fallback={
        <div
          className="spark-card p-6 text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Could not load {name}.
        </div>
      }
    >
      <Suspense fallback={<StreamFallback label={`Loading ${name}`} />}>
        {stream === "activity" ? (
          <LazyRecentActivityStream
            searchQuery={searchQuery}
            scope={scope}
            onSummaryChange={onActivitySummary}
          />
        ) : (
          <LazyClientFeedbackStream
            searchQuery={searchQuery}
            scope={scope}
            onCountChange={onFeedbackCount}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
};
