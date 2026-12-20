/**
 * Spark v2 — Client detail page.
 *
 * The click-through target for a row on the admin Clients list
 * (/clients). It composes the EXISTING per-tenant analytics cards —
 * the same ones the dashboards mount — plus a Brand Stakeholders &
 * Invites card scoped to the SPECIFIC client the admin tapped, NOT the
 * admin's own active workspace.
 */

import React, { lazy, Suspense, useMemo, useState } from "react";
import { graphql } from "react-relay";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import StatusChip from "@/shared/StatusChip";
import { LeafTabs } from "@/motion/LeafTabs";
import AskAiButton from "@/components/ai/AskAiButton";
import { askAiSubjectName } from "@/components/ai/askAiSubjectName";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { SetTenantRecapSkipEmailsMutation } from "@/api/mutations/SetTenantRecapSkipEmailsMutation";
import type { SetTenantRecapSkipEmailsMutation as SetTenantRecapSkipEmailsMutationType } from "@api/mutations/__generated__/SetTenantRecapSkipEmailsMutation.graphql";
import {
  describeUserActivation,
  resendUserInviteLink,
} from "@/components/pages/people/userActivationStatus";
import type { SparkClientDetailTenantQuery as TenantDetailQueryType } from "./__generated__/SparkClientDetailTenantQuery.graphql";

const TenantKpiCharts = lazy(() => import("@/components/ai/TenantKpiCharts"));
const TenantKpiComparison = lazy(
  () => import("@/components/ai/TenantKpiComparison"),
);
const WeeklySummaryCard = lazy(
  () => import("@/components/ai/WeeklySummaryCard"),
);
const TenantGoalsPanel = lazy(() => import("@/components/ai/TenantGoalsPanel"));
const TenantInsightsPanel = lazy(
  () => import("@/components/ai/TenantInsightsPanel"),
);
const TenantGeoHeatmap = lazy(() => import("@/components/ai/TenantGeoHeatmap"));
const TenantBaLeaderboard = lazy(
  () => import("@/components/ai/TenantBaLeaderboard"),
);
const InviteUserModal = lazy(
  () => import("@/components/pages/people/InviteUserModal"),
);
const CloseSalesAssistCard = lazy(() => import("./CloseSalesAssistCard"));
const DistributorAssignmentsPanel = lazy(
  () => import("./DistributorAssignmentsPanel"),
);
const BillingEntitiesPanel = lazy(() => import("./BillingEntitiesPanel"));
const WorkspacePreviewAndMarketsPanel = lazy(
  () => import("./WorkspacePreviewAndMarketsPanel"),
);

type ClientDetailTab = "overview" | "billing" | "insights";

function parseClientDetailTab(raw: string | null): ClientDetailTab {
  const norm = (raw ?? "").trim().toLowerCase();
  if (norm === "billing" || norm === "insights" || norm === "overview") {
    return norm;
  }
  return "overview";
}

const TenantDetailQuery = graphql`
  query SparkClientDetailTenantQuery($id: ID!) {
    tenant(id: $id) {
      id
      name
      slug
      requestUrlName
      recapSkipEmails
    }
  }
`;

type ClientDetailState = {
  clientName?: string;
  clientEmail?: string;
};

type UserNode = NonNullable<
  NonNullable<
    NonNullable<UsersQueryType["response"]["users"]>["edges"][number]
  >["node"]
>;

const displayName = (u: UserNode) =>
  [u.firstName, u.lastName].filter(Boolean).join(" ") ||
  u.email ||
  "(unnamed)";

const CardFallback: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="spark-card p-5 space-y-3"
    role="status"
    aria-busy="true"
    aria-label={label}
  >
    <div className="skeleton-block h-3 w-28 rounded" />
    <div className="skeleton-block h-5 w-48 rounded" />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
      <div className="skeleton-block h-16 rounded-xl" />
      <div className="skeleton-block h-16 rounded-xl" />
      <div className="skeleton-block h-16 rounded-xl" />
    </div>
  </div>
);

