import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Check, Copy, ExternalLink, Link2, Trash2 } from "lucide-react";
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
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN_STYLE = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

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
    className="space-y-6 max-w-6xl"
  >
    <div className="space-y-2">
      <div className="skeleton-block h-3 w-48 rounded" />
      <div className="skeleton-block h-7 w-72 rounded-md" />
      <div className="skeleton-block h-3.5 w-56 rounded" />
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

  return (
    <div className="space-y-6 max-w-6xl">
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                className="px-3 py-2 rounded-xl text-sm"
                style={FIELD_STYLE}
              />
              <input
                type="email"
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                placeholder="ops@agency.com"
                className="px-3 py-2 rounded-xl text-sm"
                style={FIELD_STYLE}
              />
            </div>
            <button
              type="submit"
              disabled={registering}
              className="px-4 py-2 rounded-xl text-xs font-bold"
              style={PRIMARY_BTN_STYLE}
            >
              + Add Provider
            </button>
          </form>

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
                className="px-3 py-2 rounded-xl text-sm"
                style={FIELD_STYLE}
              />
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value)}
                className="px-3 py-2 rounded-xl text-sm"
                style={FIELD_STYLE}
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
                className="w-full px-3 py-2 rounded-xl text-sm"
                style={FIELD_STYLE}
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
              className="px-4 py-2 rounded-xl text-xs font-bold"
              style={PRIMARY_BTN_STYLE}
            >
              Send Workspace Invite
            </button>
          </form>
        </div>
      )}

      {/* Providers & Combined-Reporting Source Inclusion */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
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
          <div className="overflow-x-auto">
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
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                          style={{
                            color: "var(--spark-flag-ink, #a8340f)",
                            border: "1px solid rgba(239,90,42,0.4)",
                          }}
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
        )}
      </section>

      {/* Program / Visit Assignments + Mobile Field Links */}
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
              className="px-3 py-2 rounded-xl text-xs"
              style={FIELD_STYLE}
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
              className="px-3 py-2 rounded-xl text-xs"
              style={FIELD_STYLE}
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
              className="px-3 py-2 rounded-xl text-xs"
              style={FIELD_STYLE}
            />
            <input
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              placeholder="Briefing / store instructions"
              className="px-3 py-2 rounded-xl text-xs"
              style={FIELD_STYLE}
            />
            <button
              type="submit"
              disabled={assigning}
              className="px-3 py-2 rounded-xl text-xs font-bold"
              style={PRIMARY_BTN_STYLE}
            >
              + Assign Program
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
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
                          className="px-2.5 py-1 rounded-lg mono text-xs font-semibold"
                          style={OK_BANNER_STYLE}
                        >
                          {copiedCode === a.uuid
                            ? "Copied!"
                            : `Copy ${a.submissionCode}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyLink(walkupUrl, `${a.uuid}-w`)}
                          className="px-2 py-1 rounded-lg text-[11px]"
                          style={FIELD_STYLE}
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
                            className="px-2.5 py-1 rounded-lg font-semibold"
                            style={PRIMARY_BTN_STYLE}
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
                            className="px-2.5 py-1 rounded-lg font-semibold"
                            style={{ color: "var(--spark-flag-ink, #a8340f)", ...BORDER }}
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

      {/* Active Members & Approvers */}
      {ws.canViewConsolidated && (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-lg font-bold">
            Workspace Members & Designated Approvers
          </h2>
          <div className="overflow-x-auto">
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
                        <div className="mono text-[11px]" style={META}>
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
                              className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
                              style={{
                                color: "var(--spark-flag-ink, #a8340f)",
                                border: "1px solid rgba(239,90,42,0.35)",
                              }}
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
      {ws.isBrandAdmin && ws.invitations.length > 0 && (
        <section className="spark-card p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="display text-lg font-bold">
              Pending Workspace Invitations
            </h2>
            <span className="text-xs mono tab-num" style={META}>
              {ws.invitations.length} pending
            </span>
          </div>
          <div className="overflow-x-auto">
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                          style={FIELD_STYLE}
                        >
                          {copiedCode === key ? (
                            <Check size={12} aria-hidden="true" />
                          ) : (
                            <Copy size={12} aria-hidden="true" />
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
      {(ws.isBrandAdmin || ws.canEditBrandOps || ws.canViewConsolidated) && (
        <section className="spark-card p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="display text-lg font-bold flex items-center gap-2">
                <Link2 size={16} aria-hidden="true" />
                <span>Shared Workspace Links</span>
              </h2>
              <p className="text-xs mt-0.5" style={META}>
                Mint revocable read-only links on client.igniteproductions.co (/workspace-share/:token) for buyers or leadership.
              </p>
            </div>
            <span className="text-xs mono tab-num" style={META}>
              {sharedLinks.filter((l) => !l.revoked).length} active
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
              className="px-3 py-2 rounded-xl text-xs"
              style={FIELD_STYLE}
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
                  className="px-3 py-2 rounded-xl text-xs sm:col-span-2"
                  style={FIELD_STYLE}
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
                  className="px-3 py-2 rounded-xl text-xs sm:col-span-2 mono"
                  style={FIELD_STYLE}
                />
              )
            ) : (
              <div
                className="px-3 py-2 rounded-xl text-xs sm:col-span-2 flex items-center"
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
              className="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              style={PRIMARY_BTN_STYLE}
            >
              {creatingSharedLink ? "Minting…" : "+ Mint Shared Link"}
            </button>
          </form>

          {sharedLinks.length > 0 ? (
            <div className="overflow-x-auto">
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
                              className="ml-2 mono text-[10px] uppercase px-1.5 py-0.5 rounded"
                              style={{
                                color: "var(--spark-flag-ink, #a8340f)",
                                border: "1px solid rgba(239,90,42,0.35)",
                              }}
                            >
                              Revoked
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 mono text-[11px]" style={META}>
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
                                    <Check size={12} aria-hidden="true" />
                                  ) : (
                                    <Copy size={12} aria-hidden="true" />
                                  )}
                                  <span>
                                    {copiedCode === copyKey ? "Copied" : "Copy link"}
                                  </span>
                                </button>
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs no-underline"
                                  style={FIELD_STYLE}
                                >
                                  <span>Open</span>
                                  <ExternalLink size={11} aria-hidden="true" />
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
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                                    style={{
                                      color: "var(--spark-flag-ink, #a8340f)",
                                      border: "1px solid rgba(239,90,42,0.35)",
                                    }}
                                  >
                                    <Trash2 size={11} aria-hidden="true" />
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
                className="px-3 py-1.5 rounded-lg text-xs mono flex-1 min-w-[220px]"
                style={FIELD_STYLE}
              />
              <button
                type="submit"
                disabled={!manualRevokeToken.trim() || revokingSharedLink}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  color: "var(--spark-flag-ink, #a8340f)",
                  border: "1px solid rgba(239,90,42,0.35)",
                }}
              >
                Revoke token
              </button>
            </form>
          )}
        </section>
      )}

      {/* Audit Log */}
      {ws.auditLogs.length > 0 && (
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
                    className="mono text-[11px] uppercase mr-2"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    {log.category}
                  </strong>
                  {log.summary}
                </span>
                <span className="mono text-[11px]" style={META}>
                  {log.actorEmail ?? "system"} · {log.createdAt.slice(0, 19).replace("T", " ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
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
