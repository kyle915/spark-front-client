import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import type { IEnvironment } from "relay-runtime";
import { useNavigate, useParams } from "react-router";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LeafTabs } from "@/motion/LeafTabs";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkOverlay from "@/shared/SparkOverlay";
import SparkPromptOverlay from "@/shared/SparkPromptOverlay";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import WalkupCodePanel from "@/requests/WalkupCodePanel";
import { JobDetailOverviewQuery } from "@/api/queries/JobDetailOverviewQuery";
import type { JobDetailOverviewQuery as JobDetailOverviewQueryType } from "@api/queries/__generated__/JobDetailOverviewQuery.graphql";
import { JobsQuery } from "@/api/queries/JobsQuery";
import type { JobsQuery as JobsQueryType } from "@api/queries/__generated__/JobsQuery.graphql";
import { JobApplicationsQuery } from "@/api/queries/JobApplicationsQuery";
import type { JobApplicationsQuery as JobApplicationsQueryType } from "@api/queries/__generated__/JobApplicationsQuery.graphql";
import { AssignAmbassadorToJobMutation } from "@/api/mutations/AssignAmbassadorToJobMutation";
import type { AssignAmbassadorToJobMutation as AssignAmbassadorToJobMutationType } from "@api/mutations/__generated__/AssignAmbassadorToJobMutation.graphql";
import { BulkCloneRequestMutation } from "@/api/mutations/BulkCloneRequestMutation";
import type { BulkCloneRequestMutation as BulkCloneRequestMutationType } from "@api/mutations/__generated__/BulkCloneRequestMutation.graphql";
import { SetJobBriefingMutation } from "@/api/mutations/SetJobBriefingMutation";
import type { SetJobBriefingMutation as SetJobBriefingMutationType } from "@api/mutations/__generated__/SetJobBriefingMutation.graphql";
import { PostJobMutation } from "@/api/mutations/PostJobMutation";
import type { PostJobMutation as PostJobMutationType } from "@api/mutations/__generated__/PostJobMutation.graphql";
import { UpdateJobMutation } from "@/api/mutations/UpdateJobMutation";
import type { UpdateJobMutation as UpdateJobMutationType } from "@api/mutations/__generated__/UpdateJobMutation.graphql";
import { AcademyModulesAdminQuery } from "@/api/queries/AcademyModulesAdminQuery";
import type { AcademyModulesAdminQuery as AcademyModulesAdminQueryType } from "@api/queries/__generated__/AcademyModulesAdminQuery.graphql";
import { OpenChatThreadMutation } from "@/api/mutations/OpenChatThreadMutation";
import type { OpenChatThreadMutation as OpenChatThreadMutationType } from "@api/mutations/__generated__/OpenChatThreadMutation.graphql";
import { BriefingTemplatesQuery } from "@/api/queries/BriefingTemplatesQuery";
import type { BriefingTemplatesQuery as BriefingTemplatesQueryType } from "@api/queries/__generated__/BriefingTemplatesQuery.graphql";
import { SaveJobBriefingAsTemplateMutation } from "@/api/mutations/SaveJobBriefingAsTemplateMutation";
import type { SaveJobBriefingAsTemplateMutation as SaveJobBriefingAsTemplateMutationType } from "@api/mutations/__generated__/SaveJobBriefingAsTemplateMutation.graphql";
import { InvitedGroupsByJobQuery } from "@/api/queries/TalentPoolsAndNotesQueries";
import type { TalentPoolsAndNotesQueriesInvitedGroupsQuery as InvitedGroupsQueryType } from "@api/queries/__generated__/TalentPoolsAndNotesQueriesInvitedGroupsQuery.graphql";
import {
  ApplyBriefingTemplateMutation,
  AssignGroupToJobMutation,
} from "@/api/mutations/TalentPoolsAndNotesMutations";
import type { TalentPoolsAndNotesMutationsApplyBriefingTemplateMutation as ApplyBriefingTemplateType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsApplyBriefingTemplateMutation.graphql";
import type { TalentPoolsAndNotesMutationsAssignGroupToJobMutation as AssignGroupToJobType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsAssignGroupToJobMutation.graphql";
import { GigTemplatesQuery } from "@/api/queries/GigTemplatesQuery";
import type { GigTemplatesQuery as GigTemplatesQueryType } from "@api/queries/__generated__/GigTemplatesQuery.graphql";
import { CreateGigTemplateMutation } from "@/api/mutations/CreateGigTemplateMutation";
import type { CreateGigTemplateMutation as CreateGigTemplateMutationType } from "@api/mutations/__generated__/CreateGigTemplateMutation.graphql";
import { UpdateGigTemplateMutation } from "@/api/mutations/UpdateGigTemplateMutation";
import type { UpdateGigTemplateMutation as UpdateGigTemplateMutationType } from "@api/mutations/__generated__/UpdateGigTemplateMutation.graphql";
import { ArchiveGigTemplateMutation } from "@/api/mutations/ArchiveGigTemplateMutation";
import type { ArchiveGigTemplateMutation as ArchiveGigTemplateMutationType } from "@api/mutations/__generated__/ArchiveGigTemplateMutation.graphql";
// NOTE: saveJobPostAsGigTemplate (SaveJobPostAsGigTemplateMutation) is also
// wired/available in src/api/mutations for snapshotting an already-POSTED
// job into a template. The Post Job modal here deliberately uses
// createGigTemplate instead, because it seeds from the CURRENT (unsaved)
// modal fields before the job is posted.
import BAProfileModal from "@/components/pages/talent/BAProfileModal";
import {
  AlertTriangle,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { kindColor, kindLabel } from "@/lib/academy";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { SmartBaMatchesQuery } from "@/api/queries/SmartBaMatchesQuery";
import type { SmartBaMatchesQuery as SmartBaMatchesQueryType } from "@api/queries/__generated__/SmartBaMatchesQuery.graphql";
import {
  resolveCandidateConflict,
  type CandidateConflictInput,
} from "@/components/staffing/conflictHelpers";

/**
 * A required-reading row, sourced from the backend `academyModulesAdmin`
 * query. The job brief stores the linked modules by `uuid`.
 */
type AcademyModuleRow = {
  uuid: string;
  title: string;
  kind: string;
  body: string;
  published: boolean;
};

const readMinutes = (body: string): number =>
  Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));

const parseOptionalNonNegativeNumber = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const fmtTime = (raw: string | null | undefined): string => {
  if (!raw || !/[T ]\d{2}:\d{2}/.test(raw)) return "";
  try {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
};

const fmtTimeRange = (
  startRaw: string | null | undefined,
  endRaw: string | null | undefined,
): string => {
  const start = fmtTime(startRaw);
  const end = fmtTime(endRaw);
  if (start && end) return `${start} – ${end}`;
  return start || end || "—";
};

const ALCOHOL_REQUIREMENT_PATTERN =
  /\b(tabc|tips|alcohol|spirits|liquor|wine|winery|brewery|brewing|beer|hard\s+seltzer|white\s+claw|daou|drekker|21\+)\b/i;

const resolveShiftRequirements = (parts: ReadonlyArray<string | null | undefined>): string[] => {
  const combined = parts.filter(Boolean).join(" ");
  const requiresAlcoholCert = ALCOHOL_REQUIREMENT_PATTERN.test(combined);
  if (requiresAlcoholCert) {
    return [
      "21+ with required state alcohol server certification (e.g., TABC / TIPS)",
      "On-site demo shift · check-in required",
      "Review pre-shift briefing and brand talking points before arrival",
      "Submit shift recap and required photos before clocking out",
    ];
  }
  return [
    "On-site demo shift · check-in required",
    "Review pre-shift briefing and brand talking points before arrival",
    "Arrive 15 minutes early in clean brand-appropriate attire",
    "Submit shift recap and required photos before clocking out",
  ];
};

/**
 * Spark v2 — Job Detail.
 * Wireframe: spark-demo/index.html lines 1064-1132 + applicantRow helper.
 *
 * Loads the job by uuid from JobsQuery (we don't have a JobByUuidQuery yet
 * so we scan the page; this is fine for v1 — pagination follows).
 * Applicant data is placeholder until a JobApplicants query is wired.
 */

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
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

const STATUS_CHIP: Record<string, string> = {
  applied: "chip chip-sky",
  accepted: "chip chip-lime",
  declined: "chip chip-muted",
  withdrawn: "chip chip-muted",
};

const initialsOf = (first: string, last: string): string => {
  const a = (first || "").trim()[0] ?? "";
  const b = (last || "").trim()[0] ?? "";
  return (a + b).toUpperCase() || "BA";
};

const fmtApplied = (raw: string | null | undefined): string => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
};

type ApplicantReadinessMeta = CandidateConflictInput & {
  isComplianceReady?: boolean | null;
  readinessMissing?: ReadonlyArray<string> | null;
};

const ApplicantReadinessLoader: React.FC<{
  eventId: string;
  tenantId: string | null;
  onLoaded: (map: Map<string, ApplicantReadinessMeta>) => void;
}> = ({ eventId, tenantId, onLoaded }) => {
  const data = useLazyLoadQuery<SmartBaMatchesQueryType>(
    SmartBaMatchesQuery,
    { eventId, tenantId, limit: 100 },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    const map = new Map<string, ApplicantReadinessMeta>();
    for (const m of data?.smartBaMatches ?? []) {
      if (!m) continue;
      const entry: ApplicantReadinessMeta = {
        hasTimeConflict: m.hasTimeConflict,
        hasTravelWarning: m.hasTravelWarning,
        travelBufferMinutes: m.travelBufferMinutes,
        conflictSummary: m.conflictSummary ?? null,
        isComplianceReady: m.isComplianceReady,
        readinessMissing: m.readinessMissing ?? null,
      };
      if (m.baUuid) map.set(String(m.baUuid), entry);
      if (m.baId) map.set(String(m.baId), entry);
    }
    onLoaded(map);
  }, [data, onLoaded]);
  return null;
};

async function callDeclineJobApplication(applicationId: string): Promise<{
  supported: boolean;
  success: boolean;
  message: string;
}> {
  const endpoint = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  const token = useAuthStore.getState().token;
  if (!endpoint || !token) {
    return { supported: false, success: false, message: "" };
  }
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `JWT ${token}`,
      },
      body: JSON.stringify({
        query: `
          mutation DeclineJobApplication($input: DeclineJobApplicationInput!) {
            declineJobApplication(input: $input) {
              success
              message
            }
          }
        `,
        variables: { input: { applicationId } },
      }),
    });
    const json = (await res.json()) as {
      errors?: Array<{ message?: string }>;
      data?: {
        declineJobApplication?: { success?: boolean; message?: string };
      };
    };
    const errMsg = json.errors?.map((e) => e.message ?? "").join("; ") ?? "";
    if (
      /Cannot query field|Unknown type|DeclineJobApplicationInput/i.test(errMsg)
    ) {
      return { supported: false, success: false, message: errMsg };
    }
    if (json.errors?.length) {
      return { supported: true, success: false, message: errMsg };
    }
    const payload = json.data?.declineJobApplication;
    return {
      supported: true,
      success: Boolean(payload?.success),
      message: payload?.message ?? "",
    };
  } catch {
    return { supported: false, success: false, message: "" };
  }
}

