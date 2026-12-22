import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CheckCheck } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import LinkedSheetChip from "@/components/inputs/LinkedSheetChip";
import { markAllAlertsReadForTenant } from "@/components/pages/alerts/alertsReadSync";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkHubTabs from "@/shared/SparkHubTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { COMMUNICATION_HUB_TABS } from "@/shared/sparkHubNav";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import {
  InboxSidebarCounts,
  InboxStreamPane,
  StreamFallback,
  type ActivitySummary,
} from "./InboxStreamPane";
import { parseInboxHubStream, type InboxHubStream } from "./inboxListFilters";

const AdminWorkQueue = lazy(() => import("@/components/dashboard/AdminWorkQueue"));

/** Staff inbox: the dashboard's work queue, plus the activity and feedback streams. */
const StaffInbox = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const stream = parseInboxHubStream(searchParams.get("tab"));
  const setStream = useCallback(
    (next: InboxHubStream) => {
      const copy = new URLSearchParams(searchParams);
      if (next === "needs_you") copy.delete("tab");
      else copy.set("tab", next);
      setSearchParams(copy, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [activity, setActivity] = useState<ActivitySummary>({
    total: 0,
    unread: 0,
    markAll: null,
  });
  const [sidebarCounts, setSidebarCounts] = useState({ unread: 0, approvals: 0 });
  const unread =
    stream === "activity"
      ? activity.unread
      : Math.max(sidebarCounts.unread, activity.unread);
  const [openFeedback, setOpenFeedback] = useState(0);
  const handleFeedbackCount = useCallback(
    (summary: { total: number; open: number }) => setOpenFeedback(summary.open),
    [],
  );

  useEffect(() => {
    const onSlashKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select") || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onSlashKey);
    return () => window.removeEventListener("keydown", onSlashKey);
  }, []);

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    // The work queue has its own filters and no text search, so typing
    // from it searches recent activity.
    if (value.trim() && stream === "needs_you") setStream("activity");
  };

  const handleMarkAllRead = () => {
    activity.markAll?.();
    markAllAlertsReadForTenant(tenantId, [], Date.now());
    showAlert("Marked recent activity as read.", "success");
  };

  // The queue prints its own count, so its tab does not repeat one.
  const streamTabs: readonly LeafTabOption<InboxHubStream>[] = [
    { key: "needs_you", label: "Work queue" },
    {
      key: "activity",
      label:
        unread > 0
          ? `Recent activity · ${unread} unread`
          : "Recent activity",
    },
    {
      key: "feedback",
      label:
        openFeedback > 0
          ? `Client feedback · ${openFeedback} open`
          : "Client feedback",
    },
  ];

  return (
    <div className="space-y-5 w-full spark-fade-in">
      <InboxSidebarCounts onChange={setSidebarCounts} />
      <SparkHubTabs tabs={COMMUNICATION_HUB_TABS} ariaLabel="Inbox sections" />
      <SparkPageHeader
        title="Inbox & Activity"
        action={
          <>
            <LinkedSheetChip />
            <SparkGhostButton onClick={handleMarkAllRead}>
              <span className="inline-flex items-center gap-1.5">
                <CheckCheck size={14} aria-hidden="true" />
                Mark all read
              </span>
            </SparkGhostButton>
            <Link to="/approvals" className="spark-btn-ghost no-underline">
              Approvals
            </Link>
          </>
        }
      />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setTerritoryMode("national")}
      />
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <LeafTabs
          options={streamTabs}
          value={stream}
          onChange={setStream}
          ariaLabel="Inbox streams"
        />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Search activity and feedback ( / )"
          aria-label="Search activity and feedback"
          className="spark-input rounded-lg px-3 py-1.5 text-xs w-full sm:w-64"
        />
      </div>

      {stream === "needs_you" ? (
        <ErrorBoundary
          fallback={
            <div
              className="spark-card p-6 text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Could not load the work queue.
            </div>
          }
        >
          <Suspense fallback={<StreamFallback label="Loading work queue" />}>
            <AdminWorkQueue />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <InboxStreamPane
          stream={stream}
          searchQuery={searchQuery}
          scope={scope}
          onActivitySummary={setActivity}
          onFeedbackCount={handleFeedbackCount}
        />
      )}
    </div>
  );
};

export default StaffInbox;
