import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ActivityLogsQuery } from "@/api/queries/ActivityLogsQuery";
import type { ActivityLogsQuery as ActivityLogsQueryType } from "@api/queries/__generated__/ActivityLogsQuery.graphql";
import { Check, Copy, ExternalLink, Link2, Trash2 } from "lucide-react";
import { LeafTabs } from "@/motion/LeafTabs";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import {
  checkinUrl,
  clientOrigin,
  providerSubmitUrl,
  workspaceSharePublicUrl,
} from "@/utils/publicHosts";
import { workspaceRoleLabel } from "./pilotHelpers";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import { PilotQueriesWorkspaceOverviewQuery } from "@/api/queries/PilotQueriesWorkspaceOverviewQuery";
import {
  PilotMutationsAssignWorkMutation,
  PilotMutationsCreateWorkspaceSharedLinkMutation,
  PilotMutationsInviteMemberMutation,
  PilotMutationsRegisterProviderMutation,
  PilotMutationsRespondAssignmentMutation,
  PilotMutationsRevokeMembershipMutation,
  PilotMutationsRevokeProviderMutation,
  PilotMutationsRevokeWorkspaceSharedLinkMutation,
  PilotMutationsSetSourceInclusionMutation,
} from "@/api/mutations/PilotBrandWorkspaceMutations";
import type { PilotQueriesWorkspaceOverviewQuery as OverviewQueryType } from "@/api/queries/__generated__/PilotQueriesWorkspaceOverviewQuery.graphql";
import type { PilotMutationsRegisterProviderMutation as RegisterProviderType } from "@/api/mutations/__generated__/PilotMutationsRegisterProviderMutation.graphql";
import type { PilotMutationsInviteMemberMutation as InviteMemberType } from "@/api/mutations/__generated__/PilotMutationsInviteMemberMutation.graphql";
import type { PilotMutationsRevokeMembershipMutation as RevokeMemberType } from "@/api/mutations/__generated__/PilotMutationsRevokeMembershipMutation.graphql";
import type { PilotMutationsRevokeProviderMutation as RevokeProviderType } from "@/api/mutations/__generated__/PilotMutationsRevokeProviderMutation.graphql";
import type { PilotMutationsAssignWorkMutation as AssignWorkType } from "@/api/mutations/__generated__/PilotMutationsAssignWorkMutation.graphql";
import type { PilotMutationsRespondAssignmentMutation as RespondAssignType } from "@/api/mutations/__generated__/PilotMutationsRespondAssignmentMutation.graphql";
import type { PilotMutationsSetSourceInclusionMutation as InclusionMutationType } from "@/api/mutations/__generated__/PilotMutationsSetSourceInclusionMutation.graphql";
import type { PilotWorkspaceSharedLinkMutationsCreateMutation as CreateSharedLinkType } from "@/api/mutations/__generated__/PilotWorkspaceSharedLinkMutationsCreateMutation.graphql";
import type { PilotWorkspaceSharedLinkMutationsRevokeMutation as RevokeSharedLinkType } from "@/api/mutations/__generated__/PilotWorkspaceSharedLinkMutationsRevokeMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;
const DANGER_GHOST_STYLE = {
  color: "var(--spark-flag-ink)",
  borderColor: "var(--spark-danger-border)",
} as const;

type WorkspaceSectionFilter = "all" | "agencies" | "team";

const ACTIVITY_LOG_KIND_OPTIONS = [
  { key: "", label: "All activity" },
  { key: "approval", label: "Approvals" },
  { key: "decline", label: "Declines" },
  { key: "update", label: "Updates" },
] as const;