/**
 * Real applicant-review panel (#181). Loads jobApplications for the job
 * and lets an admin accept one (assignAmbassadorToJob — which also
 * declines the rest + moves the job to filled) or decline individual
 * applicants while surfacing compliance + schedule conflict signals.
 */
const ApplicantsCard: React.FC<{
  jobId: string;
  jobUuid: string;
  eventId?: string | null;
  tenantId?: string | null;
  isAdmin: boolean;
  jobFilled: boolean;
  refetchKey?: number;
  onMutated?: () => void;
}> = ({
  jobId,
  jobUuid,
  eventId,
  tenantId,
  isAdmin,
  jobFilled,
  refetchKey = 0,
  onMutated,
}) => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const data = useLazyLoadQuery<JobApplicationsQueryType>(
    JobApplicationsQuery,
    { jobId },
    {
      fetchPolicy: "store-or-network",
      fetchKey: refetchKey,
    },
  );
  const rawApps = useMemo(() => data.jobApplications ?? [], [data]);
  const [localDeclinedUuids, setLocalDeclinedUuids] = useState<Set<string>>(
    () => new Set(),
  );
  const [readinessByBa, setReadinessByBa] = useState<
    Map<string, ApplicantReadinessMeta>
  >(() => new Map());
  const handleReadinessLoaded = useCallback(
    (map: Map<string, ApplicantReadinessMeta>) => setReadinessByBa(map),
    [],
  );
  const apps = useMemo(
    () =>
      rawApps.map((a) =>
        localDeclinedUuids.has(a.uuid) && a.status === "applied"
          ? { ...a, status: "declined" }
          : a,
      ),
    [rawApps, localDeclinedUuids],
  );
  const [commit, inFlight] = useMutation<AssignAmbassadorToJobMutationType>(
    AssignAmbassadorToJobMutation,
  );
  const [pendingAccept, setPendingAccept] = useState<{
    ambassadorId: string;
    name: string;
  } | null>(null);
  const [pendingDecline, setPendingDecline] = useState<{
    applicationUuid: string;
    name: string;
  } | null>(null);
  const [decliningUuid, setDecliningUuid] = useState<string | null>(null);
  // DM: open/get-or-create a JOB-scoped thread for this applicant, then
  // route to the admin Chat page with that thread pre-selected. Same
  // openChatThread mutation the BA profile modal uses — here we also pass
  // jobUuid so the thread is tied to this job.
  const [commitOpenThread, openingThread] =
    useMutation<OpenChatThreadMutationType>(OpenChatThreadMutation);
  const [dmBusyUuid, setDmBusyUuid] = useState<string | null>(null);
  // Which applicant's BA profile is open (by ambassadorUuid).
  const [profile, setProfile] = useState<{ uuid: string; name: string } | null>(
    null,
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "applied" | "accepted" | "declined"
  >("all");

  const counts = useMemo(() => {
    const c = { applied: 0, accepted: 0, declined: 0, withdrawn: 0 };
    for (const a of apps) {
      if (a.status in c) (c as Record<string, number>)[a.status] += 1;
    }
    return c;
  }, [apps]);

  const filteredApps = useMemo(() => {
    if (statusFilter === "all") return apps;
    return apps.filter((a) => a.status === statusFilter);
  }, [apps, statusFilter]);

  const accept = (ambassadorId: string, name: string) => {
    if (inFlight) return;
    commit({
      variables: { input: { jobId, ambassadorId } },
      onCompleted: (res) => {
        setPendingAccept(null);
        if (res.assignAmbassadorToJob?.success) {
          showAlert(`${name} accepted — others declined, job marked filled.`, "success");
          // Refetch job + applications via Relay instead of reloading the page.
          onMutated?.();
        } else {
          showAlert(
            res.assignAmbassadorToJob?.message ?? "Couldn't accept applicant.",
            "error",
          );
        }
      },
      onError: (e) => {
        setPendingAccept(null);
        showAlert(`Accept failed: ${e.message}`, "error");
      },
    });
  };

  const handleRequestAccept = (ambassadorId: string, name: string) => {
    if (inFlight) return;
    if (counts.applied > 1) {
      setPendingAccept({ ambassadorId, name });
      return;
    }
    accept(ambassadorId, name);
  };

  const confirmDeclineApplicant = async () => {
    if (!pendingDecline || decliningUuid) return;
    const { applicationUuid, name } = pendingDecline;
    setDecliningUuid(applicationUuid);
    const result = await callDeclineJobApplication(applicationUuid);
    setDecliningUuid(null);
    setPendingDecline(null);
    if (result.supported && result.success) {
      showAlert(result.message || `Declined ${name}.`, "success");
      onMutated?.();
      return;
    }
    if (result.supported && !result.success) {
      showAlert(result.message || `Couldn't decline ${name}.`, "error");
      return;
    }
    // Optimistic session decline until another applicant is accepted or backend adds declineJobApplication.
    setLocalDeclinedUuids((prev) => {
      const next = new Set(prev);
      next.add(applicationUuid);
      return next;
    });
    showAlert(
      `${name} declined for this shortlist. Remaining applicants stay open.`,
      "info",
    );
  };

  // Open (or get) the job-scoped DM thread, then navigate to /chat with
  // the thread pre-selected so the admin lands in the conversation.
  const messageApplicant = (ambassadorUuid: string) => {
    if (openingThread) return;
    setDmBusyUuid(ambassadorUuid);
    commitOpenThread({
      variables: { input: { ambassadorUuid, jobUuid } },
      onCompleted: (res) => {
        setDmBusyUuid(null);
        const uuid = res?.openChatThread?.uuid;
        if (uuid) {
          navigate(`/chat?thread=${encodeURIComponent(String(uuid))}`);
        } else {
          showAlert("Couldn't open the conversation.", "error");
        }
      },
      onError: (err) => {
        setDmBusyUuid(null);
        showAlert(`Couldn't open the conversation: ${err.message}`, "error");
      },
    });
  };

  return (
    <div className="spark-card overflow-hidden flex flex-col">
      {isAdmin && eventId && apps.length > 0 ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <ApplicantReadinessLoader
              eventId={eventId}
              tenantId={tenantId ?? null}
              onLoaded={handleReadinessLoaded}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <div className="p-4 flex items-center justify-between border-b border-spark-border">
        <h3 className="font-bold">
          Applicants{" "}
          <span className="mono text-xs ml-1 text-spark-meta">
            {apps.length}
          </span>
        </h3>
      </div>

      <div
        className="px-4 pt-3 pb-2 overflow-x-auto hide-scroll"
        role="group"
        aria-label="Filter applicants by status"
      >
        <LeafTabs
          size="sm"
          ariaLabel="Filter applicants by status"
          value={statusFilter}
          onChange={(next) =>
            setStatusFilter((prev) =>
              next === "all" ? "all" : prev === next ? "all" : next,
            )
          }
          options={[
            { key: "all", label: `All ${apps.length}` },
            { key: "applied", label: `Applied ${counts.applied}` },
            { key: "accepted", label: `Accepted ${counts.accepted}` },
            { key: "declined", label: `Declined ${counts.declined}` },
          ]}
        />
      </div>

      {apps.length === 0 ? (
        <div className="p-6 text-sm text-spark-meta">
          No applications yet. Ambassadors who apply from the job board will show up here.
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="p-6 text-sm space-y-2 text-spark-meta">
          <p className="m-0">No {statusFilter} applicants for this shift.</p>
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-0 text-spark-lime"
          >
            Show all applicants ({apps.length})
          </button>
        </div>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {filteredApps.map((a, i) => {
            const name =
              `${a.ambassadorFirstName} ${a.ambassadorLastName}`.trim() ||
              a.ambassadorEmail ||
              "Ambassador";
            const canAccept =
              isAdmin && !jobFilled && a.status === "applied";
            const contact = [a.ambassadorEmail, a.ambassadorPhone]
              .filter(Boolean)
              .join(" · ");
            const dmBusy = openingThread && dmBusyUuid === a.ambassadorUuid;
            const readiness =
              readinessByBa.get(String(a.ambassadorUuid)) ??
              readinessByBa.get(String(a.ambassadorId)) ??
              null;
            const conflict = resolveCandidateConflict(readiness);
            const missingItems = (readiness?.readinessMissing ?? []).filter(Boolean);
            return (
              <li
                key={a.uuid}
                className={`p-3 ${
                  i < filteredApps.length - 1 ? "border-b border-spark-border" : ""
                }`.trim()}
              >
                <div className="flex items-start sm:items-center gap-3">
                  {a.ambassadorImage ? (
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({ uuid: a.ambassadorUuid, name })
                      }
                      title={`View ${name}'s profile`}
                      className="p-0 border-0 bg-transparent shrink-0"
                    >
                      <img
                        src={a.ambassadorImage}
                        alt={name}
                        loading="lazy"
                        decoding="async"
                        className="spark-avatar object-cover cursor-pointer"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({ uuid: a.ambassadorUuid, name })
                      }
                      title={`View ${name}'s profile`}
                      className="spark-avatar cursor-pointer border-0 shrink-0"
                    >
                      {initialsOf(a.ambassadorFirstName, a.ambassadorLastName)}
                    </button>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setProfile({ uuid: a.ambassadorUuid, name })
                        }
                        className="font-semibold text-sm text-left bg-transparent border-0 p-0 text-spark-text cursor-pointer"
                        title={`View ${name}'s profile`}
                      >
                        {name}
                      </button>
                      <span className={STATUS_CHIP[a.status] ?? "chip chip-muted"}>
                        {a.status[0]?.toUpperCase() + a.status.slice(1)}
                      </span>
                      {readiness?.isComplianceReady === false ? (
                        <span
                          className="chip chip-sm chip-orange inline-flex items-center gap-1"
                          title={
                            missingItems.length > 0
                              ? `Missing compliance: ${missingItems.join(", ")}`
                              : "Compliance paperwork incomplete"
                          }
                        >
                          <AlertTriangle size={11} strokeWidth={2.1} aria-hidden="true" />
                          <span>
                            {missingItems.length > 0
                              ? `Missing: ${missingItems.slice(0, 2).join(", ")}`
                              : "Compliance needed"}
                          </span>
                        </span>
                      ) : readiness?.isComplianceReady === true ? (
                        <span
                          className="chip chip-sm chip-lime inline-flex items-center gap-1"
                          title="All required compliance items verified"
                        >
                          <ShieldCheck size={11} strokeWidth={2.1} aria-hidden="true" />
                          <span>Compliant</span>
                        </span>
                      ) : null}
                      {conflict.kind === "double_booked" ? (
                        <span
                          className="chip chip-sm chip-orange inline-flex items-center gap-1"
                          title={conflict.summary || "Overlaps another assigned shift"}
                        >
                          <AlertTriangle size={11} strokeWidth={2.1} aria-hidden="true" />
                          <span>{conflict.badgeLabel}</span>
                        </span>
                      ) : conflict.kind === "tight_travel" ? (
                        <span
                          className="chip chip-sm chip-gold inline-flex items-center gap-1"
                          title={conflict.summary || "Tight travel window between shifts"}
                        >
                          <Clock size={11} strokeWidth={2.1} aria-hidden="true" />
                          <span>{conflict.badgeLabel}</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs mt-0.5 truncate text-spark-meta">
                      {contact}
                      {a.appliedAt ? ` · Applied ${fmtApplied(a.appliedAt)}` : ""}
                    </p>
                    {conflict.kind !== "none" && conflict.summary ? (
                      <p
                        className="text-xs mt-1 m-0"
                        style={{
                          color:
                            conflict.kind === "double_booked"
                              ? "var(--spark-orange)"
                              : "var(--spark-warn-badge-ink, var(--spark-orange))",
                        }}
                      >
                        {conflict.summary}
                      </p>
                    ) : null}
                    {a.note ? (
                      <p className="text-xs mt-1 text-spark-secondary">
                        “{a.note}”
                      </p>
                    ) : null}
                    <div className="flex items-center gap-3 mt-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setProfile({ uuid: a.ambassadorUuid, name })
                        }
                        className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline"
                        style={{ color: "var(--spark-sky)" }}
                      >
                        View profile
                      </button>
                      <button
                        type="button"
                        onClick={() => messageApplicant(a.ambassadorUuid)}
                        disabled={dmBusy}
                        className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline text-spark-lime disabled:opacity-50"
                      >
                        {dmBusy ? "Opening…" : "Message"}
                      </button>
                    </div>
                  </div>
                  {canAccept ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDecline({
                            applicationUuid: a.uuid,
                            name,
                          })
                        }
                        disabled={inFlight || decliningUuid === a.uuid}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 bg-transparent border border-spark-border cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestAccept(a.ambassadorId, name)}
                        disabled={inFlight || decliningUuid === a.uuid}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 bg-spark-lime cursor-pointer disabled:opacity-60"
                        style={{ color: "var(--spark-on-accent)" }}
                      >
                        Accept
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {profile ? (
        <BAProfileModal
          ambassadorUuid={profile.uuid}
          fallbackName={profile.name}
          onClose={() => setProfile(null)}
        />
      ) : null}

      {pendingAccept ? (
        <SparkConfirm
          kicker="Assign shift"
          title={`Accept ${pendingAccept.name}?`}
          body={
            <>
              Accepting{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {pendingAccept.name}
              </strong>{" "}
              will mark this job filled and automatically decline the remaining{" "}
              <strong className="tab-num" style={{ color: "var(--spark-text)" }}>
                {Math.max(1, counts.applied - 1)}{" "}
                {counts.applied - 1 === 1 ? "applicant" : "applicants"}
              </strong>
              .
            </>
          }
          confirmLabel={`Accept ${pendingAccept.name}`}
          busy={inFlight}
          onConfirm={() => accept(pendingAccept.ambassadorId, pendingAccept.name)}
          onCancel={() => {
            if (!inFlight) setPendingAccept(null);
          }}
        />
      ) : null}

      {pendingDecline ? (
        <SparkConfirm
          tone="danger"
          kicker="Decline applicant"
          title={`Decline ${pendingDecline.name}?`}
          body={`Remove ${pendingDecline.name} from the applied shortlist for this shift? Other applicants will stay open for review.`}
          confirmLabel="Decline applicant"
          busy={Boolean(decliningUuid)}
          onConfirm={() => void confirmDeclineApplicant()}
          onCancel={() => {
            if (!decliningUuid) setPendingDecline(null);
          }}
        />
      ) : null}
    </div>
  );
};

const InviteTalentPoolCard: React.FC<{
  jobId: string;
  jobUuid: string;
  tenantId: string | null;
}> = ({ jobId, jobUuid, tenantId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [selectedGroupId, setSelectedGroupId] = useState("");

  const data = useLazyLoadQuery<InvitedGroupsQueryType>(
    InvitedGroupsByJobQuery,
    { tenantId, jobId, jobUuid },
    {
      fetchPolicy: fetchKey === 0 ? "store-or-network" : "network-only",
      fetchKey,
    },
  );
  const [commitAssign, assigning] = useMutation<AssignGroupToJobType>(
    AssignGroupToJobMutation,
  );

  const invited = useMemo(
    () =>
      (data.invitedGroupsByJob?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data.invitedGroupsByJob],
  );
  const invitedIds = useMemo(
    () => new Set(invited.map((g) => g.id)),
    [invited],
  );
  const availablePools = useMemo(
    () =>
      (data.ambassadorGroups?.edges ?? [])
        .map((e) => e?.node)
        .filter(
          (n): n is NonNullable<typeof n> =>
            Boolean(n) && !invitedIds.has(n.id),
        ),
    [data.ambassadorGroups, invitedIds],
  );

  const handleInvitePool = () => {
    if (!selectedGroupId || assigning) return;
    commitAssign({
      variables: {
        input: {
          tenantId,
          jobId,
          groupId: selectedGroupId,
        },
      },
      onCompleted: (res) => {
        const out = res.assignGroupToJob;
        if (!out?.success) {
          showAlert(out?.message || "Could not invite talent pool.", "error");
          return;
        }
        setSelectedGroupId("");
        setFetchKey((k) => k + 1);
        showAlert(
          out.message ||
            `Invited "${out.ambassadorGroup?.name || "talent pool"}" to this shift.`,
          "success",
        );
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="spark-card p-4 space-y-3 mb-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p
            className="mono text-[10px] text-spark-lime"
            style={{ letterSpacing: "0.16em" }}
          >
            TALENT POOLS
          </p>
          <h4 className="font-bold text-sm mt-0.5">Invite a BA pool</h4>
        </div>
        {invited.length > 0 ? (
          <span className="chip chip-sm chip-lime tab-num">
            {invited.length} invited
          </span>
        ) : null}
      </div>

      {invited.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {invited.map((g) => (
            <span key={g.id} className="chip chip-sm chip-muted">
              {g.name} ({g.members.length})
            </span>
          ))}
        </div>
      ) : null}

      {availablePools.length > 0 ? (
        <div className="flex items-center gap-2">
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            aria-label="Select talent pool to invite"
            className="flex-1 rounded-xl px-2.5 py-1.5 text-xs bg-spark-bg border border-spark-border text-spark-text"
          >
            <option value="">Choose talent pool…</option>
            {availablePools.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members.length} BA{g.members.length === 1 ? "" : "s"})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={assigning || !selectedGroupId}
            onClick={handleInvitePool}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0 bg-spark-lime"
            style={{ color: "var(--spark-on-accent)" }}
          >
            {assigning ? "Inviting…" : "Invite pool"}
          </button>
        </div>
      ) : (
        <p className="text-xs m-0 text-spark-meta">
          {invited.length > 0
            ? "All workspace talent pools have been invited."
            : "Create named BA pools under Search Talent → Talent Pools for 1-click invites."}
        </p>
      )}
    </div>
  );
};

/**
 * "Use a template…" picker for the pre-shift briefing editor (#253).
 * Loads the tenant's saved briefing templates (lazy, own Suspense
 * boundary) and, on select, hands the chosen template's title + body
 * up so the editor prefills them — the admin can then tweak + save.
 * Matches the Post Job modal's template-picker pattern.
 */
interface PickedBriefingTemplate {
  uuid: string;
  name: string;
  title: string;
  body: string;
}

const BriefingTemplatePicker: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  onPick?: (title: string, body: string) => void;
  onApply?: (template: PickedBriefingTemplate) => void;
  applying?: boolean;
}> = ({ tenantId, refreshKey, onPick, onApply, applying = false }) => {
  const [selectedUuid, setSelectedUuid] = useState("");
  const data = useLazyLoadQuery<BriefingTemplatesQueryType>(
    BriefingTemplatesQuery,
    { tenantId, includeArchived: false },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refreshKey,
    },
  );
  const templates = useMemo(
    () => (data.briefingTemplates ?? []).filter((t) => !t.isArchived),
    [data],
  );
  const selected = useMemo(
    () => templates.find((t) => t.uuid === selectedUuid) ?? null,
    [templates, selectedUuid],
  );

  if (templates.length === 0) {
    return (
      <span
        className="mono text-[10px] text-spark-meta"
        style={{ letterSpacing: "0.14em" }}
      >
        NO SAVED TEMPLATES YET
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select
        aria-label="Choose saved briefing template"
        value={selectedUuid}
        onChange={(e) => setSelectedUuid(e.target.value)}
        disabled={applying}
        className="rounded-xl text-xs bg-spark-bg border border-spark-border text-spark-text max-w-[240px] outline-none px-3.5 py-2"
      >
        <option value="">Choose saved template…</option>
        {templates.map((t) => (
          <option key={t.uuid} value={t.uuid}>
            {t.name}
          </option>
        ))}
      </select>
      {onApply ? (
        <button
          type="button"
          disabled={!selected || applying}
          onClick={() => {
            if (!selected) return;
            onApply({
              uuid: selected.uuid,
              name: selected.name,
              title: selected.title,
              body: selected.body,
            });
            setSelectedUuid("");
          }}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition disabled:opacity-45 bg-spark-lime"
          style={{ color: "var(--spark-on-accent)" }}
        >
          {applying ? "Applying…" : "Apply to job"}
        </button>
      ) : null}
      {onPick ? (
        <button
          type="button"
          disabled={!selected || applying}
          onClick={() => {
            if (!selected) return;
            onPick(selected.title, selected.body);
            setSelectedUuid("");
          }}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition disabled:opacity-45 bg-transparent text-spark-text border border-spark-border"
        >
          Prefill editor
        </button>
      ) : null}
    </div>
  );
};

/**
 * BA Briefing editor (#191, #253). The single server-backed pre-shift
 * briefing shared with teammates and assigned ambassadors via
 * job.briefing / jobBriefingForEvent. Loads the current title+body off
 * the JobsQuery node and saves via setJobBriefing.
 *
 * Admins can prefill from a saved tenant template (#253) and save the
 * current briefing back as a reusable template.
 */
const BABriefingCard: React.FC<{
  jobId: string;
  initialTitle: string;
  initialBody: string;
  initialAttachments?: ReadonlyArray<{
    uuid: string;
    name: string;
    url: string;
    contentType: string;
  }>;
  isAdmin: boolean;
  tenantId: string | null;
}> = ({
  jobId,
  initialTitle,
  initialBody,
  initialAttachments = [],
  isAdmin,
  tenantId,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [open, setOpen] = useState(false);
  const [quickApplyOpen, setQuickApplyOpen] = useState(false);
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  // Bump to refetch the template picker after saving a new template.
  const [templatesRefreshKey, setTemplatesRefreshKey] = useState(0);
  const [commit, inFlight] = useMutation<SetJobBriefingMutationType>(
    SetJobBriefingMutation,
  );
  const [commitSaveTemplate, savingTemplate] =
    useMutation<SaveJobBriefingAsTemplateMutationType>(
      SaveJobBriefingAsTemplateMutation,
    );
  const [commitApplyTemplate, applyingTemplate] =
    useMutation<ApplyBriefingTemplateType>(ApplyBriefingTemplateMutation);
  const [appliedOverride, setAppliedOverride] = useState<{
    title: string;
    body: string;
  } | null>(null);

  // Keep local draft in sync if the loaded job changes underneath us.
  useEffect(() => {
    setTitle(initialTitle);
    setBody(initialBody);
    setAppliedOverride(null);
  }, [initialTitle, initialBody]);

  useEscapeClose(open, () => setOpen(false), {
    priority: LAYER_PRIORITY.FILTER,
    saving: inFlight || savingTemplate || applyingTemplate,
  });

  const applyTemplateToJob = (tpl: PickedBriefingTemplate) => {
    if (applyingTemplate || inFlight) return;
    commitApplyTemplate({
      variables: { input: { jobId, templateId: tpl.uuid } },
      onCompleted: (res, errors) => {
        const out = res?.applyBriefingTemplate;
        if (!errors?.length && out?.success) {
          const resolvedTitle = out.title ?? tpl.title;
          setTitle(resolvedTitle);
          setBody(tpl.body);
          setAppliedOverride({ title: resolvedTitle, body: tpl.body });
          setOpen(false);
          showAlert(
            out.message || `Applied briefing template “${tpl.name}”.`,
            "success",
          );
          return;
        }
        // Fallback if backend still requires integer template PK while BriefingTemplate exposes uuid
        if (out?.message === "Invalid id.") {
          commit({
            variables: { input: { jobId, title: tpl.title, body: tpl.body } },
            onCompleted: (fallbackRes) => {
              if (fallbackRes.setJobBriefing?.success) {
                setTitle(tpl.title);
                setBody(tpl.body);
                setAppliedOverride({ title: tpl.title, body: tpl.body });
                setOpen(false);
                showAlert(
                  `Applied briefing template “${tpl.name}” to job.`,
                  "success",
                );
              } else {
                showAlert(
                  fallbackRes.setJobBriefing?.message ??
                    "Couldn't apply briefing template.",
                  "error",
                );
              }
            },
            onError: (e) =>
              showAlert(`Apply template failed: ${e.message}`, "error"),
          });
          return;
        }
        showAlert(
          out?.message ||
            errors?.[0]?.message ||
            "Couldn't apply briefing template.",
          "error",
        );
      },
      onError: (e) => showAlert(`Apply template failed: ${e.message}`, "error"),
    });
  };

  const dirty = title !== initialTitle || body !== initialBody;
  const hasContent = title.trim() !== "" || body.trim() !== "";

  const save = () => {
    if (inFlight) return;
    commit({
      variables: { input: { jobId, title, body } },
      onCompleted: (res) => {
        if (res.setJobBriefing?.success) {
          showAlert(
            res.setJobBriefing.message || "Briefing saved.",
            "success",
          );
          setOpen(false);
        } else {
          showAlert(
            res.setJobBriefing?.message ?? "Couldn't save briefing.",
            "error",
          );
        }
      },
      onError: (e) => showAlert(`Save failed: ${e.message}`, "error"),
    });
  };

  // Snapshot the job's saved briefing into a named, reusable tenant
  // template. The backend reads the persisted briefing, so unsaved edits
  // must be saved first.
  const [templatePromptOpen, setTemplatePromptOpen] = useState(false);

  const saveAsTemplate = () => {
    if (savingTemplate) return;
    if (dirty) {
      showAlert("Save the briefing first, then save it as a template.", "warning");
      return;
    }
    if (!hasContent) {
      showAlert("Add a title or body before saving a template.", "warning");
      return;
    }
    setTemplatePromptOpen(true);
  };

  const confirmSaveBriefingTemplate = (trimmed: string) => {
    if (!trimmed) {
      showAlert("A template name is required.", "warning");
      return;
    }
    commitSaveTemplate({
      variables: { input: { jobId, name: trimmed } },
      onCompleted: (res) => {
        setTemplatePromptOpen(false);
        if (res.saveJobBriefingAsTemplate?.success) {
          showAlert(
            res.saveJobBriefingAsTemplate.message ||
              `Saved “${trimmed}” as a template.`,
            "success",
          );
          // Refresh the picker so the new template is selectable.
          setTemplatesRefreshKey((k) => k + 1);
        } else {
          showAlert(
            res.saveJobBriefingAsTemplate?.message ??
              "Couldn't save the template.",
            "error",
          );
        }
      },
      onError: (e) => {
        setTemplatePromptOpen(false);
        showAlert(`Save template failed: ${e.message}`, "error");
      },
    });
  };

  return (
    <div className="spark-card p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p
            className="mono text-[10px] text-spark-lime"
            style={{ letterSpacing: "0.18em" }}
          >
            BA BRIEFING
          </p>
          <h3
            className="display text-lg font-bold mt-1"
            style={{ letterSpacing: "-0.02em" }}
          >
            Pre-shift briefing
          </h3>
          <p className="text-xs mt-0.5 text-spark-meta">
            Saved to Spark and shared with teammates and assigned ambassadors.
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setOpen((v) => !v)}
            className={`mono text-[10px] ${
              open ? "text-spark-orange" : "text-spark-lime"
            }`}
            style={{ letterSpacing: "0.14em" }}
          >
            {open ? "× CLOSE EDITOR" : "✎ EDIT BRIEFING"}
          </button>
        )}
      </div>

      {open && isAdmin ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="label-mini block">START FROM A TEMPLATE</label>
            <ErrorBoundary fallback={null}>
              <Suspense
                fallback={
                  <span
                    className="mono text-[10px] text-spark-meta"
                    style={{ letterSpacing: "0.14em" }}
                  >
                    LOADING TEMPLATES…
                  </span>
                }
              >
                <BriefingTemplatePicker
                  tenantId={tenantId}
                  refreshKey={templatesRefreshKey}
                  applying={applyingTemplate || inFlight}
                  onApply={applyTemplateToJob}
                  onPick={(t, b) => {
                    setTitle(t);
                    setBody(b);
                    showAlert(
                      "Template loaded — edit as needed, then save.",
                      "success",
                    );
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
          <div>
            <label className="label-mini block mb-1.5">TITLE</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Liquid Death @ Whole Foods — Sampling 101"
              className="w-full rounded-xl bg-spark-bg border border-spark-border px-3.5 py-2.5 text-sm text-spark-text outline-none"
            />
          </div>
          <div>
            <label className="label-mini block mb-1.5">BODY</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={8}
              placeholder="What the BA needs to know before clocking in — arrival, contact, dress code, talking points, what to bring."
              className="w-full rounded-xl bg-spark-bg border border-spark-border px-3.5 py-2.5 text-sm text-spark-text outline-none resize-y min-h-[180px] leading-relaxed"
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={save}
              disabled={inFlight || !dirty}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-spark-lime"
              style={{
                color: "var(--spark-on-accent)",
                opacity: inFlight || !dirty ? 0.5 : 1,
              }}
            >
              {inFlight ? "Saving…" : "Save briefing"}
            </button>
            <button
              onClick={saveAsTemplate}
              disabled={savingTemplate || dirty || !hasContent}
              title={
                dirty
                  ? "Save the briefing first, then save it as a template."
                  : "Save this briefing as a reusable template"
              }
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-transparent text-spark-text border border-spark-border"
              style={{
                opacity: savingTemplate || dirty || !hasContent ? 0.5 : 1,
              }}
            >
              {savingTemplate ? "Saving…" : "Save as template"}
            </button>
            {dirty && !inFlight && (
              <span
                className="mono text-[10px] text-spark-meta"
                style={{ letterSpacing: "0.14em" }}
              >
                UNSAVED CHANGES
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {isAdmin ? (
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-spark-border">
              <span className="label-mini">QUICK APPLY SAVED TEMPLATE</span>
              {quickApplyOpen ? (
                <ErrorBoundary fallback={null}>
                  <Suspense
                    fallback={
                      <span
                        className="mono text-[10px] text-spark-meta"
                        style={{ letterSpacing: "0.14em" }}
                      >
                        LOADING TEMPLATES…
                      </span>
                    }
                  >
                    <BriefingTemplatePicker
                      tenantId={tenantId}
                      refreshKey={templatesRefreshKey}
                      applying={applyingTemplate || inFlight}
                      onApply={(tpl) => {
                        applyTemplateToJob(tpl);
                        setQuickApplyOpen(false);
                      }}
                    />
                  </Suspense>
                </ErrorBoundary>
              ) : (
                <button
                  type="button"
                  onClick={() => setQuickApplyOpen(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer bg-transparent text-spark-text border border-spark-border transition hover:bg-spark-surface-2"
                >
                  Choose saved template…
                </button>
              )}
            </div>
          ) : null}
          {appliedOverride?.title || initialTitle ? (
            <p className="font-semibold text-base">
              {appliedOverride?.title ?? initialTitle}
            </p>
          ) : null}
          {appliedOverride?.body || initialBody ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-spark-text">
              {appliedOverride?.body ?? initialBody}
            </p>
          ) : (
            <p className="text-xs italic text-spark-meta">
              {isAdmin
                ? "No briefing yet — click EDIT BRIEFING to write the pre-shift instructions BAs see in the app."
                : "No briefing posted yet."}
            </p>
          )}
          {initialAttachments.length > 0 ? (
            <div className="pt-2 flex flex-wrap gap-2">
              {initialAttachments.map((att) => (
                <a
                  key={att.uuid}
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="chip chip-sm chip-sky no-underline"
                >
                  {att.name} ↗
                </a>
              ))}
            </div>
          ) : null}
        </div>
      )}
      <SparkPromptOverlay
        open={templatePromptOpen}
        kicker="Briefing template"
        title="Name this briefing template"
        description="Reusable pre-shift instructions for future gigs on this account."
        placeholder="e.g. Liquid Death sampling — standard"
        defaultValue={title || ""}
        confirmLabel="Save template"
        busy={savingTemplate}
        onConfirm={confirmSaveBriefingTemplate}
        onCancel={() => setTemplatePromptOpen(false)}
      />
    </div>
  );
};

/** The job node off JobsQuery, as the detail view reads it. */
type JobNode = NonNullable<
  NonNullable<
    NonNullable<JobsQueryType["response"]["jobs"]>["edges"][number]
  >["node"]
>;

const fieldStyle: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  borderRadius: 12,
  padding: "0.65rem 0.85rem",
  color: "var(--spark-text)",
  fontSize: "0.875rem",
  outline: "none",
  width: "100%",
};

/** A saved gig template as the Post Job modal reads it off GigTemplatesQuery. */
type GigTemplate =
  GigTemplatesQueryType["response"]["gigTemplates"][number];

/**
 * "Use a template…" picker for the Post Job modal (#265). Loads the
 * tenant's saved gig templates (lazy, own Suspense boundary) and, on
 * select, hands the chosen template object up so the modal prefills the
 * pay/hours/uniform/visibility fields — the admin can then tweak + post.
 * Mirrors BriefingTemplatePicker.
 */
const GigTemplatePicker: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  onPick: (template: GigTemplate) => void;
}> = ({ tenantId, refreshKey, onPick }) => {
  const data = useLazyLoadQuery<GigTemplatesQueryType>(
    GigTemplatesQuery,
    { tenantId, includeArchived: false },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refreshKey,
    },
  );
  const templates = useMemo(
    () => (data.gigTemplates ?? []).filter((t) => !t.isArchived),
    [data],
  );

  if (templates.length === 0) {
    return (
      <span
        className="mono text-[10px] text-spark-meta"
        style={{ letterSpacing: "0.14em" }}
      >
        NO SAVED TEMPLATES YET
      </span>
    );
  }

  return (
    <select
      onChange={(e) => {
        const t = templates.find((x) => x.uuid === e.target.value);
        if (t) onPick(t);
        e.target.value = "";
      }}
      defaultValue=""
      className="rounded-xl text-xs bg-spark-bg border border-spark-border text-spark-text max-w-[240px] outline-none px-3.5 py-2"
    >
      <option value="">Use a template…</option>
      {templates.map((t) => (
        <option key={t.uuid} value={t.uuid}>
          {t.name}
        </option>
      ))}
    </select>
  );
};

/**
 * One editable row in the Manage templates panel (#265). Holds its own
 * draft of the template's fields; "Save" commits updateGigTemplate and
 * "Archive" commits archiveGigTemplate. Both bump the parent refreshKey
 * (via onChanged) so the picker + list reflect the change.
 */
const GigTemplateRow: React.FC<{
  template: GigTemplate;
  onChanged: () => void;
}> = ({ template, onChanged }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [name, setName] = useState(template.name);
  const [rate, setRate] = useState(
    template.hourlyRate != null ? String(template.hourlyRate) : "",
  );
  const [hours, setHours] = useState(
    template.totalHours != null ? String(template.totalHours) : "",
  );
  const [uniformNotes, setUniformNotes] = useState(template.uniformNotes ?? "");
  const [openToAll, setOpenToAll] = useState(Boolean(template.defaultOpenToAll));
  const [commitUpdate, updating] =
    useMutation<UpdateGigTemplateMutationType>(UpdateGigTemplateMutation);
  const [commitArchive, archiving] =
    useMutation<ArchiveGigTemplateMutationType>(ArchiveGigTemplateMutation);

  const save = () => {
    if (updating) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert("A template name is required.", "warning");
      return;
    }
    commitUpdate({
      variables: {
        input: {
          templateId: template.uuid,
          name: trimmedName,
          hourlyRate: rate.trim() === "" ? null : Number(rate),
          totalHours: hours.trim() === "" ? null : Number(hours),
          uniformNotes: uniformNotes.trim(),
          defaultOpenToAll: openToAll,
        },
      },
      onCompleted: (res) => {
        if (res.updateGigTemplate?.success) {
          showAlert(
            res.updateGigTemplate.message || "Template updated.",
            "success",
          );
          onChanged();
        } else {
          showAlert(
            res.updateGigTemplate?.message ?? "Couldn't update the template.",
            "error",
          );
        }
      },
      onError: (e) => showAlert(`Update failed: ${e.message}`, "error"),
    });
  };

  const [confirmArchive, setConfirmArchive] = useState(false);

  const archive = () => {
    if (archiving) return;
    setConfirmArchive(true);
  };

  const executeArchive = () => {
    setConfirmArchive(false);
    commitArchive({
      variables: { input: { templateId: template.uuid } },
      onCompleted: (res) => {
        if (res.archiveGigTemplate?.success) {
          showAlert(
            res.archiveGigTemplate.message || "Template archived.",
            "success",
          );
          onChanged();
        } else {
          showAlert(
            res.archiveGigTemplate?.message ?? "Couldn't archive the template.",
            "error",
          );
        }
      },
      onError: (e) => showAlert(`Archive failed: ${e.message}`, "error"),
    });
  };

  const busy = updating || archiving;

  return (
    <div className="space-y-2.5 p-3.5 rounded-[14px] border border-spark-border bg-spark-bg">
      <div>
        <label className="label-mini block mb-1">NAME</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={fieldStyle}
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="label-mini block mb-1">HOURLY RATE ($)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder="—"
            style={fieldStyle}
          />
        </div>
        <div>
          <label className="label-mini block mb-1">TOTAL HOURS</label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            placeholder="—"
            style={fieldStyle}
          />
        </div>
      </div>
      <div>
        <label className="label-mini block mb-1">UNIFORM NOTES</label>
        <textarea
          value={uniformNotes}
          onChange={(e) => setUniformNotes(e.target.value)}
          rows={2}
          placeholder="Black tee + black pants, closed-toe shoes."
          style={{ ...fieldStyle, resize: "vertical", minHeight: 52 }}
        />
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={openToAll}
          onChange={(e) => setOpenToAll(e.target.checked)}
          style={{ width: 16, height: 16, accentColor: "var(--spark-lime)" }}
        />
        <span className="text-[12px] text-spark-secondary">
          Open to all BAs by default
        </span>
      </label>
      <div className="flex items-center gap-2">
        <button
          onClick={save}
          disabled={busy}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-spark-lime"
          style={{
            color: "var(--spark-on-accent)",
            opacity: busy ? 0.5 : 1,
          }}
        >
          {updating ? "Saving…" : "Save"}
        </button>
        <button
          onClick={archive}
          disabled={busy}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-transparent text-spark-orange border border-spark-border"
          style={{ opacity: busy ? 0.5 : 1 }}
        >
          {archiving ? "Archiving…" : "Archive"}
        </button>
      </div>
      {confirmArchive ? (
        <SparkConfirm
          tone="danger"
          kicker="Gig template"
          title={`Archive "${template.name}"?`}
          body="It will drop out of the template picker for future jobs."
          confirmLabel="Archive template"
          busy={archiving}
          onConfirm={executeArchive}
          onCancel={() => setConfirmArchive(false)}
        />
      ) : null}
    </div>
  );
};

/**
 * Manage templates panel (#265) — the one net-new surface beyond the
 * briefing pattern. Lists the tenant's gig templates with inline edit
 * (updateGigTemplate) + archive (archiveGigTemplate). Lazy-loaded behind
 * its own Suspense; keyed on refreshKey so it (and the picker) refetch
 * after any change.
 */
const GigTemplateManager: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  onChanged: () => void;
}> = ({ tenantId, refreshKey, onChanged }) => {
  const data = useLazyLoadQuery<GigTemplatesQueryType>(
    GigTemplatesQuery,
    { tenantId, includeArchived: false },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refreshKey,
    },
  );
  const templates = useMemo(
    () => (data.gigTemplates ?? []).filter((t) => !t.isArchived),
    [data],
  );

  if (templates.length === 0) {
    return (
      <p className="text-[12px] text-spark-meta">
        No templates yet. Fill the fields above and hit “Save as template”.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {templates.map((t) => (
        <GigTemplateRow key={t.uuid} template={t} onChanged={onChanged} />
      ))}
    </div>
  );
};

/**
 * "Post job" modal (#headline). Collects the pay/hours + visibility the
 * backend's postJob mutation needs, then sends the job live to BAs
 * (lifecycle_status -> "posted"). Hours/rate pre-fill from the job when
 * available. On success the parent refetches so the header flips to a
 * "● Live to BAs" indicator.
 *
 * Gig templates (#265): admins can prefill the form from a saved tenant
 * template, save the current fields as a new template, and edit/archive
 * existing templates via the Manage panel.
 */
const PostJobModal: React.FC<{
  node: JobNode;
  defaultHours: number | null;
  defaultRate: number | null;
  tenantId: string | null;
  onClose: () => void;
  onPosted: () => void;
}> = ({ node, defaultHours, defaultRate, tenantId, onClose, onPosted }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [totalHours, setTotalHours] = useState(
    defaultHours != null ? String(defaultHours) : "",
  );
  const [hourlyRate, setHourlyRate] = useState(
    defaultRate != null ? String(defaultRate) : "",
  );
  const [uniformNotes, setUniformNotes] = useState("");
  const [openToAll, setOpenToAll] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [commit, posting] = useMutation<PostJobMutationType>(PostJobMutation);
  // Bump to refetch the template picker + manager after a create/edit/archive.
  const [templatesRefreshKey, setTemplatesRefreshKey] = useState(0);
  const [manageOpen, setManageOpen] = useState(false);
  const [commitCreateTemplate, savingTemplate] =
    useMutation<CreateGigTemplateMutationType>(CreateGigTemplateMutation);

  const hoursNum = Number(totalHours);
  const rateNum = Number(hourlyRate);
  const hoursValid = totalHours.trim() !== "" && hoursNum > 0;
  const rateValid = hourlyRate.trim() !== "" && rateNum > 0;
  const valid = hoursValid && rateValid;

  // Prefill the form from a chosen template (#265). defaultOpenToAll maps
  // directly onto the "Open to all BAs now" toggle — no inversion.
  const applyTemplate = (t: GigTemplate) => {
    if (t.totalHours != null) setTotalHours(String(t.totalHours));
    if (t.hourlyRate != null) setHourlyRate(String(t.hourlyRate));
    setUniformNotes(t.uniformNotes ?? "");
    setOpenToAll(Boolean(t.defaultOpenToAll));
    showAlert("Template loaded — edit as needed, then post.", "success");
  };

  // Save the CURRENT modal fields as a new tenant template (#265). Seeds
  // createGigTemplate (NOT saveJobPostAsGigTemplate) because the values are
  // in local state and the job isn't posted yet.
  const [gigTemplatePromptOpen, setGigTemplatePromptOpen] = useState(false);

  const saveAsTemplate = () => {
    if (savingTemplate) return;
    setGigTemplatePromptOpen(true);
  };

  const confirmSaveGigTemplate = (trimmed: string) => {
    if (!trimmed) {
      showAlert("A template name is required.", "warning");
      return;
    }
    commitCreateTemplate({
      variables: {
        input: {
          tenantId,
          name: trimmed,
          hourlyRate: rateValid ? rateNum : null,
          totalHours: hoursValid ? hoursNum : null,
          uniformNotes: uniformNotes.trim(),
          defaultOpenToAll: openToAll,
        },
      },
      onCompleted: (res) => {
        setGigTemplatePromptOpen(false);
        if (res.createGigTemplate?.success) {
          showAlert(
            res.createGigTemplate.message || `Saved “${trimmed}” as a template.`,
            "success",
          );
          // Refresh the picker + manager so the new template is selectable.
          setTemplatesRefreshKey((k) => k + 1);
        } else {
          showAlert(
            res.createGigTemplate?.message ?? "Couldn't save the template.",
            "error",
          );
        }
      },
      onError: (e) => showAlert(`Save template failed: ${e.message}`, "error"),
    });
  };

  const submit = () => {
    setAttempted(true);
    if (!valid || posting) return;
    commit({
      variables: {
        input: {
          id: node.id,
          totalHours: hoursNum,
          hourlyRate: rateNum,
          uniformNotes: uniformNotes.trim() || null,
          openToAll,
        },
      },
      onCompleted: (res) => {
        if (res.postJob?.success) {
          showAlert(res.postJob.message || "Job is live to BAs.", "success");
          onPosted();
          onClose();
        } else {
          showAlert(res.postJob?.message ?? "Couldn't post the job.", "error");
        }
      },
      onError: (e) => showAlert(`Post failed: ${e.message}`, "error"),
    });
  };

  return (
    <>
      <SparkOverlay
        onClose={onClose}
        saving={posting || savingTemplate}
        size="md"
        label="Post job"
      >
        <div className="max-h-[82vh] overflow-y-auto">
          <div className="pb-4 border-b border-spark-border">
          <p
            className="mono text-[10px] mb-1 text-spark-lime"
            style={{ letterSpacing: "0.18em" }}
          >
            POST JOB
          </p>
          <h2 className="display text-xl font-bold">Send this job live to BAs.</h2>
          <p className="text-[12px] mt-1.5 text-spark-meta">
            {node.jobTitle?.name ?? "Brand Ambassador"} ·{" "}
            {node.event?.name ?? node.name}. BAs see it on the job board once
            posted.
          </p>
        </div>

        <div className="p-5 space-y-4">
          {/* Gig templates (#265) — prefill / save / manage. */}
          <div
            className="space-y-3 p-3.5 rounded-[14px] border border-spark-border"
            style={{ background: "rgba(var(--spark-ink-rgb),0.02)" }}
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="label-mini block">START FROM A TEMPLATE</label>
              <div className="flex items-center gap-3">
                <ErrorBoundary fallback={null}>
                  <Suspense
                    fallback={
                      <span
                        className="mono text-[10px] text-spark-meta"
                        style={{ letterSpacing: "0.14em" }}
                      >
                        LOADING TEMPLATES…
                      </span>
                    }
                  >
                    <GigTemplatePicker
                      tenantId={tenantId}
                      refreshKey={templatesRefreshKey}
                      onPick={applyTemplate}
                    />
                  </Suspense>
                </ErrorBoundary>
                <button
                  type="button"
                  onClick={() => setManageOpen((v) => !v)}
                  className={`mono text-[10px] whitespace-nowrap ${
                    manageOpen ? "text-spark-orange" : "text-spark-lime"
                  }`}
                  style={{ letterSpacing: "0.14em" }}
                >
                  {manageOpen ? "× CLOSE" : "⚙ MANAGE"}
                </button>
              </div>
            </div>
            {manageOpen ? (
              <ErrorBoundary fallback={null}>
                <Suspense
                  fallback={
                    <span
                      className="mono text-[10px] text-spark-meta"
                      style={{ letterSpacing: "0.14em" }}
                    >
                      LOADING…
                    </span>
                  }
                >
                  <GigTemplateManager
                    tenantId={tenantId}
                    refreshKey={templatesRefreshKey}
                    onChanged={() => setTemplatesRefreshKey((k) => k + 1)}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-mini block mb-1.5">TOTAL HOURS *</label>
              <input
                autoFocus
                type="number"
                min="0"
                step="0.5"
                value={totalHours}
                onChange={(e) => setTotalHours(e.target.value)}
                placeholder="6"
                style={{
                  ...fieldStyle,
                  border: `1px solid ${
                    attempted && !hoursValid
                      ? "var(--spark-orange, #ef5a2a)"
                      : "var(--spark-border)"
                  }`,
                }}
              />
            </div>
            <div>
              <label className="label-mini block mb-1.5">HOURLY RATE ($) *</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                placeholder="28"
                style={{
                  ...fieldStyle,
                  border: `1px solid ${
                    attempted && !rateValid
                      ? "var(--spark-orange, #ef5a2a)"
                      : "var(--spark-border)"
                  }`,
                }}
              />
            </div>
          </div>
          {attempted && !valid && (
            <p
              className="text-[11px]"
              style={{ color: "var(--spark-orange, #ef5a2a)" }}
            >
              Enter hours and an hourly rate greater than 0.
            </p>
          )}

          <div>
            <label className="label-mini block mb-1.5">UNIFORM NOTES</label>
            <textarea
              value={uniformNotes}
              onChange={(e) => setUniformNotes(e.target.value)}
              rows={3}
              placeholder="Black tee + black pants, closed-toe shoes."
              style={{ ...fieldStyle, resize: "vertical", minHeight: 72 }}
            />
          </div>

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span>
              <span className="text-sm font-semibold block">
                Open to all BAs now
              </span>
              <span
                className="text-[11px]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Off = favorites get first look before it opens up.
              </span>
            </span>
            <input
              type="checkbox"
              checked={openToAll}
              onChange={(e) => setOpenToAll(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: "var(--spark-lime)" }}
            />
          </label>
        </div>

        <div className="p-4 flex items-center justify-between gap-2 flex-wrap border-t border-spark-border">
          <button
            onClick={saveAsTemplate}
            disabled={posting || savingTemplate}
            title="Save the current fields as a reusable gig template"
            className="px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 bg-transparent text-spark-text border border-spark-border whitespace-nowrap"
          >
            {savingTemplate ? "Saving…" : "Save as template"}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={posting}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 bg-transparent text-spark-text border border-spark-border"
            >
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={posting || !valid}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 bg-spark-lime"
              style={{
                color: "var(--spark-on-accent)",
                boxShadow:
                  valid && !posting ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)" : "none",
              }}
            >
              {posting ? "Posting…" : "Post job"}
            </button>
          </div>
        </div>
        </div>
      </SparkOverlay>
      <SparkPromptOverlay
        open={gigTemplatePromptOpen}
        kicker="Gig template"
        title="Name this gig template"
        description="Saves hours, hourly rate, uniform notes, and visibility for 1-click reuse."
        placeholder="e.g. LD sampling — 6h @ $28"
        defaultValue={node.jobTitle?.name ?? ""}
        confirmLabel="Save template"
        busy={savingTemplate}
        onConfirm={confirmSaveGigTemplate}
        onCancel={() => setGigTemplatePromptOpen(false)}
      />
    </>
  );
};

// A Job startDate/endDate is an ISO-ish string; trim to what a
// datetime-local input expects ("YYYY-MM-DDTHH:mm") and back.
const toLocalInput = (raw: string | null | undefined): string => {
  if (!raw) return "";
  // Already looks like a local datetime — just clip seconds/zone.
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (m) return `${m[1]}T${m[2]}`;
  const dm = raw.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dm) return `${dm[1]}T00:00`;
  const d = new Date(raw);
  if (!isNaN(d.getTime())) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return "";
};
const fromLocalInput = (v: string): string | null => {
  const t = v.trim();
  if (!t) return null;
  // Send seconds so the backend gets a full ISO-local datetime.
  return t.length === 16 ? `${t}:00` : t;
};

/**
 * Focused "Edit job" modal (#edit). Edits the job's core fields —
 * name, start/end datetime, hourly rate, total hours, location, and
 * description — via updateJob (read-modify-write: every other required
 * UpdateJobInput field is echoed from the current job).
 */
const EditJobModal: React.FC<{
  node: JobNode;
  defaultHours: number | null;
  defaultRate: number | null;
  onClose: () => void;
  onSaved?: (savedPay?: { hourlyRate: number | null; totalHours: number | null }) => void;
}> = ({ node, defaultHours, defaultRate, onClose, onSaved }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [name, setName] = useState(node.name ?? "");
  const [startDate, setStartDate] = useState(toLocalInput(node.startDate));
  const [endDate, setEndDate] = useState(toLocalInput(node.endDate));
  const [address, setAddress] = useState(node.address ?? "");
  const [description, setDescription] = useState(node.description ?? "");
  const [totalHours, setTotalHours] = useState(
    defaultHours != null ? String(defaultHours) : "",
  );
  const [hourlyRate, setHourlyRate] = useState(
    defaultRate != null ? String(defaultRate) : "",
  );
  const [attempted, setAttempted] = useState(false);
  const [commit, saving] = useMutation<UpdateJobMutationType>(UpdateJobMutation);

  const nameValid = name.trim().length > 0;
  const addressValid = address.trim().length > 0;
  const parsedHourlyRate = parseOptionalNonNegativeNumber(hourlyRate);
  const parsedTotalHours = parseOptionalNonNegativeNumber(totalHours);
  const rateValid = hourlyRate.trim() === "" || parsedHourlyRate !== null;
  const hoursValid = totalHours.trim() === "" || parsedTotalHours !== null;
  const valid = nameValid && addressValid && rateValid && hoursValid;

  const submit = () => {
    setAttempted(true);
    if (!valid || saving) return;
    commit({
      variables: {
        input: {
          // Echo the existing required fields (read-modify-write).
          id: node.id,
          tenantId: node.tenantId,
          name: name.trim(),
          description: description,
          code: node.code ?? "",
          address: address.trim(),
          startDate: fromLocalInput(startDate),
          endDate: fromLocalInput(endDate),
          coordinates: node.coordinates ? [...node.coordinates] : null,
          jobTitleId: node.jobTitle.id,
          otherTitleId: node.otherTitle?.id ?? null,
          eventId: node.event.id,
          rateId: node.rate?.id ?? null,
          hourlyRate: parsedHourlyRate,
          totalHours: parsedTotalHours,
          public: node.public,
          closed: node.closed,
          national: node.national,
          ongoing: node.ongoing,
        },
      },
      onCompleted: (res) => {
        if (res.updateJob?.success) {
          showAlert(res.updateJob.message || "Job updated.", "success");
          onSaved?.({
            hourlyRate: parsedHourlyRate,
            totalHours: parsedTotalHours,
          });
          onClose();
        } else {
          showAlert(res.updateJob?.message ?? "Couldn't update the job.", "error");
        }
      },
      onError: (e) => showAlert(`Update failed: ${e.message}`, "error"),
    });
  };

  return (
    <SparkOverlay
      onClose={onClose}
      saving={saving}
      size="lg"
      label="Edit job"
    >
      <div className="max-h-[82vh] overflow-y-auto">
        <div className="pb-4 border-b border-spark-border">
          <p
            className="mono text-[10px] mb-1 text-spark-meta"
            style={{ letterSpacing: "0.18em" }}
          >
            EDIT JOB
          </p>
          <h2 className="display text-xl font-bold">Edit the core details.</h2>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="label-mini block mb-1.5">TITLE / NAME *</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Liquid Death @ Whole Foods — Sampling"
              style={{
                ...fieldStyle,
                border: `1px solid ${
                  attempted && !nameValid
                    ? "var(--spark-orange, #ef5a2a)"
                    : "var(--spark-border)"
                }`,
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-mini block mb-1.5">START</label>
              <input
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div>
              <label className="label-mini block mb-1.5">END</label>
              <input
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                style={fieldStyle}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-mini block mb-1.5">HOURLY RATE ($)</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                placeholder="28"
                style={fieldStyle}
              />
            </div>
            <div>
              <label className="label-mini block mb-1.5">TOTAL HOURS</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={totalHours}
                onChange={(e) => setTotalHours(e.target.value)}
                placeholder="6"
                style={fieldStyle}
              />
            </div>
          </div>

          <div>
            <label className="label-mini block mb-1.5">LOCATION / ADDRESS *</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="525 N Lamar Blvd, Austin, TX"
              style={{
                ...fieldStyle,
                border: `1px solid ${
                  attempted && !addressValid
                    ? "var(--spark-orange, #ef5a2a)"
                    : "var(--spark-border)"
                }`,
              }}
            />
          </div>

          <div>
            <label className="label-mini block mb-1.5">DESCRIPTION</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              placeholder="High-energy, sales-focused Brand Ambassador. Pour 6oz samples, photo upload hourly."
              style={{ ...fieldStyle, resize: "vertical", minHeight: 110 }}
            />
          </div>

          {attempted && !valid && (
            <p
              className="text-[11px]"
              style={{ color: "var(--spark-orange, #ef5a2a)" }}
            >
              {!nameValid || !addressValid
                ? "Title and location are required."
                : "Hourly rate and total hours must be 0 or greater."}
            </p>
          )}
        </div>

        <div className="p-4 flex items-center justify-end gap-2 border-t border-spark-border">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 bg-transparent text-spark-text border border-spark-border"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving || !valid}
            className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 bg-spark-lime"
            style={{
              color: "var(--spark-on-accent)",
              boxShadow:
                valid && !saving ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)" : "none",
            }}
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </SparkOverlay>
  );
};

function findCachedJobId(
  environment: IEnvironment,
  uuid: string,
): string | null {
  if (!uuid) return null;
  try {
    const source = environment.getStore().getSource();
    for (const recordId of source.getRecordIDs()) {
      const rec = source.get(recordId);
      if (
        rec &&
        rec.__typename === "Job" &&
        String(rec.uuid ?? "") === uuid &&
        typeof rec.id === "string"
      ) {
        return rec.id;
      }
    }
  } catch {
    // Fall back to hydrating jobs first when Relay store inspection is unavailable.
  }
  return null;
}

const JobDetailSkeleton: React.FC = () => (
  <div
    className="space-y-6 max-w-7xl"
    aria-busy="true"
    aria-label="Loading job detail"
  >
    <div className="skeleton-block h-4 w-28 rounded" />
    <div className="spark-card p-6 space-y-5">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-start gap-4">
          <div className="skeleton-block w-14 h-14 rounded-2xl shrink-0" />
          <div className="space-y-2">
            <div className="skeleton-block h-4 w-36 rounded" />
            <div className="skeleton-block h-8 w-64 rounded" />
            <div className="skeleton-block h-4 w-80 rounded" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-9 w-24 rounded-xl" />
          <div className="skeleton-block h-9 w-28 rounded-xl" />
        </div>
      </div>
      <div className="pt-5 border-t border-spark-border grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="skeleton-block h-3 w-16 rounded" />
            <div className="skeleton-block h-5 w-24 rounded" />
          </div>
        ))}
      </div>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(340px,1.1fr)] gap-5 items-start">
      <div className="spark-card p-6 space-y-3">
        <div className="skeleton-block h-5 w-32 rounded" />
        <div className="skeleton-block h-4 w-full rounded" />
        <div className="skeleton-block h-4 w-5/6 rounded" />
        <div className="skeleton-block h-4 w-2/3 rounded" />
      </div>
      <div className="spark-card p-6 space-y-3">
        <div className="skeleton-block h-5 w-28 rounded" />
        <div className="skeleton-block h-8 w-64 rounded-lg" />
        <div className="skeleton-block h-16 w-full rounded-xl" />
        <div className="skeleton-block h-16 w-full rounded-xl" />
      </div>
    </div>
  </div>
);

/**
 * Single composite GraphQL hydrator for `/job/view/:uuid`. Hydrates `jobs`
 * (and, whenever the job global ID is already cached in Relay's store or after
 * the initial load, `jobApplications` + `invitedGroupsByJob` + `ambassadorGroups`)
 * in one POST so child panels read synchronously via `store-or-network`.
 */
const JobDetailOverviewHydrator: React.FC<{
  uuid: string;
  tenantId: string | null;
  isAdmin: boolean;
  refetchKey: number;
  children: ReactNode;
}> = ({ uuid, tenantId, isAdmin, refetchKey, children }) => {
  const environment = useRelayEnvironment();
  const cachedJobId = findCachedJobId(environment, uuid);
  const variables = useMemo(
    () =>
      ({
        first: 500,
        filters: tenantId ? { tenantId } : null,
        tenantId,
        jobId: cachedJobId ?? (uuid || "0"),
        jobUuid: uuid || null,
        includeJobs: true,
        includeJobScoped: Boolean(cachedJobId),
        includeAdminPools: Boolean(cachedJobId) && isAdmin,
      }) as JobDetailOverviewQueryType["variables"],
    [tenantId, cachedJobId, uuid, isAdmin],
  );

  useLazyLoadQuery<JobDetailOverviewQueryType>(
    JobDetailOverviewQuery,
    variables,
    {
      fetchPolicy: refetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refetchKey,
    },
  );

  return <>{children}</>;
};

/**
 * Secondary composite hydrator for job-scoped slices (`jobApplications` +
 * `invitedGroupsByJob` + `ambassadorGroups`) once `node.id` is resolved.
 * On warm navigations or refetches this hits the Relay store synchronously (0 POSTs);
 * on cold direct URL reloads it batches applicants + talent pools into 1 POST
 * without re-fetching `jobs`.
 */
const JobScopedOverviewHydrator: React.FC<{
  jobId: string;
  jobUuid: string;
  tenantId: string | null;
  isAdmin: boolean;
  refetchKey: number;
  children: ReactNode;
}> = ({ jobId, jobUuid, tenantId, isAdmin, refetchKey, children }) => {
  const variables = useMemo(
    () =>
      ({
        first: 500,
        filters: tenantId ? { tenantId } : null,
        tenantId,
        jobId,
        jobUuid,
        includeJobs: false,
        includeJobScoped: true,
        includeAdminPools: isAdmin,
      }) as JobDetailOverviewQueryType["variables"],
    [tenantId, jobId, jobUuid, isAdmin],
  );

  useLazyLoadQuery<JobDetailOverviewQueryType>(
    JobDetailOverviewQuery,
    variables,
    {
      fetchPolicy: "store-or-network",
      fetchKey: refetchKey,
    },
  );

  return <>{children}</>;
};

/**
 * Deferred Academy training catalog list — mounts ONLY when the user expands
 * the Brand training library panel so cold `/job/view/:uuid` loads skip the
 * `AcademyModulesAdminQuery` round-trip.
 */
const BrandTrainingLibraryList: React.FC<{
  tenantId: string | null;
}> = ({ tenantId }) => {
  const navigate = useNavigate();
  const academyData = useLazyLoadQuery<AcademyModulesAdminQueryType>(
    AcademyModulesAdminQuery,
    { filters: tenantId ? { tenantId } : {} },
    { fetchPolicy: "store-or-network" },
  );
  const publishedModules = useMemo<AcademyModuleRow[]>(
    () =>
      (academyData.academyModulesAdmin ?? [])
        .filter((m): m is NonNullable<typeof m> => Boolean(m) && Boolean(m.published))
        .map((m) => ({
          uuid: String(m.uuid),
          title: m.title,
          kind: m.kind,
          body: m.body,
          published: m.published,
        })),
    [academyData],
  );

  if (publishedModules.length === 0) {
    return (
      <p className="text-xs text-spark-meta">
        No published Academy modules yet for this workspace.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {publishedModules.slice(0, 6).map((m) => {
        const color = kindColor(m.kind);
        return (
          <div
            key={m.uuid}
            className="flex items-center gap-3 p-3 rounded-xl transition border border-spark-border"
            style={{ background: "rgba(var(--spark-ink-rgb),0.025)" }}
          >
            <span
              className="mono text-[10px] w-20 shrink-0"
              style={{ letterSpacing: "0.14em", color }}
            >
              {kindLabel(m.kind).split(" ")[0].toUpperCase()}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{m.title}</p>
              <p
                className="mono text-[10px] truncate text-spark-meta"
                style={{ letterSpacing: "0.14em" }}
              >
                ~{readMinutes(m.body)} MIN READ
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/academy/${m.uuid}`)}
              className="mono text-[10px] cursor-pointer shrink-0 text-spark-lime"
              style={{ letterSpacing: "0.14em" }}
            >
              READ →
            </button>
          </div>
        );
      })}
    </div>
  );
};

const JobDetailLoader: React.FC<{
  uuid: string;
  refetchKey: number;
  onMutated: () => void;
}> = ({ uuid, refetchKey, onMutated }) => {
  const navigate = useNavigate();
  const environment = useRelayEnvironment();
  const { tenantId, tenantSlug } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const [showPost, setShowPost] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const [savedPay, setSavedPay] = useState<{
    hourlyRate: number | null;
    totalHours: number | null;
  }>({ hourlyRate: null, totalHours: null });
  const [fallbackCopyUrl, setFallbackCopyUrl] = useState<string | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [dupDate, setDupDate] = useState("");
  const showAlert = useAlertStore((s) => s.showAlert);
  // Duplicate clones the underlying request (one copy) via the same
  // bulkCloneRequest the Master Tracker uses; the admin picks the new date.
  const [commitClone, cloning] =
    useMutation<BulkCloneRequestMutationType>(BulkCloneRequestMutation);

  useEscapeClose(dupOpen, () => setDupOpen(false), {
    priority: LAYER_PRIORITY.MENU,
    saving: cloning,
  });

  const handleJobMutated = useCallback(() => {
    void refreshSidebarCounts(environment, tenantId);
    onMutated();
  }, [environment, tenantId, onMutated]);

  const data = useLazyLoadQuery<JobsQueryType>(
    JobsQuery,
    { first: 500, filters: tenantId ? { tenantId } : null },
    {
      fetchPolicy: "store-or-network",
      fetchKey: refetchKey,
    },
  );

  const node = data?.jobs?.edges?.map((e) => e?.node)?.find(
    (n) => n && String(n.uuid) === uuid,
  );

  if (!node) {
    return (
      <div className="spark-card p-8 text-center text-sm text-spark-meta">
        Job not found.
      </div>
    );
  }

  const status: "open" | "filling" | "confirmed" = node.closed
    ? "confirmed"
    : node.ongoing
      ? "filling"
      : "open";
  const urgent = !node.closed && !node.ongoing;
  const dateLabel = fmtDate(node.startDate);
  const startTime = fmtTimeRange(node.startDate, node.endDate);
  const code = `JOB-${(node.code ?? String(node.id)).toString().slice(-4).toUpperCase()}`;

  // Copy a shareable link to this job to the clipboard. This is the admin
  // job page (teammates/RMMs can open it); BAs see posted jobs in the app.
  const shareJobLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showAlert("Job link copied to clipboard.", "success");
    } catch {
      // Clipboard blocked (e.g. insecure context) — fall back to a Studio overlay.
      setFallbackCopyUrl(url);
    }
  };

  // Duplicate this gig: clone the underlying request to a new date the admin
  // picks. The copy lands as a fresh request/event/job the admin can tweak.
  const sourceRequestId = node.event?.request?.id ?? null;
  const duplicate = () => {
    if (cloning) return;
    if (!sourceRequestId) {
      showAlert(
        "This job isn't linked to a request, so it can't be duplicated automatically. Use Create Request instead.",
        "error",
      );
      return;
    }
    const sourceDate = (node.startDate ?? "").slice(0, 10);
    setDupDate(sourceDate || new Date().toISOString().slice(0, 10));
    setDupOpen(true);
  };
  const confirmDuplicate = () => {
    if (cloning || !sourceRequestId) return;
    const dateIso = dupDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
      showAlert("Pick a date for the copy.", "warning");
      return;
    }
    setDupOpen(false);
    commitClone({
      variables: {
        input: {
          sourceRequestId,
          copies: [{ dateIso, address: node.address ?? undefined }],
        },
      },
      onCompleted: (res) => {
        if (res.bulkCloneRequest?.success) {
          showAlert(
            res.bulkCloneRequest.message ||
              "Gig duplicated — find the copy on the Jobs list.",
            "success",
          );
          navigate("/jobs");
        } else {
          showAlert(
            res.bulkCloneRequest?.message ?? "Couldn't duplicate the gig.",
            "error",
          );
        }
      },
      onError: (e) => {
        console.error("Duplicate gig failed", e);
        showAlert("Couldn't duplicate the gig. Please try again.", "error");
      },
    });
  };

  // A job is live to BAs exactly when lifecycle_status == "posted" — that's
  // what the BA job board filters on (NOT the `public` flag).
  const isLive = node.lifecycleStatus === "posted";
  const defaultHours: number | null = savedPay.totalHours;
  const defaultRate: number | null = savedPay.hourlyRate;
  const paySummary = [
    defaultRate != null ? `$${defaultRate}/hr` : "",
    defaultHours != null ? `${defaultHours}h` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const shiftRequirements = resolveShiftRequirements([
    tenantSlug,
    node.name,
    node.event?.name,
    node.jobTitle?.name,
    node.description,
    node.briefing?.title,
    node.briefing?.body,
  ]);

  return (
    <div className="space-y-6 max-w-7xl">
      <button
        onClick={() => navigate("/jobs")}
        className="mono text-[11px] transition text-spark-meta"
        style={{ letterSpacing: "0.14em" }}
      >
        ← BACK TO JOBS
      </button>

      {/* Title card */}
      <div className="spark-card p-6">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="flex items-start gap-4">
            <span
              className="spark-avatar"
              style={{ width: 56, height: 56, fontSize: "1.05rem", borderRadius: 16 }}
            >
              ◐
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span
                  className="mono text-[10px] text-spark-lime"
                  style={{ letterSpacing: "0.18em" }}
                >
                  {code}
                </span>
                <span
                  className={`chip ${status === "open" ? "chip-orange" : "chip-lime"}`}
                >
                  {status.toUpperCase()}
                </span>
                {urgent && (
                  <span className="chip chip-orange">URGENT</span>
                )}
              </div>
              <h1
                className="display text-3xl font-bold"
                style={{ letterSpacing: "-0.03em" }}
              >
                {node.jobTitle?.name ?? "Brand Ambassador"}
              </h1>
              <p className="mt-1 text-spark-secondary">
                {node.event?.name ?? node.name ?? "—"}
                {node.address ? ` · ${node.address}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && !isLive && (
              <button
                onClick={() => setShowPost(true)}
                title="Send this job live so BAs see it on the job board"
                className="px-4 py-2 rounded-xl text-sm font-semibold transition bg-spark-lime"
                style={{ color: "var(--spark-on-accent)" }}
              >
                Post job
              </button>
            )}
            {isLive && (
              <span
                className="px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 text-spark-lime"
                title="This job is live to BAs on the job board"
                style={{
                  background: "rgba(var(--spark-accent-rgb),0.12)",
                  border: "1px solid rgba(var(--spark-accent-rgb),0.35)",
                }}
              >
                <span style={{ fontSize: "0.7rem" }}>●</span> Live to BAs
                {node.postedAt ? (
                  <span className="text-spark-meta">
                    · {fmtDate(node.postedAt)}
                  </span>
                ) : null}
              </span>
            )}
            <button
              onClick={() => setShowEdit(true)}
              className="px-4 py-2 rounded-xl text-sm font-semibold transition bg-transparent text-spark-text border border-spark-border"
            >
              ✎ Edit
            </button>
            <button
              onClick={duplicate}
              disabled={cloning}
              title="Duplicate this gig to a new date"
              className="px-4 py-2 rounded-xl text-sm font-semibold transition disabled:opacity-50 bg-transparent text-spark-text border border-spark-border"
            >
              {cloning ? "Duplicating…" : "⎘ Duplicate"}
            </button>
            {dupOpen && (
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-spark-border">
                <label className="text-sm" htmlFor="job-dup-date">
                  Copy to
                </label>
                <input
                  id="job-dup-date"
                  type="date"
                  value={dupDate}
                  onChange={(e) => setDupDate(e.target.value)}
                  autoFocus
                  className="text-sm rounded-lg px-2 py-1 bg-transparent text-spark-text border border-spark-border"
                  style={{ colorScheme: inputColorScheme() }}
                />
                <button
                  type="button"
                  onClick={confirmDuplicate}
                  disabled={cloning || !dupDate}
                  className="px-3 py-1 rounded-lg text-sm font-semibold disabled:opacity-50 bg-spark-lime"
                  style={{ color: "var(--spark-on-accent)" }}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => setDupOpen(false)}
                  className="text-sm underline text-spark-secondary"
                >
                  Cancel
                </button>
              </span>
            )}
            <button
              onClick={shareJobLink}
              title="Copy a link to this job"
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-spark-lime"
              style={{ color: "var(--spark-on-accent)" }}
            >
              ⤴ Share job link
            </button>
          </div>
        </div>
        <div className="mt-5 pt-5 grid grid-cols-2 lg:grid-cols-5 gap-4 border-t border-spark-border">
          <div>
            <p className="label-mini">DATE</p>
            <p className="font-bold mt-1">{dateLabel}</p>
          </div>
          <div>
            <p className="label-mini">TIME</p>
            <p className="font-bold mt-1">{startTime}</p>
          </div>
          <div>
            <p className="label-mini">PAY</p>
            <p className="font-bold mt-1 tab-num text-spark-lime">
              {paySummary || "—"}
            </p>
          </div>
          <div>
            <p className="label-mini">SLOTS</p>
            <p className="font-bold mt-1">—</p>
          </div>
          <div>
            <p className="label-mini">APPLICANTS</p>
            <button
              onClick={() =>
                document
                  .getElementById("job-applicants")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="font-bold mt-1 text-left text-spark-lime bg-transparent border-0 p-0 cursor-pointer"
            >
              See list →
            </button>
          </div>
        </div>
      </div>

      {/* Walk-up / web check-in access — generate the per-event code + a
          no-login /checkin link an admin hands to whoever works the event
          (clock in/out + file the recap in a browser). Same panel as the
          Request view; surfaced here so it's one click from the job. */}
      {isAdmin && node.event?.uuid ? (
        <WalkupCodePanel eventUuid={String(node.event.uuid)} />
      ) : null}

      {/* BA Briefing — real backend-backed pre-shift briefing (#191) */}
      <BABriefingCard
        jobId={node.id}
        initialTitle={node.briefing?.title ?? ""}
        initialBody={node.briefing?.body ?? ""}
        initialAttachments={node.briefing?.attachments ?? []}
        isAdmin={isAdmin}
        tenantId={tenantId ?? null}
      />

      {/* Published Academy training modules (deferred until expanded) */}
      {(() => {
        const active = trainingOpen;
        return (
          <div className="spark-card p-6 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="display font-bold">Brand training library</h3>
                <p className="text-xs mt-0.5 text-spark-meta">
                  Published Academy modules for this workspace. Put shift-specific notes in the Pre-shift briefing above so teammates and ambassadors see them.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-pressed={active}
                  aria-expanded={active}
                  onClick={() => setTrainingOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer bg-transparent text-spark-text border border-spark-border transition hover:bg-spark-surface-2"
                >
                  {active ? "Hide training library" : "Show training library"}
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate("/academy")}
                    className="mono text-[10px] cursor-pointer text-spark-lime"
                    style={{ letterSpacing: "0.14em" }}
                  >
                    MANAGE ACADEMY →
                  </button>
                )}
              </div>
            </div>
            {active ? (
              <ErrorBoundary fallback={null}>
                <Suspense
                  fallback={
                    <div className="space-y-2" aria-busy="true">
                      <div className="skeleton-block h-12 w-full rounded-xl" />
                      <div className="skeleton-block h-12 w-full rounded-xl" />
                    </div>
                  }
                >
                  <BrandTrainingLibraryList tenantId={tenantId ?? null} />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </div>
        );
      })()}

      {/* Responsive two-col: Role overview | Applicants */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(340px,1.1fr)] gap-5 items-start">
        <div className="spark-card p-6 min-w-0">
          <h3 className="font-bold mb-3">Role overview</h3>
          {node.description?.trim() ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-spark-secondary">
              {node.description}
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-spark-meta">
              No role overview added yet. Click Edit to add shift responsibilities and brand notes.
            </p>
          )}
          <h4 className="font-semibold text-sm mt-5 mb-2">Shift credentials &amp; expectations</h4>
          <ul className="text-sm space-y-1.5 list-disc list-inside text-spark-secondary">
            {shiftRequirements.map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>
        </div>

        {(() => {
          const rightCol = (
            <div id="job-applicants" className="min-w-0" style={{ scrollMarginTop: 24 }}>
              {isAdmin ? (
                <ErrorBoundary fallback={null}>
                  <Suspense fallback={null}>
                    <InviteTalentPoolCard
                      jobId={node.id}
                      jobUuid={String(node.uuid)}
                      tenantId={tenantId ?? null}
                    />
                  </Suspense>
                </ErrorBoundary>
              ) : null}
              <ApplicantsCard
                jobId={node.id}
                jobUuid={String(node.uuid)}
                eventId={node.event?.id ? String(node.event.id) : null}
                tenantId={tenantId ?? null}
                isAdmin={isAdmin}
                jobFilled={status === "confirmed"}
                refetchKey={refetchKey}
                onMutated={handleJobMutated}
              />
            </div>
          );
          return (
            <ErrorBoundary fallback={rightCol}>
              <Suspense
                fallback={
                  <div className="spark-card p-6 space-y-3 min-w-0" aria-busy="true">
                    <div className="skeleton-block h-5 w-28 rounded" />
                    <div className="skeleton-block h-8 w-56 rounded-lg" />
                    <div className="skeleton-block h-16 w-full rounded-xl" />
                  </div>
                }
              >
                <JobScopedOverviewHydrator
                  jobId={node.id}
                  jobUuid={String(node.uuid)}
                  tenantId={tenantId ?? null}
                  isAdmin={isAdmin}
                  refetchKey={refetchKey}
                >
                  {rightCol}
                </JobScopedOverviewHydrator>
              </Suspense>
            </ErrorBoundary>
          );
        })()}
      </div>

      {isAdmin && showPost && (
        <PostJobModal
          node={node}
          defaultHours={defaultHours}
          defaultRate={defaultRate}
          tenantId={tenantId ?? null}
          onClose={() => setShowPost(false)}
          onPosted={handleJobMutated}
        />
      )}
      {isAdmin && showEdit && (
        <EditJobModal
          node={node}
          defaultHours={defaultHours}
          defaultRate={defaultRate}
          onClose={() => setShowEdit(false)}
          onSaved={(pay) => {
            if (pay) setSavedPay(pay);
            handleJobMutated();
          }}
        />
      )}
      <SparkPromptOverlay
        open={fallbackCopyUrl !== null}
        kicker="Share link"
        title="Copy this job link"
        description="Press ⌘C / Ctrl+C to copy the link below."
        defaultValue={fallbackCopyUrl ?? ""}
        confirmLabel="Done"
        cancelLabel="Close"
        onConfirm={() => setFallbackCopyUrl(null)}
        onCancel={() => setFallbackCopyUrl(null)}
      />
    </div>
  );
};

export default function SparkJobDetail() {
  const { uuid } = useParams<{ uuid: string }>();
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const [refetchKey, setRefetchKey] = useState(0);
  const handleMutated = useCallback(() => setRefetchKey((k) => k + 1), []);
  const detailContent = (
    <Suspense fallback={<JobDetailSkeleton />}>
      <JobDetailLoader
        uuid={uuid ?? ""}
        refetchKey={refetchKey}
        onMutated={handleMutated}
      />
    </Suspense>
  );
  return (
    <Layout>
      <ErrorBoundary
        key={`${uuid ?? ""}:${tenantId ?? ""}`}
        fallback={detailContent}
      >
        <Suspense fallback={<JobDetailSkeleton />}>
          <JobDetailOverviewHydrator
            uuid={uuid ?? ""}
            tenantId={tenantId ?? null}
            isAdmin={isAdmin}
            refetchKey={refetchKey}
          >
            {detailContent}
          </JobDetailOverviewHydrator>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