const ResolvedBrandHeader: React.FC<{
  tenantId: string;
  fallbackName?: string;
  clientEmail?: string;
  onResolvedName: (name: string) => void;
}> = ({ tenantId, fallbackName, clientEmail, onResolvedName }) => {
  const data = useLazyLoadQuery<TenantDetailQueryType>(
    TenantDetailQuery,
    { id: tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const resolvedName =
    data?.tenant?.name?.trim() || fallbackName?.trim() || "Client";

  React.useEffect(() => {
    if (data?.tenant?.name?.trim()) {
      onResolvedName(data.tenant.name.trim());
    }
  }, [data?.tenant?.name, onResolvedName]);

  const costHref = `/campaign-cost?client=${encodeURIComponent(resolvedName)}`;
  const pnlHref = `/pnl?client=${encodeURIComponent(resolvedName)}`;
  const billingHref = `/billing?client=${encodeURIComponent(tenantId)}&brand=${encodeURIComponent(resolvedName)}`;

  return (
    <SparkPageHeader
      eyebrow="Client Workspace"
      title={resolvedName}
      support={
        clientEmail
          ? `${clientEmail} · stakeholders, program performance & field team.`
          : "Stakeholders, program performance, insights & field team."
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Link to={billingHref} className="spark-btn-ghost !py-1.5 !px-3 !text-xs">
            Billing
          </Link>
          <Link to={pnlHref} className="spark-btn-ghost !py-1.5 !px-3 !text-xs">
            Event P&amp;L
          </Link>
          <Link to={costHref} className="spark-btn-ghost !py-1.5 !px-3 !text-xs">
            Campaign cost
          </Link>
          <AskAiButton
            tenantId={tenantId}
            tenantName={askAiSubjectName(resolvedName)}
          />
        </div>
      }
    />
  );
};

const ClientStakeholdersBody: React.FC<{
  tenantId: string;
  fetchKey: number;
  onOpenInvite: () => void;
}> = ({ tenantId, fetchKey, onOpenInvite }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());

  const data = useLazyLoadQuery<UsersQueryType>(
    UsersQuery,
    { filters: { tenantId }, first: 500 },
    { fetchPolicy: "store-and-network", fetchKey },
  );

  const clientUsers = useMemo(() => {
    return (data?.users?.edges ?? [])
      .map((e) => e?.node)
      .filter((n): n is UserNode => Boolean(n))
      .filter((u) => (u.role?.name ?? "").toLowerCase() === "client");
  }, [data]);

  const handleResend = async (u: UserNode) => {
    if (!u.email) return;
    setResendingId(u.id);
    try {
      const msg = await resendUserInviteLink(u.email);
      showAlert(msg, "success");
      setSentIds((prev) => new Set(prev).add(u.id));
    } catch (e) {
      showAlert(`Couldn't resend invite: ${(e as Error).message}`, "error");
    } finally {
      setResendingId(null);
    }
  };

  return (
    <>
    <section
      className="spark-card p-5 space-y-4"
      aria-label="Brand stakeholders"
    >
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p
            className="mono text-[11px]"
            style={{
              letterSpacing: "0.16em",
              color: "var(--spark-text-meta)",
            }}
          >
            CLIENT LOGINS · {clientUsers.length}
          </p>
          <h2
            className="display text-xl font-bold mt-1"
            style={{ letterSpacing: "-0.02em" }}
          >
            Brand stakeholders
          </h2>
        </div>
        <SparkPrimaryButton onClick={onOpenInvite}>
          + Invite client
        </SparkPrimaryButton>
      </div>

      {clientUsers.length === 0 ? (
        <SparkEmptyState
          title="No client logins on this workspace yet"
          body="Invite brand contacts to give them access to requests, recaps, and the Account Map."
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {clientUsers.map((u) => {
            const activation = describeUserActivation({
              lastLogin: u.lastLogin,
              passwordSet: u.passwordSet,
            });
            const busy = resendingId === u.id;
            const justSent = sentIds.has(u.id);
            return (
              <div
                key={u.id}
                className="rounded-xl p-3.5 flex flex-col justify-between gap-3"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="spark-avatar shrink-0"
                    style={{
                      width: 36,
                      height: 36,
                      fontSize: 13,
                    }}
                  >
                    {(
                      (u.firstName?.[0] ?? "") + (u.lastName?.[0] ?? "")
                    ).toUpperCase() ||
                      (u.email?.[0] ?? "?").toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">
                      {displayName(u)}
                    </p>
                    <p
                      className="text-xs truncate"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {u.email ?? "—"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <StatusChip
                    small
                    tone={
                      activation.state === "active"
                        ? "done"
                        : activation.state === "password_set"
                          ? "progress"
                          : "attention"
                    }
                  >
                    {activation.label}
                  </StatusChip>

                  {u.email ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResend(u)}
                      className="mono text-[11px] px-2.5 py-1 rounded-lg transition"
                      style={{
                        letterSpacing: "0.12em",
                        border: "1px solid var(--spark-border)",
                        background: "transparent",
                        color: justSent
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                        opacity: busy ? 0.55 : 1,
                        cursor: busy ? "not-allowed" : "pointer",
                      }}
                    >
                      {busy
                        ? "SENDING…"
                        : justSent
                          ? "INVITE SENT"
                          : "RESEND INVITE"}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
      <Suspense fallback={null}>
        <DistributorAssignmentsPanel
          tenantId={tenantId}
          stakeholders={clientUsers.map((u) => ({
            id: String(u.id),
            name: displayName(u),
            email: u.email ?? "",
          }))}
        />
      </Suspense>
    </>
  );
};

const RecapSkipEmailsCard: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const data = useLazyLoadQuery<TenantDetailQueryType>(
    TenantDetailQuery,
    { id: tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const serverEmails = data?.tenant?.recapSkipEmails ?? "";
  const [draft, setDraft] = useState(serverEmails);
  const [syncedFrom, setSyncedFrom] = useState(serverEmails);
  if (serverEmails !== syncedFrom) {
    setSyncedFrom(serverEmails);
    setDraft(serverEmails);
  }
  const [commitSkipEmails, saving] =
    useMutation<SetTenantRecapSkipEmailsMutationType>(
      SetTenantRecapSkipEmailsMutation,
    );

  const handleSave = () => {
    commitSkipEmails({
      variables: { tenantId, emails: draft.trim() },
      onCompleted: (resp, errors) => {
        if (errors?.length || !resp.setTenantRecapSkipEmails) {
          showAlert(
            errors?.[0]?.message || "Could not update recap skip-email list.",
            "error",
          );
          return;
        }
        showAlert("Recap email suppression list saved.", "success");
      },
      onError: () => {
        showAlert("Could not update recap skip-email list.", "error");
      },
    });
  };

  return (
    <section
      className="spark-card p-5 space-y-3"
      aria-label="Recap email suppression list"
    >
      <div>
        <p className="spark-eyebrow">Notifications</p>
        <h2 className="display text-lg font-semibold mt-0.5">
          Recap skip-email list
        </h2>
        <p
          className="text-xs mt-1"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Comma-separated email addresses excluded from automatic recap-approved emails for this brand.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="ops-skip@brand.com, test@brand.com"
          aria-label="Recap skip email addresses"
          className="spark-input flex-1 rounded-lg px-3 py-2 text-sm"
        />
        <SparkPrimaryButton
          onClick={handleSave}
          disabled={saving || draft.trim() === serverEmails.trim()}
        >
          {saving ? "Saving…" : "Save list"}
        </SparkPrimaryButton>
      </div>
    </section>
  );
};

const Inner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = (location.state as ClientDetailState | null) ?? null;

  const fallbackName = state?.clientName?.trim() || "";
  const clientEmail = state?.clientEmail?.trim() || "";
  const [brandName, setBrandName] = useState<string>(fallbackName);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [rosterKey, setRosterKey] = useState(0);

  const activeTab = parseClientDetailTab(searchParams.get("tab"));
  const setActiveTab = (next: ClientDetailTab) => {
    const updated = new URLSearchParams(searchParams);
    if (next === "overview") updated.delete("tab");
    else updated.set("tab", next);
    setSearchParams(updated, { replace: true });
  };

  return (
    <div className="space-y-6 max-w-7xl">
      <Link
        to="/clients"
        className="mono text-[11px] inline-flex items-center gap-1"
        style={{
          letterSpacing: "0.16em",
          color: "var(--spark-text-meta)",
        }}
      >
        ← ALL CLIENTS
      </Link>

      <Suspense
        fallback={
          <SparkPageHeader
            eyebrow="Client Workspace"
            title={fallbackName || "Client workspace"}
          />
        }
      >
        <ResolvedBrandHeader
          tenantId={tenantId}
          fallbackName={fallbackName}
          clientEmail={clientEmail}
          onResolvedName={setBrandName}
        />
      </Suspense>

      <div data-testid="client-detail-tabs">
        <LeafTabs
          size="sm"
          ariaLabel="Client workspace sections"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { key: "overview", label: "Overview" },
            { key: "billing", label: "Account & Billing" },
            { key: "insights", label: "Insights & Field" },
          ]}
        />
      </div>

      {activeTab === "overview" ? (
        <div className="space-y-6" data-testid="client-detail-tab-overview">
          <Suspense fallback={<CardFallback label="Loading program KPIs" />}>
            <TenantKpiCharts tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading period comparison" />}>
            <TenantKpiComparison tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading weekly summary" />}>
            <WeeklySummaryCard tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading goals" />}>
            <TenantGoalsPanel tenantId={tenantId} />
          </Suspense>
        </div>
      ) : activeTab === "billing" ? (
        <div className="space-y-6" data-testid="client-detail-tab-billing">
          <Suspense fallback={<CardFallback label="Loading brand stakeholders" />}>
            <ClientStakeholdersBody
              tenantId={tenantId}
              fetchKey={rosterKey}
              onOpenInvite={() => setInviteOpen(true)}
            />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading billing entities" />}>
            <BillingEntitiesPanel tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading Close CRM Sales Assist" />}>
            <CloseSalesAssistCard
              tenantId={tenantId}
              brandName={brandName || fallbackName || undefined}
            />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading recap notification controls" />}>
            <RecapSkipEmailsCard tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading workspace controls" />}>
            <WorkspacePreviewAndMarketsPanel
              tenantId={tenantId}
              brandName={brandName || fallbackName || undefined}
            />
          </Suspense>
        </div>
      ) : (
        <div className="space-y-6" data-testid="client-detail-tab-insights">
          <Suspense fallback={<CardFallback label="Loading insights" />}>
            <TenantInsightsPanel tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading geographic performance" />}>
            <TenantGeoHeatmap tenantId={tenantId} />
          </Suspense>

          <Suspense fallback={<CardFallback label="Loading field team" />}>
            <TenantBaLeaderboard tenantId={tenantId} />
          </Suspense>
        </div>
      )}

      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteUserModal
            role="client"
            lockedTenantId={tenantId}
            lockedTenantName={brandName || fallbackName || undefined}
            onInvited={() => setRosterKey((k) => k + 1)}
            onClose={() => setInviteOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};

export default function SparkClientDetail() {
  const { isAdmin } = useSparkRole();
  const { tenantId } = useParams<{ tenantId: string }>();

  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl">
          <h1 className="display text-3xl font-bold">Admin only.</h1>
          <p className="mt-2" style={{ color: "var(--spark-text-meta)" }}>
            The client detail page is a Spark Admin surface.
          </p>
        </div>
      </Layout>
    );
  }

  if (!tenantId) {
    return (
      <Layout>
        <div className="max-w-2xl space-y-3">
          <h1 className="display text-3xl font-bold">Client not found.</h1>
          <p style={{ color: "var(--spark-text-meta)" }}>
            This link is missing a client reference.
          </p>
          <Link
            to="/clients"
            className="mono text-[11px] inline-flex items-center gap-1"
            style={{
              letterSpacing: "0.16em",
              color: "var(--spark-ok-ink)",
            }}
          >
            ← ALL CLIENTS
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Inner tenantId={tenantId} />
    </Layout>
  );
}
