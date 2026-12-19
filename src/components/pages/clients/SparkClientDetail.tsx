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
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import { LeafTabs } from "@/motion/LeafTabs";
import AskAiButton from "@/components/ai/AskAiButton";
import { askAiSubjectName } from "@/components/ai/askAiSubjectName";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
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

  return (
    <div className="flex items-end justify-between flex-wrap gap-3">
      <div className="min-w-0">
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-text-meta)",
          }}
        >
          CLIENT WORKSPACE
        </p>
        <h1
          className="display text-4xl font-bold mt-2 truncate"
          style={{ letterSpacing: "-0.04em" }}
        >
          {resolvedName}
        </h1>
        <p className="mt-2" style={{ color: "var(--spark-text-meta)" }}>
          {clientEmail
            ? `${clientEmail} · stakeholders, program performance & field team.`
            : "Stakeholders, program performance, insights & field team."}
        </p>
      </div>
      <AskAiButton
        tenantId={tenantId}
        tenantName={askAiSubjectName(resolvedName)}
      />
    </div>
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
            className="mono text-[10px]"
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
                    className="display font-bold shrink-0"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "rgba(var(--spark-ink-rgb),0.08)",
                      display: "grid",
                      placeItems: "center",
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
                  <span
                    className="mono text-[10px]"
                    style={{
                      letterSpacing: "0.12em",
                      color: activation.tone,
                      border: `1px solid ${activation.tone}`,
                      padding: "2px 8px",
                      borderRadius: 999,
                    }}
                  >
                    {activation.label.toUpperCase()}
                  </span>

                  {u.email ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResend(u)}
                      className="mono text-[10px] px-2.5 py-1 rounded-lg transition"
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
        className="mono text-[10px] inline-flex items-center gap-1"
        style={{
          letterSpacing: "0.16em",
          color: "var(--spark-text-meta)",
        }}
      >
        ← ALL CLIENTS
      </Link>

      <Suspense
        fallback={
          <div className="flex items-end justify-between flex-wrap gap-3">
            <div className="min-w-0">
              <p
                className="mono text-[10px]"
                style={{
                  letterSpacing: "0.18em",
                  color: "var(--spark-text-meta)",
                }}
              >
                CLIENT WORKSPACE
              </p>
              <h1
                className="display text-4xl font-bold mt-2 truncate"
                style={{ letterSpacing: "-0.04em" }}
              >
                {fallbackName || "Client workspace"}
              </h1>
            </div>
          </div>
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
            className="mono text-[10px] inline-flex items-center gap-1"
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
