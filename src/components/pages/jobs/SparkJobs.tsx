import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { useNavigate } from "react-router";
import { Check, Copy, Download, Link2, Trash2, X } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PEOPLE_HUB_TABS } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { JobsQuery } from "@/api/queries/JobsQuery";
import type { JobsQuery as JobsQueryType } from "@api/queries/__generated__/JobsQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { jobBoardUrl } from "@/utils/publicHosts";
import { postGql } from "@/field/fieldMarketingGql";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";

const PUBLIC_JOB_BOARD_LINK_QUERY = `
  query JobBoardShareLink($tenantId: ID) {
    jobBoard(tenantId: $tenantId) {
      available
      token
      url
    }
  }
`;

type JobFilterKey = "all" | "open" | "filling" | "confirmed" | "today";

const DeleteJobModal = lazy(() => import("./DeleteJobModal"));

/**
 * Spark v2 — Jobs board.
 * Wireframe: spark-demo/index.html lines 1029-1061 + jobRow helper (3913).
 */

type JobRow = {
  uuid: string;
  code: string;
  venue: string;
  when: string;
  startDateIso: string | null;
  endDateIso: string | null;
  role: string;
  status: "open" | "filling" | "confirmed";
  urgent: boolean;
  /** Job Relay id — used by the delete mutation. */
  relayId: string;
};

const todayYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const dateOnly = (raw: string | null | undefined): string =>
  raw ? String(raw).slice(0, 10) : "";

const isJobOnDate = (job: JobRow, ymd: string): boolean => {
  const start = dateOnly(job.startDateIso);
  const end = dateOnly(job.endDateIso) || start;
  if (!start) return false;
  return start <= ymd && ymd <= end;
};

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  } catch {
    return raw;
  }
};

const isUrgentOpenShift = (
  status: JobRow["status"],
  startDateIso: string | null | undefined,
): boolean => {
  if (status !== "open" || !startDateIso) return false;
  const raw = String(startDateIso).trim();
  const now = Date.now();
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    if (!y || !m || !d) return false;
    const startMs = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const endOfDayMs = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    return endOfDayMs >= now && startMs - now <= fortyEightHoursMs;
  }
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return false;
  const diffMs = parsed - now;
  return diffMs >= -12 * 60 * 60 * 1000 && diffMs <= fortyEightHoursMs;
};

const JOBS_PAGE_SIZE = 200;

function mapJobsFromResponse(
  payload: JobsQueryType["response"] | null | undefined,
): JobRow[] {
  return (
    payload?.jobs?.edges
      ?.map((e) => e?.node)
      ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
      ?.map((n) => {
        const status: JobRow["status"] = n.closed
          ? "confirmed"
          : n.ongoing
            ? "filling"
            : "open";
        const when = [fmtDate(n.startDate), fmtDate(n.endDate)]
          .filter(Boolean)
          .join(" – ");
        return {
          uuid: String(n.uuid),
          code: `JOB-${(n.code ?? String(n.id)).toString().slice(-4).toUpperCase()}`,
          venue: n.event?.name ?? n.name ?? "—",
          when: when || "—",
          startDateIso: n.startDate ?? null,
          endDateIso: n.endDate ?? null,
          role: n.jobTitle?.name ?? "Brand Ambassador",
          status,
          urgent: isUrgentOpenShift(status, n.startDate),
          relayId: String(n.id),
        };
      }) ?? []
  );
}