const ActivityComplianceFeed: React.FC = () => {
  const [kindFilter, setKindFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const data = useLazyLoadQuery<ActivityLogsQueryType>(
    ActivityLogsQuery,
    { first: 200, kind: kindFilter || null },
    { fetchPolicy: "store-or-network" },
  );
  const logs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.activityLogs ?? []).filter((entry) => {
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.kind.toLowerCase().includes(q) ||
        (entry.actorEmail ?? "").toLowerCase().includes(q) ||
        (entry.actorName ?? "").toLowerCase().includes(q)
      );
    });
  }, [data?.activityLogs, search]);

  return (
    <section
      className="spark-card p-5 space-y-3"
      aria-label="Audit and compliance activity feed"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="display text-base font-bold m-0">
            Audit &amp; Compliance Feed
          </h2>
          <p className="text-xs m-0 mt-0.5" style={META}>
            Filterable request &amp; program event log (up to 200 recent entries).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter activity kind">
            {ACTIVITY_LOG_KIND_OPTIONS.map((opt) => {
              const active = kindFilter === opt.key;
              return (
                <button
                  key={opt.key || "all"}
                  type="button"
                  onClick={() => setKindFilter(opt.key)}
                  className={`chip chip-sm cursor-pointer ${active ? "chip-lime" : "chip-muted"}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter logs…"
            aria-label="Filter audit logs"
            className="spark-input rounded-lg px-2.5 py-1 text-xs w-44"
          />
        </div>
      </div>
      {logs.length === 0 ? (
        <p className="text-xs m-0 py-3" style={META}>
          No activity entries matched this filter.
        </p>
      ) : (
        <ul className="space-y-1.5 text-xs m-0 p-0 list-none max-h-80 overflow-y-auto spark-scroll-thin">
          {logs.map((log) => (
            <li
              key={log.uuid}
              className="flex flex-wrap items-baseline justify-between gap-2 py-1.5"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <span>
                <strong
                  className="mono text-xs mr-2"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  {log.kind}
                </strong>
                {log.summary}
              </span>
              <span className="mono text-xs" style={META}>
                {log.actorName || log.actorEmail || "system"} ·{" "}
                {log.createdAt.slice(0, 19).replace("T", " ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

interface MintedWorkspaceSharedLink {
  token: string;
  resourceType: string;
  visitUuid: string | null;
  label: string;
  createdAt: string;
  revoked?: boolean;
}

function sharedLinksStorageKey(tenantUuid: string): string {
  return `@spark.workspaceSharedLinks.${tenantUuid}`;
}

function loadMintedSharedLinks(tenantUuid: string): MintedWorkspaceSharedLink[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(sharedLinksStorageKey(tenantUuid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MintedWorkspaceSharedLink[]) : [];
  } catch {
    return [];
  }
}

function saveMintedSharedLinks(
  tenantUuid: string,
  links: MintedWorkspaceSharedLink[],
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      sharedLinksStorageKey(tenantUuid),
      JSON.stringify(links.slice(0, 30)),
    );
  } catch {
    /* ignore storage errors */
  }
}

const WorkspaceSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Loading workspace"
    className="space-y-6 w-full"
  >
    <div className="space-y-2">
      <div className="skeleton-block h-3 w-48 rounded" />
      <div className="skeleton-block h-7 w-72 rounded-md" />
      <div className="skeleton-block h-3.5 w-56 rounded" />
    </div>
    <div className="spark-kpi-band">
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="skeleton-block h-3 w-24 rounded" />
            <div className="skeleton-block h-6 w-14 rounded-md" />
            <div className="skeleton-block h-3 w-28 rounded" />
          </div>
        ))}
      </div>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {[0, 1].map((idx) => (
        <div key={idx} className="spark-card p-5 space-y-3">
          <div className="skeleton-block h-5 w-48 rounded" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="skeleton-block h-9 w-full rounded-lg" />
            <div className="skeleton-block h-9 w-full rounded-lg" />
          </div>
          <div className="skeleton-block h-8 w-32 rounded-lg" />
        </div>
      ))}
    </div>
    <div className="spark-card p-5 space-y-3">
      <div className="skeleton-block h-5 w-64 rounded" />
      <div className="skeleton-block h-10 w-full rounded-lg" />
      <div className="skeleton-block h-10 w-full rounded-lg" />
    </div>
  </div>
);

type PendingWorkspaceRevoke =
  | { kind: "provider"; uuid: string; name: string }
  | { kind: "member"; uuid: string; email: string }
  | { kind: "sharedLink"; token: string; label: string }
  | null;

const WorkspaceBody: React.FC<{
  fetchKey: string | number;
  refreshKey: number;
  bump: () => void;
}> = ({ fetchKey, refreshKey, bump }) => {
  const data = useLazyLoadQuery<OverviewQueryType>(
    PilotQueriesWorkspaceOverviewQuery,
    {},
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ws = data?.workspaceOverview;

  const [commitRegister, registering] =
    useMutation<RegisterProviderType>(PilotMutationsRegisterProviderMutation);
  const [commitInvite, inviting] =
    useMutation<InviteMemberType>(PilotMutationsInviteMemberMutation);
  const [commitRevokeMember, revokingMember] =
    useMutation<RevokeMemberType>(PilotMutationsRevokeMembershipMutation);
  const [commitRevokeProvider, revokingProvider] =
    useMutation<RevokeProviderType>(PilotMutationsRevokeProviderMutation);
  const [commitAssign, assigning] =
    useMutation<AssignWorkType>(PilotMutationsAssignWorkMutation);
  const [commitRespond] =
    useMutation<RespondAssignType>(PilotMutationsRespondAssignmentMutation);
  const [commitInclusion] =
    useMutation<InclusionMutationType>(PilotMutationsSetSourceInclusionMutation);
  const [commitCreateSharedLink, creatingSharedLink] =
    useMutation<CreateSharedLinkType>(
      PilotMutationsCreateWorkspaceSharedLinkMutation,
    );
  const [commitRevokeSharedLink, revokingSharedLink] =
    useMutation<RevokeSharedLinkType>(
      PilotMutationsRevokeWorkspaceSharedLinkMutation,
    );

  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [sectionFilter, setSectionFilter] =
    useState<WorkspaceSectionFilter>("all");
  const [pendingRevoke, setPendingRevoke] =
    useState<PendingWorkspaceRevoke>(null);

  // Shared Workspace Links state
  const [shareResourceType, setShareResourceType] = useState<
    "buyer_report" | "visit"
  >("buyer_report");
  const [shareVisitUuid, setShareVisitUuid] = useState("");
  const [manualRevokeToken, setManualRevokeToken] = useState("");
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [sharedLinks, setSharedLinks] = useState<MintedWorkspaceSharedLink[]>(
    [],
  );

  const tenantUuid = ws?.tenantUuid ?? "";
  useEffect(() => {
    if (!tenantUuid) {
      setSharedLinks([]);
      return;
    }
    setSharedLinks(loadMintedSharedLinks(tenantUuid));
  }, [tenantUuid]);

  const visitOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ uuid: string; label: string }> = [];
    for (const a of ws?.assignments ?? []) {
      if (!a.visitUuid || seen.has(a.visitUuid)) continue;
      seen.add(a.visitUuid);
      out.push({
        uuid: a.visitUuid,
        label: [a.storeLabel || a.programName || "Visit", a.providerName]
          .filter(Boolean)
          .join(" · "),
      });
    }
    return out;
  }, [ws?.assignments]);

  // Register provider state
  const [provName, setProvName] = useState("");
  const [provEmail, setProvEmail] = useState("");

  // Invite member state
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState("brand_reviewer");
  const [invProviderUuid, setInvProviderUuid] = useState("");
  const [canRecaps, setCanRecaps] = useState(true);
  const [canFinance, setCanFinance] = useState(false);
  const [canSpend, setCanSpend] = useState(false);

  // Assign work state
  const [assignProvUuid, setAssignProvUuid] = useState("");
  const [assignProgramId, setAssignProgramId] = useState("");
  const [assignDueDate, setAssignDueDate] = useState("");
  const [assignNotes, setAssignNotes] = useState("");

  const isExternalRole =
    invRole === "provider_manager" || invRole === "provider_rep";

  const copyLink = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(key);
      window.setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const executePendingRevoke = () => {
    if (!pendingRevoke) return;
    if (pendingRevoke.kind === "provider") {
      const target = pendingRevoke;
      commitRevokeProvider({
        variables: { providerUuid: target.uuid },
        onCompleted: () => {
          setPendingRevoke(null);
          setFeedback(
            `Revoked all workspace access & field links for ${target.name}.`,
          );
          bump();
        },
        onError: (err) => {
          setPendingRevoke(null);
          setFeedback(err.message || "Could not revoke agency.");
        },
      });
      return;
    }
    if (pendingRevoke.kind === "member") {
      const target = pendingRevoke;
      commitRevokeMember({
        variables: { membershipUuid: target.uuid },
        onCompleted: () => {
          setPendingRevoke(null);
          setFeedback(`Revoked ${target.email} immediately.`);
          bump();
        },
        onError: (err) => {
          setPendingRevoke(null);
          setFeedback(err.message || "Could not revoke member.");
        },
      });
      return;
    }
    const target = pendingRevoke;
    setRevokingToken(target.token);
    commitRevokeSharedLink({
      variables: { token: target.token },
      onCompleted: (res, errors) => {
        setRevokingToken(null);
        setPendingRevoke(null);
        const out = res?.revokeWorkspaceSharedLink;
        if (errors?.length || !out?.ok) {
          setFeedback(
            out?.error ||
              errors?.[0]?.message ||
              "Could not revoke shared link.",
          );
          return;
        }
        setSharedLinks((prev) => {
          const updated = prev.map((item) =>
            item.token === target.token ? { ...item, revoked: true } : item,
          );
          if (tenantUuid) {
            saveMintedSharedLinks(tenantUuid, updated);
          }
          return updated;
        });
        setFeedback(`Revoked shared link ${target.token.slice(0, 14)}….`);
        bump();
      },
      onError: (err) => {
        setRevokingToken(null);
        setPendingRevoke(null);
        setFeedback(err.message || "Could not revoke shared link.");
      },
    });
  };

  if (!ws) {
    return <WorkspaceSkeleton />;
  }

  const activeMembersCount = ws.members.filter(
    (m) => m.status === "active",
  ).length;
  const includedProvidersCount = ws.providers.filter(
    (p) => p.includeInCombinedReporting,
  ).length;
  const activeAssignmentsCount = ws.assignments.filter(
    (a) =>
      a.status !== "declined" &&
      a.status !== "cancelled" &&
      a.status !== "revoked",
  ).length;
  const activeSharedLinksCount = sharedLinks.filter((l) => !l.revoked).length;
  const showAgenciesSection =
    sectionFilter === "all" || sectionFilter === "agencies";
  const showTeamSection = sectionFilter === "all" || sectionFilter === "team";

  return (
    <div className="space-y-6 w-full">
      <SparkPageHeader
        eyebrow={`Brand-Owned Workspace · ${ws.mode} (${ws.planTier})`}
        title={`${ws.tenantName} Workspace & Agencies`}
        support={
          <>
            Signed in as{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {workspaceRoleLabel(ws.viewerRole)}
            </strong>
            {ws.viewerProviderName ? ` · ${ws.viewerProviderName}` : ""}
          </>
        }
      />

      {/* 4-cell Workspace KPI Summary Band */}
      <div
        className="spark-kpi-band"
        data-testid="brand-workspace-kpi-band"
      >
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div
            className="px-4 py-3 min-w-0"
            style={{ background: "var(--spark-surface)" }}
          >
            <p className="text-xs font-medium m-0" style={META}>
              Team members
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {activeMembersCount}
            </p>
            <p className="text-xs m-0 mt-0.5 truncate" style={META}>
              {ws.invitations.length > 0
                ? `${ws.invitations.length} pending invite${ws.invitations.length === 1 ? "" : "s"}`
                : `${ws.members.length} total in workspace`}
            </p>
          </div>
          <div
            className="px-4 py-3 min-w-0"
            style={{ background: "var(--spark-surface)" }}
          >
            <p className="text-xs font-medium m-0" style={META}>
              Agency partners
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {ws.providers.length}
            </p>
            <p className="text-xs m-0 mt-0.5 truncate" style={META}>
              {includedProvidersCount} in combined rollups
            </p>
          </div>
          <div
            className="px-4 py-3 min-w-0"
            style={{ background: "var(--spark-surface)" }}
          >
            <p className="text-xs font-medium m-0" style={META}>
              Active assignments
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  activeAssignmentsCount > 0
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {activeAssignmentsCount}
            </p>
            <p className="text-xs m-0 mt-0.5 truncate" style={META}>
              {ws.assignments.length} scoped mobile link
              {ws.assignments.length === 1 ? "" : "s"}
            </p>
          </div>
          <div
            className="px-4 py-3 min-w-0"
            style={{ background: "var(--spark-surface)" }}
          >
            <p className="text-xs font-medium m-0" style={META}>
              Shared links
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {activeSharedLinksCount}
            </p>
            <p className="text-xs m-0 mt-0.5 truncate" style={META}>
              {sharedLinks.length > 0
                ? `${sharedLinks.length} minted in browser`
                : "Revocable read-only"}
            </p>
          </div>
        </div>
      </div>

      {/* Section Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="overflow-x-auto max-w-full min-w-0">
          <LeafTabs<WorkspaceSectionFilter>
            size="sm"
            ariaLabel="Filter workspace sections"
            value={sectionFilter}
            onChange={setSectionFilter}
            options={[
              { key: "all", label: "All sections" },
              {
                key: "agencies",
                label: "Agencies & work",
                count: ws.providers.length + ws.assignments.length,
              },
              {
                key: "team",
                label: "Team & links",
                count: ws.members.length + activeSharedLinksCount,
              },
            ]}
          />
        </div>
      </div>

      {feedback && (
        <div
          className="p-3 rounded-xl text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {feedback}
        </div>
      )}

      {/* Admin controls: Register Agency + Invite Member */}
      {ws.isBrandAdmin && (
        <div
          className={`grid grid-cols-1 ${
            showAgenciesSection && showTeamSection ? "lg:grid-cols-2" : ""
          } gap-5`}
        >
          {showAgenciesSection && (
          <form
            className="spark-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!provName.trim()) return;
              commitRegister({
                variables: {
                  name: provName.trim(),
                  contactEmail: provEmail.trim(),
                  slug: "",
                },
                onCompleted: (r) => {
                  if (r.registerProviderOrganization.ok) {
                    setProvName("");
                    setProvEmail("");
                    setFeedback("Registered field provider organization.");
                    bump();
                  } else {
                    setFeedback(
                      r.registerProviderOrganization.error ?? "Failed to register agency.",
                    );
                  }
                },
              });
            }}
          >
            <h2 className="display text-base font-bold">
              Register Field Agency / Provider
            </h2>
            <p className="text-xs" style={META}>
              Outside providers only ever see programs and visits explicitly assigned to them.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                placeholder="Agency name (e.g. FieldPulse)"
                className="spark-input px-3 py-2 rounded-lg text-sm"
              />
              <input
                type="email"
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                placeholder="ops@agency.com"
                className="spark-input px-3 py-2 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={registering}
              className="spark-btn-primary !px-4 !py-2 !text-xs"
            >
              + Add Provider
            </button>
          </form>
          )}

          {showTeamSection && (
          <form
            className="spark-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!invEmail.trim()) return;
              commitInvite({
                variables: {
                  email: invEmail.trim(),
                  workspaceRole: invRole,
                  providerUuid: isExternalRole ? invProviderUuid || null : null,
                  canApproveRecaps: !isExternalRole && canRecaps,
                  canApproveFinance: !isExternalRole && canFinance,
                  canApproveSpend: !isExternalRole && canSpend,
                },
                onCompleted: (r) => {
                  if (r.inviteWorkspaceMember.ok) {
                    setInvEmail("");
                    setFeedback("Workspace member invited / updated.");
                    bump();
                  } else {
                    setFeedback(
                      r.inviteWorkspaceMember.error ?? "Failed to invite member.",
                    );
                  }
                },
              });
            }}
          >
            <h2 className="display text-base font-bold">
              Invite Teammate or Agency User
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="teammate@brand.com"
                className="spark-input px-3 py-2 rounded-lg text-sm"
              />
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value)}
                className="spark-input px-3 py-2 rounded-lg text-sm"
              >
                <option value="brand_admin">Brand Admin</option>
                <option value="brand_reviewer">Brand Ops / Reviewer</option>
                <option value="finance_reviewer">Finance Reviewer</option>
                <option value="brand_viewer">Read-Only Viewer</option>
                <option value="provider_manager">External Agency Manager</option>
                <option value="provider_rep">External Field Rep</option>
              </select>
            </div>
            {isExternalRole ? (
              <select
                required
                value={invProviderUuid}
                onChange={(e) => setInvProviderUuid(e.target.value)}
                className="spark-input w-full px-3 py-2 rounded-lg text-sm"
              >
                <option value="">Select agency organization…</option>
                {ws.providers.map((p) => (
                  <option key={p.uuid} value={p.uuid}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={canRecaps}
                    onChange={(e) => setCanRecaps(e.target.checked)}
                  />
                  Recap approver
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={canFinance}
                    onChange={(e) => setCanFinance(e.target.checked)}
                  />
                  Finance approver
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={canSpend}
                    onChange={(e) => setCanSpend(e.target.checked)}
                  />
                  Spend / rebook approver
                </label>
              </div>
            )}
            <button
              type="submit"
              disabled={inviting}
              className="spark-btn-primary !px-4 !py-2 !text-xs"
            >
              Send Workspace Invite
            </button>
          </form>
          )}
        </div>
      )}

      {/* Providers & Combined-Reporting Source Inclusion */}
      {showAgenciesSection && (
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-lg font-bold">
            Field Providers & Combined-Reporting Inclusion
          </h2>
          <span className="text-xs mono" style={META}>
            {ws.providers.length} provider{ws.providers.length === 1 ? "" : "s"}
          </span>
        </div>
        {ws.providers.length === 0 ? (
          <p className="text-xs" style={META}>
            No outside field providers registered yet.
          </p>
        ) : (
          <>
          <div className="md:hidden space-y-3">
            {ws.providers.map((p) => (
              <article
                key={p.uuid}
                className="rounded-xl p-3.5 space-y-2.5 text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  border:
                    "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className="text-sm font-semibold truncate m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {p.name}
                    </p>
                    <p className="mono text-xs m-0 mt-0.5 truncate" style={META}>
                      {p.contactEmail || "—"}
                    </p>
                  </div>
                  {ws.isBrandAdmin ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingRevoke({
                          kind: "provider",
                          uuid: p.uuid,
                          name: p.name,
                        })
                      }
                      className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold shrink-0 cursor-pointer"
                      style={DANGER_GHOST_STYLE}
                    >
                      Revoke agency
                    </button>
                  ) : null}
                </div>
                <div
                  className="pt-2"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  {ws.canEditBrandOps ? (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.includeInCombinedReporting}
                        onChange={(e) => {
                          commitInclusion({
                            variables: {
                              providerUuid: p.uuid,
                              includeInCombinedReporting: e.target.checked,
                              notes: "Updated from Workspace settings",
                            },
                            onCompleted: () => bump(),
                          });
                        }}
                      />
                      <span>
                        {p.includeInCombinedReporting
                          ? "Included in rollups & insights"
                          : "Excluded from combined rollups"}
                      </span>
                    </label>
                  ) : (
                    <span>
                      {p.includeInCombinedReporting
                        ? "Included in combined reporting"
                        : "Excluded from combined rollups"}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={META}>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Contact</th>
                  <th className="py-2 pr-3">Combined Reporting</th>
                  {ws.isBrandAdmin && <th className="py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {ws.providers.map((p) => (
                  <tr
                    key={p.uuid}
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td className="py-2.5 pr-3 font-semibold">{p.name}</td>
                    <td className="py-2.5 pr-3 mono" style={META}>
                      {p.contactEmail || "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      {ws.canEditBrandOps ? (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.includeInCombinedReporting}
                            onChange={(e) => {
                              commitInclusion({
                                variables: {
                                  providerUuid: p.uuid,
                                  includeInCombinedReporting: e.target.checked,
                                  notes: "Updated from Workspace settings",
                                },
                                onCompleted: () => bump(),
                              });
                            }}
                          />
                          <span>
                            {p.includeInCombinedReporting
                              ? "Included in rollups & insights"
                              : "Excluded from combined rollups"}
                          </span>
                        </label>
                      ) : (
                        <span>
                          {p.includeInCombinedReporting ? "Included" : "Excluded"}
                        </span>
                      )}
                    </td>
                    {ws.isBrandAdmin && (
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingRevoke({
                              kind: "provider",
                              uuid: p.uuid,
                              name: p.name,
                            })
                          }
                          className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold cursor-pointer"
                          style={DANGER_GHOST_STYLE}
                        >
                          Revoke agency
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
      )}

      {/* Program / Visit Assignments + Mobile Field Links */}
      {showAgenciesSection && (
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="display text-lg font-bold">
              Assigned Programs, Visits & Mobile Field Links
            </h2>
            <p className="text-xs" style={META}>
              Each assignment mints a scoped mobile submission link on client.igniteproductions.co.
            </p>
          </div>
        </div>

        {ws.canEditBrandOps && ws.providers.length > 0 && (
          <form
            className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignProvUuid) return;
              commitAssign({
                variables: {
                  providerUuid: assignProvUuid,
                  scopeType: "program",
                  eventTypeId: assignProgramId ? Number(assignProgramId) : null,
                  visitUuid: null,
                  dueDate: assignDueDate || null,
                  notes: assignNotes.trim(),
                },
                onCompleted: (r) => {
                  if (r.assignProviderWork.ok) {
                    setAssignNotes("");
                    setFeedback(
                      `Created assignment (${r.assignProviderWork.targetUuid ?? ""}).`,
                    );
                    bump();
                  } else {
                    setFeedback(
                      r.assignProviderWork.error ?? "Failed to create assignment.",
                    );
                  }
                },
              });
            }}
          >
            <select
              required
              value={assignProvUuid}
              onChange={(e) => setAssignProvUuid(e.target.value)}
              className="spark-input px-3 py-2 rounded-lg text-xs"
            >
              <option value="">Select agency…</option>
              {ws.providers.map((p) => (
                <option key={p.uuid} value={p.uuid}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={assignProgramId}
              onChange={(e) => setAssignProgramId(e.target.value)}
              className="spark-input px-3 py-2 rounded-lg text-xs"
            >
              <option value="">All retail programs</option>
              {ws.programs.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={assignDueDate}
              onChange={(e) => setAssignDueDate(e.target.value)}
              className="spark-input px-3 py-2 rounded-lg text-xs"
            />
            <input
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              placeholder="Briefing / store instructions"
              className="spark-input px-3 py-2 rounded-lg text-xs"
            />
            <button
              type="submit"
              disabled={assigning}
              className="spark-btn-primary !px-3 !py-2 !text-xs"
            >
              + Assign Program
            </button>
          </form>
        )}

        {/* Mobile stacked agency assignment cards */}
        <div
          data-testid="brand-workspace-mobile-cards"
          className="md:hidden space-y-3"
        >
          {ws.assignments.length === 0 ? (
            <p className="text-xs m-0" style={META}>
              No agency program or visit assignments yet.
            </p>
          ) : (
            ws.assignments.map((a) => {
              const mobileUrl = providerSubmitUrl(a.submissionCode);
              const walkupUrl = checkinUrl(a.submissionCode);
              return (
                <article
                  key={a.uuid}
                  className="rounded-xl p-3.5 space-y-2.5 text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {a.providerName}
                      </p>
                      <p className="text-xs m-0 mt-0.5" style={META}>
                        {a.storeLabel ?? a.programName ?? a.scopeType}
                        {a.dueDate ? ` · due ${a.dueDate}` : ""}
                      </p>
                    </div>
                    <span
                      className="shrink-0 px-2 py-0.5 rounded-md mono text-xs font-semibold"
                      style={{
                        background: "var(--spark-surface)",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {a.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyLink(mobileUrl, a.uuid)}
                      className="px-2.5 py-1 rounded-lg mono text-xs font-semibold cursor-pointer"
                      style={OK_BANNER_STYLE}
                    >
                      {copiedCode === a.uuid
                        ? "Copied!"
                        : `Copy ${a.submissionCode}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(walkupUrl, `${a.uuid}-w`)}
                      className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold"
                    >
                      {copiedCode === `${a.uuid}-w`
                        ? "Copied check-in"
                        : "Check-in URL"}
                    </button>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {ws.viewerProviderUuid === a.providerUuid &&
                    a.status === "assigned" ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            commitRespond({
                              variables: {
                                assignmentUuid: a.uuid,
                                decision: "accept",
                                responseNote: "Accepted in portal",
                              },
                              onCompleted: () => bump(),
                            })
                          }
                          className="spark-btn-primary !px-2.5 !py-1 !text-xs"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitRespond({
                              variables: {
                                assignmentUuid: a.uuid,
                                decision: "decline",
                                responseNote: "Capacity conflict",
                              },
                              onCompleted: () => bump(),
                            })
                          }
                          className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold"
                          style={DANGER_GHOST_STYLE}
                        >
                          Decline
                        </button>
                      </div>
                    ) : (
                      <span style={META}>
                        Response: {a.responseNote || "—"}
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr style={META}>
                <th className="py-2 pr-3">Agency</th>
                <th className="py-2 pr-3">Scope</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Mobile Field Link</th>
                <th className="py-2 text-right">Response</th>
              </tr>
            </thead>
            <tbody>
              {ws.assignments.map((a) => {
                const mobileUrl = providerSubmitUrl(a.submissionCode);
                const walkupUrl = checkinUrl(a.submissionCode);
                return (
                  <tr
                    key={a.uuid}
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td className="py-2.5 pr-3 font-medium">{a.providerName}</td>
                    <td className="py-2.5 pr-3">
                      {a.storeLabel ?? a.programName ?? a.scopeType}
                      {a.dueDate ? ` · due ${a.dueDate}` : ""}
                    </td>
                    <td className="py-2.5 pr-3 mono">{a.status}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => copyLink(mobileUrl, a.uuid)}
                          className="px-2.5 py-1 rounded-lg mono text-xs font-semibold cursor-pointer"
                          style={OK_BANNER_STYLE}
                        >
                          {copiedCode === a.uuid
                            ? "Copied!"
                            : `Copy ${a.submissionCode}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyLink(walkupUrl, `${a.uuid}-w`)}
                          className="spark-btn-ghost !px-2 !py-1 !text-xs"
                        >
                          {copiedCode === `${a.uuid}-w`
                            ? "Copied check-in"
                            : "Check-in URL"}
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      {ws.viewerProviderUuid === a.providerUuid &&
                      a.status === "assigned" ? (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              commitRespond({
                                variables: {
                                  assignmentUuid: a.uuid,
                                  decision: "accept",
                                  responseNote: "Accepted in portal",
                                },
                                onCompleted: () => bump(),
                              })
                            }
                            className="spark-btn-primary !px-2.5 !py-1 !text-xs"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitRespond({
                                variables: {
                                  assignmentUuid: a.uuid,
                                  decision: "decline",
                                  responseNote: "Capacity conflict",
                                },
                                onCompleted: () => bump(),
                              })
                            }
                            className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold"
                            style={DANGER_GHOST_STYLE}
                          >
                            Decline
                          </button>
                        </div>
                      ) : (
                        <span style={META}>{a.responseNote || "—"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Active Members & Approvers */}
      {showTeamSection && ws.canViewConsolidated && (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-lg font-bold">
            Workspace Members & Designated Approvers
          </h2>
          <div
            data-testid="brand-workspace-members-mobile-cards"
            className="md:hidden space-y-3"
          >
            {ws.members.map((m) => {
              const rights = [
                m.canApproveRecaps ? "Recaps" : null,
                m.canApproveFinance ? "Finance" : null,
                m.canApproveSpend ? "Spend/Rebook" : null,
              ].filter(Boolean);
              return (
                <article
                  key={m.uuid}
                  className="rounded-xl p-3.5 space-y-2.5 text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {m.fullName || m.email}
                      </p>
                      <p className="mono text-xs m-0 mt-0.5 truncate" style={META}>
                        {m.email}
                      </p>
                    </div>
                    <span
                      className="shrink-0 px-2 py-0.5 rounded-md mono text-xs font-semibold"
                      style={
                        m.status === "active"
                          ? OK_BANNER_STYLE
                          : {
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      {m.status}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="m-0" style={{ color: "var(--spark-text)" }}>
                      {workspaceRoleLabel(m.workspaceRole)}
                      {m.providerName ? ` · ${m.providerName}` : ""}
                    </p>
                    <p className="m-0" style={META}>
                      Approver rights: {rights.length > 0 ? rights.join(", ") : "—"}
                    </p>
                  </div>
                  {ws.isBrandAdmin && m.status === "active" ? (
                    <div
                      className="pt-2 flex justify-end"
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPendingRevoke({
                            kind: "member",
                            uuid: m.uuid,
                            email: m.email,
                          })
                        }
                        className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold cursor-pointer"
                        style={DANGER_GHOST_STYLE}
                      >
                        Revoke
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={META}>
                  <th className="py-2 pr-3">Person</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Approver Rights</th>
                  <th className="py-2 pr-3">Status</th>
                  {ws.isBrandAdmin && <th className="py-2 text-right">Revoke</th>}
                </tr>
              </thead>
              <tbody>
                {ws.members.map((m) => {
                  const rights = [
                    m.canApproveRecaps ? "Recaps" : null,
                    m.canApproveFinance ? "Finance" : null,
                    m.canApproveSpend ? "Spend/Rebook" : null,
                  ].filter(Boolean);
                  return (
                    <tr
                      key={m.uuid}
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{m.fullName || m.email}</div>
                        <div className="mono text-xs" style={META}>
                          {m.email}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {workspaceRoleLabel(m.workspaceRole)}
                        {m.providerName ? ` · ${m.providerName}` : ""}
                      </td>
                      <td className="py-2.5 pr-3">
                        {rights.length > 0 ? rights.join(", ") : "—"}
                      </td>
                      <td className="py-2.5 pr-3 mono">{m.status}</td>
                      {ws.isBrandAdmin && (
                        <td className="py-2.5 text-right">
                          {m.status === "active" && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingRevoke({
                                  kind: "member",
                                  uuid: m.uuid,
                                  email: m.email,
                                })
                              }
                              className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold cursor-pointer"
                              style={DANGER_GHOST_STYLE}
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pending Workspace Invitations */}
      {showTeamSection && ws.isBrandAdmin && ws.invitations.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="display text-lg font-bold">
              Pending Workspace Invitations
            </h2>
            <span className="text-xs mono tab-num" style={META}>
              {ws.invitations.length} pending
            </span>
          </div>
          <div className="md:hidden space-y-3">
            {ws.invitations.map((inv) => {
              const inviteUrl = `${clientOrigin()}/workspace-invite/${encodeURIComponent(inv.token)}`;
              const key = `inv:${inv.uuid}`;
              return (
                <article
                  key={inv.uuid}
                  className="rounded-xl p-3.5 space-y-2 text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {inv.email}
                      </p>
                      <p className="text-xs m-0 mt-0.5" style={META}>
                        {workspaceRoleLabel(inv.workspaceRole)}
                        {inv.providerName ? ` · ${inv.providerName}` : ""}
                      </p>
                    </div>
                    <span className="mono text-xs shrink-0" style={META}>
                      {inv.status}
                    </span>
                  </div>
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <span className="mono tab-num" style={META}>
                      Expires: {inv.expiresAt ? inv.expiresAt.slice(0, 10) : "—"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyLink(inviteUrl, key)}
                      className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCode === key ? (
                        <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>
                        {copiedCode === key
                          ? "Copied invite link"
                          : "Copy invite link"}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={META}>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Expires</th>
                  <th className="py-2 text-right">Invite Link</th>
                </tr>
              </thead>
              <tbody>
                {ws.invitations.map((inv) => {
                  const inviteUrl = `${clientOrigin()}/workspace-invite/${encodeURIComponent(inv.token)}`;
                  const key = `inv:${inv.uuid}`;
                  return (
                    <tr
                      key={inv.uuid}
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <td className="py-2.5 pr-3 font-medium">{inv.email}</td>
                      <td className="py-2.5 pr-3">
                        {workspaceRoleLabel(inv.workspaceRole)}
                        {inv.providerName ? ` · ${inv.providerName}` : ""}
                      </td>
                      <td className="py-2.5 pr-3 mono">{inv.status}</td>
                      <td className="py-2.5 pr-3 mono tab-num" style={META}>
                        {inv.expiresAt ? inv.expiresAt.slice(0, 10) : "—"}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void copyLink(inviteUrl, key)}
                          className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCode === key ? (
                            <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                          )}
                          <span>
                            {copiedCode === key ? "Copied invite link" : "Copy invite link"}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Shared Workspace Links */}
      {showTeamSection && (ws.isBrandAdmin || ws.canEditBrandOps || ws.canViewConsolidated) && (
        <section className="spark-card p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="display text-lg font-bold flex items-center gap-2">
                <Link2 size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Shared Workspace Links</span>
              </h2>
              <p className="text-xs mt-0.5" style={META}>
                Mint revocable read-only links on client.igniteproductions.co (/workspace-share/:token) for buyers or leadership.
              </p>
            </div>
            <span className="text-xs mono tab-num" style={META}>
              {activeSharedLinksCount} active
            </span>
          </div>

          <form
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              const visitArg =
                shareResourceType === "visit"
                  ? shareVisitUuid.trim() || null
                  : null;
              commitCreateSharedLink({
                variables: {
                  resourceType: shareResourceType,
                  visitUuid: visitArg,
                },
                onCompleted: (res, errors) => {
                  const out = res?.createWorkspaceSharedLink;
                  if (errors?.length || !out?.ok || !out.targetUuid) {
                    setFeedback(
                      out?.error ||
                        errors?.[0]?.message ||
                        "Could not mint shared workspace link.",
                    );
                    return;
                  }
                  const newToken = out.targetUuid;
                  const shareUrl = workspaceSharePublicUrl(newToken);
                  const visitMatch = visitOptions.find((v) => v.uuid === visitArg);
                  const nextEntry: MintedWorkspaceSharedLink = {
                    token: newToken,
                    resourceType: shareResourceType,
                    visitUuid: visitArg,
                    label:
                      shareResourceType === "buyer_report"
                        ? "Weekly Buyer Store Report"
                        : visitMatch
                          ? `Visit Recap · ${visitMatch.label}`
                          : visitArg
                            ? `Visit Recap · ${visitArg.slice(0, 8)}`
                            : "Canonical Visit Recap",
                    createdAt: new Date().toISOString(),
                    revoked: false,
                  };
                  setSharedLinks((prev) => {
                    const updated = [
                      nextEntry,
                      ...prev.filter((item) => item.token !== newToken),
                    ];
                    if (tenantUuid) saveMintedSharedLinks(tenantUuid, updated);
                    return updated;
                  });
                  setShareVisitUuid("");
                  void copyLink(shareUrl, `share:${newToken}`);
                  setFeedback(
                    `Minted shared link (${shareUrl}) and copied to clipboard.`,
                  );
                  bump();
                },
                onError: (err) => {
                  setFeedback(
                    err.message || "Could not mint shared workspace link.",
                  );
                },
              });
            }}
          >
            <select
              aria-label="Shared link resource type"
              value={shareResourceType}
              onChange={(e) =>
                setShareResourceType(
                  e.target.value === "visit" ? "visit" : "buyer_report",
                )
              }
              className="spark-input px-3 py-2 rounded-lg text-xs"
            >
              <option value="buyer_report">Weekly Buyer Store Report</option>
              <option value="visit">Canonical Visit Recap</option>
            </select>

            {shareResourceType === "visit" ? (
              visitOptions.length > 0 ? (
                <select
                  aria-label="Select visit for shared link"
                  value={shareVisitUuid}
                  onChange={(e) => setShareVisitUuid(e.target.value)}
                  className="spark-input px-3 py-2 rounded-lg text-xs sm:col-span-2"
                >
                  <option value="">Latest workspace visit (auto)</option>
                  {visitOptions.map((v) => (
                    <option key={v.uuid} value={v.uuid}>
                      {v.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={shareVisitUuid}
                  onChange={(e) => setShareVisitUuid(e.target.value)}
                  placeholder="Optional visit UUID (blank for latest)"
                  className="spark-input px-3 py-2 rounded-lg text-xs sm:col-span-2 mono"
                />
              )
            ) : (
              <div
                className="px-3 py-2 rounded-lg text-xs sm:col-span-2 flex items-center"
                style={{
                  ...META,
                  border: "1px dashed var(--spark-border)",
                }}
              >
                Read-only share link for this brand&apos;s live buyer store report (30-day expiry)
              </div>
            )}

            <button
              type="submit"
              disabled={creatingSharedLink}
              className="spark-btn-primary !px-3.5 !py-2 !text-xs cursor-pointer disabled:opacity-50"
            >
              {creatingSharedLink ? "Minting…" : "+ Mint Shared Link"}
            </button>
          </form>

          {sharedLinks.length > 0 ? (
            <>
            <div className="md:hidden space-y-3">
              {sharedLinks.map((link) => {
                const url = workspaceSharePublicUrl(link.token);
                const copyKey = `share:${link.token}`;
                const isRevoking = revokingToken === link.token;
                return (
                  <article
                    key={link.token}
                    className="rounded-xl p-3.5 space-y-2.5 text-xs"
                    style={{
                      background: "var(--spark-surface-2)",
                      border:
                        "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className="text-sm font-semibold truncate m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {link.label}
                        </p>
                        <p className="mono text-xs m-0 mt-0.5 tab-num" style={META}>
                          {link.token.slice(0, 18)}… · {link.createdAt.slice(0, 10)}
                        </p>
                      </div>
                      {link.revoked ? (
                        <span
                          className="shrink-0 mono text-xs px-1.5 py-0.5 rounded"
                          style={DANGER_GHOST_STYLE}
                        >
                          Revoked
                        </span>
                      ) : null}
                    </div>
                    <div
                      className="flex flex-wrap items-center gap-2 pt-2"
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      {!link.revoked ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void copyLink(url, copyKey)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                            style={OK_BANNER_STYLE}
                          >
                            {copiedCode === copyKey ? (
                              <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>
                              {copiedCode === copyKey ? "Copied" : "Copy link"}
                            </span>
                          </button>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="spark-btn-ghost !px-2 !py-1 !text-xs inline-flex items-center gap-1 no-underline"
                          >
                            <span>Open</span>
                            <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
                          </a>
                          {(ws.isBrandAdmin || ws.canEditBrandOps) && (
                            <button
                              type="button"
                              disabled={isRevoking || revokingSharedLink}
                              onClick={() =>
                                setPendingRevoke({
                                  kind: "sharedLink",
                                  token: link.token,
                                  label: link.label,
                                })
                              }
                              className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              style={DANGER_GHOST_STYLE}
                            >
                              <Trash2 size={11} strokeWidth={1.75} aria-hidden="true" />
                              <span>{isRevoking ? "Revoking…" : "Revoke"}</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <span style={META}>Access disabled</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr style={META}>
                    <th className="py-2 pr-3">Shared Resource</th>
                    <th className="py-2 pr-3">Token</th>
                    <th className="py-2 pr-3">Created</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sharedLinks.map((link) => {
                    const url = workspaceSharePublicUrl(link.token);
                    const copyKey = `share:${link.token}`;
                    const isRevoking = revokingToken === link.token;
                    return (
                      <tr
                        key={link.token}
                        style={{ borderTop: "1px solid var(--spark-border)" }}
                      >
                        <td className="py-2.5 pr-3">
                          <span className="font-medium">{link.label}</span>
                          {link.revoked ? (
                            <span
                              className="ml-2 mono text-xs px-1.5 py-0.5 rounded"
                              style={{
                                color: "var(--spark-flag-ink)",
                                border: "1px solid var(--spark-danger-border)",
                              }}
                            >
                              Revoked
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 mono text-xs" style={META}>
                          {link.token.slice(0, 18)}…
                        </td>
                        <td className="py-2.5 pr-3 mono tab-num" style={META}>
                          {link.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                            {!link.revoked ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void copyLink(url, copyKey)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                                  style={OK_BANNER_STYLE}
                                >
                                  {copiedCode === copyKey ? (
                                    <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                                  ) : (
                                    <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                                  )}
                                  <span>
                                    {copiedCode === copyKey ? "Copied" : "Copy link"}
                                  </span>
                                </button>
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="spark-btn-ghost !px-2 !py-1 !text-xs inline-flex items-center gap-1 no-underline"
                                >
                                  <span>Open</span>
                                  <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
                                </a>
                                {(ws.isBrandAdmin || ws.canEditBrandOps) && (
                                  <button
                                    type="button"
                                    disabled={isRevoking || revokingSharedLink}
                                    onClick={() =>
                                      setPendingRevoke({
                                        kind: "sharedLink",
                                        token: link.token,
                                        label: link.label,
                                      })
                                    }
                                    className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    style={DANGER_GHOST_STYLE}
                                  >
                                    <Trash2 size={11} strokeWidth={1.75} aria-hidden="true" />
                                    <span>{isRevoking ? "Revoking…" : "Revoke"}</span>
                                  </button>
                                )}
                              </>
                            ) : (
                              <span style={META}>Access disabled</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <p className="text-xs m-0" style={META}>
              No shared workspace links minted from this browser yet. Mint one above to share a read-only link.
            </p>
          )}

          {(ws.isBrandAdmin || ws.canEditBrandOps) && (
            <form
              className="flex flex-wrap items-center gap-2 pt-2"
              style={{ borderTop: "1px solid var(--spark-border)" }}
              onSubmit={(e) => {
                e.preventDefault();
                const clean = manualRevokeToken.trim();
                if (!clean) return;
                setRevokingToken(clean);
                commitRevokeSharedLink({
                  variables: { token: clean },
                  onCompleted: (res, errors) => {
                    setRevokingToken(null);
                    const out = res?.revokeWorkspaceSharedLink;
                    if (errors?.length || !out?.ok) {
                      setFeedback(
                        out?.error ||
                          errors?.[0]?.message ||
                          "Could not revoke token.",
                      );
                      return;
                    }
                    setManualRevokeToken("");
                    setSharedLinks((prev) => {
                      const updated = prev.map((item) =>
                        item.token === clean ? { ...item, revoked: true } : item,
                      );
                      if (tenantUuid) saveMintedSharedLinks(tenantUuid, updated);
                      return updated;
                    });
                    setFeedback(`Revoked shared link token ${clean.slice(0, 14)}….`);
                    bump();
                  },
                  onError: (err) => {
                    setRevokingToken(null);
                    setFeedback(err.message || "Could not revoke token.");
                  },
                });
              }}
            >
              <input
                type="text"
                value={manualRevokeToken}
                onChange={(e) => setManualRevokeToken(e.target.value)}
                placeholder="Revoke any previously shared token (wsl_…)"
                className="spark-input px-3 py-1.5 rounded-lg text-xs mono flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px]"
              />
              <button
                type="submit"
                disabled={!manualRevokeToken.trim() || revokingSharedLink}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={DANGER_GHOST_STYLE}
              >
                Revoke token
              </button>
            </form>
          )}
        </section>
      )}

      {/* Audit Log */}
      {sectionFilter === "all" && ws.auditLogs.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-base font-bold">
            Workspace Security & Permission Audit Trail
          </h2>
          <ul className="space-y-2 text-xs m-0 p-0 list-none">
            {ws.auditLogs.slice(0, 15).map((log) => (
              <li
                key={log.uuid}
                className="flex flex-wrap items-baseline justify-between gap-2 py-1.5"
                style={{ borderTop: "1px solid var(--spark-border)" }}
              >
                <span>
                  <strong
                    className="mono text-xs mr-2"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    {log.category}
                  </strong>
                  {log.summary}
                </span>
                <span className="mono text-xs" style={META}>
                  {log.actorEmail ?? "system"} · {log.createdAt.slice(0, 19).replace("T", " ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sectionFilter === "all" && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <ActivityComplianceFeed />
          </Suspense>
        </ErrorBoundary>
      )}
      {pendingRevoke ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker={
              pendingRevoke.kind === "provider"
                ? "Revoke agency"
                : pendingRevoke.kind === "member"
                  ? "Revoke access"
                  : "Revoke shared link"
            }
            title={
              pendingRevoke.kind === "provider"
                ? `Revoke ${pendingRevoke.name}?`
                : pendingRevoke.kind === "member"
                  ? `Revoke ${pendingRevoke.email}?`
                  : `Revoke "${pendingRevoke.label}"?`
            }
            body={
              pendingRevoke.kind === "provider"
                ? "All workspace access and field submission links for this agency will be revoked immediately."
                : pendingRevoke.kind === "member"
                  ? "This user will lose workspace access immediately and will need a new invite to return."
                  : "Anyone with this shared URL will immediately lose read-only access."
            }
            confirmLabel={
              pendingRevoke.kind === "provider"
                ? "Revoke agency"
                : pendingRevoke.kind === "member"
                  ? "Revoke member"
                  : "Revoke link"
            }
            busy={revokingProvider || revokingMember || revokingSharedLink}
            onConfirm={executePendingRevoke}
            onCancel={() => setPendingRevoke(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export const BrandWorkspacePage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [fetchKey, setFetchKey] = useState(0);
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceBody
        key={tenantId ?? "none"}
        fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
        refreshKey={fetchKey}
        bump={() => setFetchKey((k) => k + 1)}
      />
    </Suspense>
  );
};

export default BrandWorkspacePage;
