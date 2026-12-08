import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { JobsQuery } from "@/api/queries/JobsQuery";
import type { JobsQuery as JobsQueryType } from "@api/queries/__generated__/JobsQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import DeleteJobModal from "./DeleteJobModal";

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

const JobsInner: React.FC = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  // Bumped after a delete to refetch the board so the removed job drops off.
  const [fetchKey, setFetchKey] = useState(0);
  // The job pending deletion (its request id + a friendly label) → drives
  // the shared DeleteRequestModal.
  const [deleteTarget, setDeleteTarget] = useState<{
    jobId: string;
    label: string;
  } | null>(null);

  const data = useLazyLoadQuery<JobsQueryType>(
    JobsQuery,
    { first: 50, filters: tenantId ? { tenantId } : null },
    { fetchPolicy: "store-and-network", fetchKey },
  );

  const jobs: JobRow[] = useMemo(() => {
    return (
      data?.jobs?.edges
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
  }, [data]);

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

  const statsStrip = (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      <div className="spark-card p-4">
        <p className="label-mini">OPEN</p>
        <p
          className="tab-num text-3xl font-bold mt-1"
          style={{ color: "var(--spark-orange)" }}
        >
          {stats.open}
        </p>
      </div>
      <div className="spark-card p-4">
        <p className="label-mini">FILLING</p>
        <p className="tab-num text-3xl font-bold mt-1">{stats.filling}</p>
      </div>
      <div className="spark-card p-4">
        <p className="label-mini">CONFIRMED</p>
        <p
          className="tab-num text-3xl font-bold mt-1"
          style={{ color: "var(--spark-lime)" }}
        >
          {stats.confirmed}
        </p>
      </div>
      <div className="spark-card p-4">
        <p className="label-mini">TODAY</p>
        <p className="tab-num text-3xl font-bold mt-1">{stats.todayCount}</p>
      </div>
      <div className="spark-card p-4">
        <p className="label-mini">FILL RATE</p>
        <p
          className="tab-num text-3xl font-bold mt-1"
          style={{ color: "var(--spark-lime)" }}
        >
          {stats.fillRate}
        </p>
      </div>
    </div>
  );

  if (jobs.length === 0) {
    return (
      <div className="space-y-6">
        {statsStrip}
        <SparkEmptyState title="No jobs posted yet." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {statsStrip}
      <div className="space-y-3">
      {jobs.map((j) => (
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

      {deleteTarget && (
        <DeleteJobModal
          jobId={deleteTarget.jobId}
          label={deleteTarget.label}
          onClose={() => setDeleteTarget(null)}
          onDeleted={() => {
            setDeleteTarget(null);
            setFetchKey((k) => k + 1);
          }}
        />
      )}
      </div>
    </div>
  );
};

export default function SparkJobs() {
  const navigate = useNavigate();
  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="People & talent"
          title="Job board"
          support="Open shifts posted to the Brand Ambassador board for applicants."
          action={
            <>
              <SparkGhostButton onClick={() => navigate("/forms/builder")}>
                Form templates
              </SparkGhostButton>
              <SparkPrimaryButton onClick={() => navigate("/requests/create")}>
                + Post new job
              </SparkPrimaryButton>
            </>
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
              <div
                className="spark-card p-8 text-center text-sm"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Loading jobs…
              </div>
            </div>
          }
        >
          <JobsInner />
        </Suspense>
      </div>
    </Layout>
  );
}