const JobsInner: React.FC<{
  fetchKey: number;
  onRefresh: () => void;
}> = ({ fetchKey, onRefresh }) => {
  const navigate = useNavigate();
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const [statusFilter, setStatusFilter] = useState<JobFilterKey>("all");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  // The job pending deletion (its request id + a friendly label) → drives
  // the shared DeleteRequestModal.
  const [deleteTarget, setDeleteTarget] = useState<{
    jobId: string;
    label: string;
  } | null>(null);

  const filters = useMemo(
    () => (tenantId ? { tenantId } : null),
    [tenantId],
  );

  const data = useLazyLoadQuery<JobsQueryType>(
    JobsQuery,
    { first: JOBS_PAGE_SIZE, filters },
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-and-network",
      fetchKey,
    },
  );

  const page1Jobs = useMemo(() => mapJobsFromResponse(data), [data]);
  const [extraJobs, setExtraJobs] = useState<JobRow[]>([]);
  const [endCursor, setEndCursor] = useState<string | null>(
    () => data?.jobs?.pageInfo?.endCursor ?? null,
  );
  const [hasNextPage, setHasNextPage] = useState<boolean>(() =>
    Boolean(data?.jobs?.pageInfo?.hasNextPage && data?.jobs?.pageInfo?.endCursor),
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);

  const page1Key = [
    tenantId ?? "",
    String(fetchKey),
    data?.jobs?.pageInfo?.endCursor ?? "",
    String(Boolean(data?.jobs?.pageInfo?.hasNextPage)),
  ].join("|");

  useEffect(() => {
    setExtraJobs([]);
    setEndCursor(data?.jobs?.pageInfo?.endCursor ?? null);
    setHasNextPage(
      Boolean(data?.jobs?.pageInfo?.hasNextPage && data?.jobs?.pageInfo?.endCursor),
    );
    loadingMoreRef.current = false;
    // page1Key captures tenant/refetch/first-page cursor state without resetting
    // appended pages on unrelated re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [page1Key]);

  const jobs: JobRow[] = useMemo(() => {
    if (extraJobs.length === 0) return page1Jobs;
    const seen = new Set(page1Jobs.map((j) => j.uuid));
    const merged = [...page1Jobs];
    for (const j of extraJobs) {
      if (!seen.has(j.uuid)) {
        seen.add(j.uuid);
        merged.push(j);
      }
    }
    return merged;
  }, [page1Jobs, extraJobs]);

  const totalJobs = data?.jobs?.totalCount ?? jobs.length;

  const handleLoadMore = useCallback(async () => {
    if (!hasNextPage || !endCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = await fetchQuery<JobsQueryType>(
        environment,
        JobsQuery,
        { first: JOBS_PAGE_SIZE, after: endCursor, filters },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const mapped = mapJobsFromResponse(next);
      setExtraJobs((prev) => {
        const seen = new Set(prev.map((j) => j.uuid));
        const appended = [...prev];
        for (const item of mapped) {
          if (!seen.has(item.uuid)) {
            seen.add(item.uuid);
            appended.push(item);
          }
        }
        return appended;
      });
      const nextCursor = next?.jobs?.pageInfo?.endCursor ?? null;
      const nextHasMore = Boolean(
        next?.jobs?.pageInfo?.hasNextPage && nextCursor,
      );
      setEndCursor(nextCursor);
      setHasNextPage(nextHasMore);
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Could not load more jobs.",
        "error",
      );
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasNextPage, endCursor, environment, filters, showAlert]);

  const stats = useMemo(() => {
    const today = todayYmd();
    let open = 0;
    let filling = 0;
    let confirmed = 0;
    let todayCount = 0;
    for (const j of jobs) {
      if (j.status === "open") open += 1;
      else if (j.status === "filling") filling += 1;
      else confirmed += 1;
      if (isJobOnDate(j, today)) todayCount += 1;
    }
    const fillRate =
      jobs.length > 0
        ? `${Math.round(((confirmed + filling) / jobs.length) * 100)}%`
        : "—";
    return { open, filling, confirmed, todayCount, fillRate };
  }, [jobs]);

  const visibleJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = todayYmd();
    return jobs.filter((j) => {
      if (statusFilter === "today") {
        if (!isJobOnDate(j, today)) return false;
      } else if (statusFilter !== "all" && j.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        j.venue.toLowerCase().includes(q) ||
        j.code.toLowerCase().includes(q) ||
        j.role.toLowerCase().includes(q) ||
        j.when.toLowerCase().includes(q)
      );
    });
  }, [jobs, statusFilter, search]);

  const toggleKpiFilter = (key: JobFilterKey) => {
    setStatusFilter((prev) => (key === "all" ? "all" : prev === key ? "all" : key));
  };

  const activeFilterLabels = useMemo(
    () =>
      new Map<JobFilterKey, string>([
        ["all", `All (${jobs.length})`],
        ["today", `Today (${stats.todayCount})`],
        ["open", `Open (${stats.open})`],
        ["filling", `Filling (${stats.filling})`],
        ["confirmed", `Confirmed (${stats.confirmed})`],
      ]),
    [jobs.length, stats.todayCount, stats.open, stats.filling, stats.confirmed],
  );

  const statsStrip = (
    <div
      data-testid="jobs-kpi-band"
      className="spark-kpi-band"
      role="group"
      aria-label="Triage jobs by KPI summary"
    >
      <div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {(
          [
            {
              key: "open" as const,
              label: "Open",
              value: stats.open,
              color: stats.open > 0 ? "var(--spark-orange)" : "var(--spark-text)",
              sub: "Needs BA",
            },
            {
              key: "filling" as const,
              label: "Filling",
              value: stats.filling,
              color: "var(--spark-text)",
              sub: "In progress",
            },
            {
              key: "confirmed" as const,
              label: "Confirmed",
              value: stats.confirmed,
              color: "var(--spark-ok-ink)",
              sub: "Filled shifts",
            },
            {
              key: "today" as const,
              label: "Today",
              value: stats.todayCount,
              color: "var(--spark-text)",
              sub: "Running today",
            },
            {
              key: "all" as const,
              label: "Fill rate",
              value: stats.fillRate,
              color: "var(--spark-ok-ink)",
              sub: `All ${jobs.length} shifts`,
            },
          ] as const
        ).map((tile) => {
          const active = statusFilter === tile.key;
          return (
            <button
              key={tile.label}
              type="button"
              aria-pressed={active}
              onClick={() => toggleKpiFilter(tile.key)}
              className="px-4 py-3.5 text-left cursor-pointer transition-colors spark-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2"
              style={{
                background: active
                  ? "var(--spark-surface-2)"
                  : "var(--spark-surface)",
                boxShadow: active
                  ? "inset 0 -2px 0 var(--spark-lime)"
                  : undefined,
              }}
            >
              <p className="label-mini">{tile.label}</p>
              <p
                className="tab-num text-2xl font-bold mt-1"
                style={{ color: tile.color }}
              >
                {tile.value}
              </p>
              <p
                className="text-[11px] mt-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {tile.sub}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );

  if (jobs.length === 0) {
    return (
      <div className="space-y-6">
        {statsStrip}
        <SparkEmptyState illustration="calendar" title="No jobs posted yet." />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {statsStrip}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search venue, code, or role… (/)"
            aria-label="Search posted jobs"
            className="spark-input text-xs px-3 py-1.5 rounded-lg w-60"
          />
          {statusFilter !== "all" ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium tab-num"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <span>{activeFilterLabels.get(statusFilter)}</span>
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                aria-label="Clear KPI filter"
                className="inline-flex items-center justify-center rounded p-0.5 cursor-pointer bg-transparent border-0 transition-opacity hover:opacity-80"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={12} aria-hidden />
              </button>
            </span>
          ) : (
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {activeFilterLabels.get("all")}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const lines = [
                `Job Board Brief (${visibleJobs.length} jobs · Fill rate ${stats.fillRate})`,
                `Open: ${stats.open} · Filling: ${stats.filling} · Confirmed: ${stats.confirmed} · Today: ${stats.todayCount}`,
                ...visibleJobs.slice(0, 12).map(
                  (j) => `- ${j.code} · ${j.venue} (${j.when}) · ${j.status.toUpperCase()}`,
                ),
              ];
              try {
                await navigator.clipboard.writeText(lines.join("\n"));
                showAlert("Job board brief copied.", "success");
              } catch {
                showAlert("Could not copy job board brief.", "error");
              }
            }}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1"
          >
            <Copy size={12.5} aria-hidden />
            Copy Brief
          </button>
          <button
            type="button"
            disabled={visibleJobs.length === 0}
            onClick={() => {
              const rows: unknown[][] = [
                ["Code", "Venue", "When", "Role", "Status", "Urgent"],
                ...visibleJobs.map((j) => [
                  j.code,
                  j.venue,
                  j.when,
                  j.role,
                  j.status,
                  j.urgent ? "Yes" : "No",
                ]),
              ];
              downloadCsvFile(
                sanitizeCsvFilename("job-board", statusFilter),
                rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
              );
            }}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Download size={12.5} aria-hidden />
            Export CSV
          </button>
        </div>
      </div>

      {visibleJobs.length === 0 ? (
        <SparkEmptyState title="No jobs match those filters." />
      ) : (
        <div
          className="spark-card overflow-hidden divide-y"
          style={{ borderColor: "var(--spark-border)" }}
        >
          <div
            className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto_auto] items-center gap-4 px-4 py-2.5 label-mini"
            style={{
              background: "var(--spark-surface-2)",
              borderColor: "var(--spark-border)",
            }}
          >
            <span>Shift / Venue</span>
            <span>Schedule</span>
            <span>Role</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>
          {visibleJobs.map((j) => (
            <div
              key={j.uuid}
              onClick={() => navigate(`/job/view/${j.uuid}`)}
              className="px-4 py-3 cursor-pointer transition-colors spark-row-hover md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto_auto] md:items-center gap-3 flex flex-col"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
                boxShadow: j.urgent
                  ? "inset 3px 0 0 var(--spark-orange)"
                  : undefined,
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="mono text-[11px] shrink-0 tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {j.code}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/job/view/${j.uuid}`);
                  }}
                  className="font-semibold text-sm truncate text-left bg-transparent border-0 p-0 cursor-pointer hover:underline"
                  style={{ color: "var(--spark-text)" }}
                >
                  {j.venue}
                </button>
              </div>
              <p
                className="text-xs tab-num m-0 truncate"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {j.when}
              </p>
              <p
                className="text-xs font-medium m-0 truncate"
                style={{ color: "var(--spark-text)" }}
              >
                {j.role}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`chip chip-sm ${
                    j.status === "confirmed"
                      ? "chip-lime"
                      : j.status === "filling"
                        ? "chip-sky"
                        : "chip-muted"
                  }`}
                >
                  {j.status === "open"
                    ? "Open"
                    : j.status === "filling"
                      ? "Filling"
                      : "Confirmed"}
                </span>
                {j.urgent ? (
                  <span
                    className="chip chip-sm chip-orange"
                    title="Open shift starting within 48 hours"
                  >
                    Urgent
                  </span>
                ) : null}
              </div>
              <div className="flex items-center justify-end gap-1.5 shrink-0">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget({
                        jobId: j.relayId,
                        label: [j.venue, j.when].filter(Boolean).join(" · "),
                      });
                    }}
                    title="Delete this gig — removes it from the board + tracker (recoverable)"
                    aria-label={`Delete ${j.venue}`}
                    className="spark-btn-ghost !py-1 !px-2 !text-xs font-medium inline-flex items-center gap-1"
                    style={{
                      color: "var(--spark-danger-ink, var(--spark-orange))",
                    }}
                  >
                    <Trash2 size={12.5} aria-hidden />
                    <span className="hidden xl:inline">Delete</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/job/view/${j.uuid}`);
                  }}
                  className="spark-btn-ghost !py-1 !px-3 !text-xs font-semibold"
                >
                  Review
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasNextPage && endCursor ? (
        <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
          <p className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
            Showing {jobs.length} of {totalJobs} jobs
          </p>
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void handleLoadMore()}
            className="spark-btn-ghost !py-2 !px-4 !text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {loadingMore ? "Loading more jobs…" : "Load more jobs"}
          </button>
        </div>
      ) : null}

      {deleteTarget && (
        <Suspense fallback={null}>
          <DeleteJobModal
            jobId={deleteTarget.jobId}
            label={deleteTarget.label}
            onClose={() => setDeleteTarget(null)}
            onDeleted={() => {
              setDeleteTarget(null);
              onRefresh();
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default function SparkJobs() {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  // Keep fetchKey above Suspense so a suspending refetch after delete cannot
  // remount JobsInner and reset the key back to 0.
  const [fetchKey, setFetchKey] = useState(0);
  const [publicBoardUrl, setPublicBoardUrl] = useState<string | null>(null);
  const [copyingBoardLink, setCopyingBoardLink] = useState(false);
  const [copiedBoardLink, setCopiedBoardLink] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const handleRefresh = useCallback(() => setFetchKey((k) => k + 1), []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current != null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPublicBoardUrl(null);
    setCopiedBoardLink(false);
    if (!tenantId) return undefined;
    void postGql<{
      jobBoard?: { available?: boolean; token?: string | null; url?: string | null } | null;
    }>(PUBLIC_JOB_BOARD_LINK_QUERY, { tenantId })
      .then((res) => {
        if (cancelled) return;
        const tok = res?.jobBoard?.token?.trim();
        const url = tok ? jobBoardUrl(tok) : res?.jobBoard?.url?.trim() || null;
        setPublicBoardUrl(url);
      })
      .catch(() => {
        // Non-blocking preload; click handler will report errors if needed.
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const handleCopyPublicJobBoardLink = useCallback(async () => {
    if (copyingBoardLink) return;
    let url = publicBoardUrl;
    if (!url) {
      if (!tenantId) {
        showAlert("Select a brand workspace first to copy its public job board link.", "warning");
        return;
      }
      setCopyingBoardLink(true);
      try {
        const res = await postGql<{
          jobBoard?: { available?: boolean; token?: string | null; url?: string | null } | null;
        }>(PUBLIC_JOB_BOARD_LINK_QUERY, { tenantId });
        const tok = res?.jobBoard?.token?.trim();
        url = tok ? jobBoardUrl(tok) : res?.jobBoard?.url?.trim() || null;
        if (url) setPublicBoardUrl(url);
      } catch (err) {
        showAlert(
          err instanceof Error ? err.message : "Could not load public job board link.",
          "error",
        );
        return;
      } finally {
        setCopyingBoardLink(false);
      }
    }

    if (!url) {
      showAlert(
        "Public job board isn't enabled for this workspace yet. Enable it under Field Marketing → Job Board.",
        "warning",
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopiedBoardLink(true);
      showAlert("Public job board link copied.", "success");
      if (copiedTimerRef.current != null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedBoardLink(false);
      }, 2000);
    } catch {
      showAlert(`Couldn't access clipboard. Link: ${url}`, "warning");
    }
  }, [copyingBoardLink, publicBoardUrl, showAlert, tenantId]);

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkHubTabs tabs={PEOPLE_HUB_TABS} ariaLabel="People sections" />
        <SparkPageHeader
          eyebrow="People & talent"
          title="Job board"
          support="Open shifts posted to the Brand Ambassador board for applicants."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={copyingBoardLink}
                onClick={() => void handleCopyPublicJobBoardLink()}
                className="spark-btn-ghost !py-2 !px-3.5 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {copiedBoardLink ? (
                  <>
                    <Check size={13.5} aria-hidden />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Link2 size={13.5} aria-hidden />
                    <span>
                      {copyingBoardLink
                        ? "Fetching link…"
                        : "Copy public job board link"}
                    </span>
                  </>
                )}
              </button>
              <SparkPrimaryButton onClick={() => navigate("/requests/create")}>
                + Post new job
              </SparkPrimaryButton>
            </div>
          }
        />

        <Suspense
          fallback={
            <div className="space-y-5">
              <div className="spark-kpi-band">
                <div
                  className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px"
                  style={{ background: "var(--spark-hairline, var(--spark-border))" }}
                >
                  {["Open", "Filling", "Confirmed", "Today", "Fill rate"].map((label) => (
                    <div
                      key={label}
                      className="px-4 py-3.5"
                      style={{ background: "var(--spark-surface)" }}
                    >
                      <p className="label-mini">{label}</p>
                      <p
                        className="tab-num text-2xl font-bold mt-1"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        …
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <PanelSkeleton label="Loading jobs" />
            </div>
          }
        >
          <JobsInner fetchKey={fetchKey} onRefresh={handleRefresh} />
        </Suspense>
      </div>
    </Layout>
  );
}
