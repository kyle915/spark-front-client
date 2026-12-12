import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { useNavigate } from "react-router";
import { Check, Copy, Download, Link2 } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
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
          urgent: !n.closed && !n.ongoing,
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

  const statsStrip = (
    <div
      className="grid grid-cols-2 lg:grid-cols-5 gap-3"
      role="group"
      aria-label="Triage jobs by KPI summary"
    >
      {(
        [
          {
            key: "open" as const,
            label: "OPEN",
            value: stats.open,
            color: "var(--spark-orange)",
            sub: "Needs BA",
          },
          {
            key: "filling" as const,
            label: "FILLING",
            value: stats.filling,
            color: undefined,
            sub: "In progress",
          },
          {
            key: "confirmed" as const,
            label: "CONFIRMED",
            value: stats.confirmed,
            color: "var(--spark-ok-ink)",
            sub: "Filled shifts",
          },
          {
            key: "today" as const,
            label: "TODAY",
            value: stats.todayCount,
            color: undefined,
            sub: "Running today",
          },
          {
            key: "all" as const,
            label: "FILL RATE",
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
            className="spark-card hov p-4 text-left cursor-pointer transition"
            style={
              active
                ? {
                    borderColor: "var(--spark-lime)",
                    boxShadow: "0 0 0 1px var(--spark-lime)",
                  }
                : undefined
            }
          >
            <p className="label-mini">{tile.label}</p>
            <p
              className="tab-num text-3xl font-bold mt-1"
              style={tile.color ? { color: tile.color } : undefined}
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
    <div className="space-y-6">
      {statsStrip}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="pill-group flex-wrap" role="group" aria-label="Filter jobs by status">
          {(
            [
              ["all", `All (${jobs.length})`],
              ["today", `Today (${stats.todayCount})`],
              ["open", `Open (${stats.open})`],
              ["filling", `Filling (${stats.filling})`],
              ["confirmed", `Confirmed (${stats.confirmed})`],
            ] as const
          ).map(([st, label]) => (
            <button
              key={st}
              type="button"
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
              className={`pill-btn ${statusFilter === st ? "on" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search venue, code, or role… (/)"
            aria-label="Search posted jobs"
            className="spark-input text-xs px-3 py-1.5 rounded-xl w-56"
          />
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

      <div className="space-y-3">
      {visibleJobs.length === 0 ? (
        <SparkEmptyState title="No jobs match those filters." />
      ) : null}
      {visibleJobs.map((j) => (
        <div
          key={j.uuid}
          onClick={() => navigate(`/job/view/${j.uuid}`)}
          className="spark-card hov p-5 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span
                className="spark-dot mt-2"
                style={
                  j.urgent
                    ? { background: "var(--spark-orange)" }
                    : undefined
                }
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span
                    className="mono text-[10px]"
                    style={{
                      letterSpacing: "0.14em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    {j.code}
                  </span>
                  <span
                    className={`chip ${
                      j.status === "open"
                        ? "chip-orange"
                        : "chip-lime"
                    }`}
                  >
                    {j.status.toUpperCase()}
                  </span>
                  {j.urgent && (
                    <span className="chip chip-orange">URGENT</span>
                  )}
                </div>
                <h3 className="font-bold truncate">{j.venue}</h3>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {j.when}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6 flex-wrap">
              <div className="text-right">
                <p className="label-mini">Role</p>
                <p className="font-semibold text-sm">{j.role}</p>
              </div>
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
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold"
                  style={{
                    color: "var(--spark-orange, #ef5a2a)",
                  }}
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/job/view/${j.uuid}`);
                }}
                className="spark-btn-primary !py-1.5 !px-3.5 !text-xs"
              >
                Review
              </button>
            </div>
          </div>
        </div>
      ))}

      {hasNextPage && endCursor ? (
        <div className="flex items-center justify-between gap-3 pt-2 flex-wrap">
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
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {["OPEN", "FILLING", "CONFIRMED", "TODAY", "FILL RATE"].map((label) => (
                  <div key={label} className="spark-card p-4">
                    <p className="label-mini">{label}</p>
                    <p className="tab-num text-3xl font-bold mt-1" style={{ color: "var(--spark-text-meta)" }}>
                      …
                    </p>
                  </div>
                ))}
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
