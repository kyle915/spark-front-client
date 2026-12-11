/**
 * Spark v2 — Clients & Cross-Brand Stakeholder Access Directory (/clients).
 *
 * Gives Ignite admins both:
 *   1. `Brands` — every brand workspace card enriched with live stakeholder
 *      and awaiting-sign-in counts, opening `/clients/:tenantId`.
 *   2. `All Stakeholders` — instant cross-brand search & access matrix across
 *      all active brands (`Multi-brand`, `Awaiting sign-in`, `Active`), brand
 *      chips per person, and 1-click `Resend invite`.
 */

import React, { lazy, Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import Layout from "@/layout/Layout";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useProgressiveSlice } from "@/hooks/useProgressiveSlice";
import { ClientsQuery } from "@/api/queries/ClientsQuery";
import type { ClientsQuery as ClientsQueryType } from "@api/queries/__generated__/ClientsQuery.graphql";
import { AdminClientDirectoryQuery } from "@/api/queries/AdminClientDirectoryQuery";
import type { AdminClientDirectoryQuery as DirectoryQueryType } from "@api/queries/__generated__/AdminClientDirectoryQuery.graphql";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import {
  describeUserActivation,
  resendUserInviteLink,
} from "@/components/pages/people/userActivationStatus";
import {
  buildBrandCountsLookup,
  filterClientDirectoryStakeholders,
  formatStakeholderDisplayName,
  type StakeholderFilterMode,
} from "./clientDirectoryHelpers";

const InviteUserModal = lazy(
  () => import("@/components/pages/people/InviteUserModal"),
);
const SalesAssistOverviewPanel = lazy(() =>
  import("./CloseSalesAssistCard").then((m) => ({
    default: m.SalesAssistOverviewPanel,
  })),
);

type ClientNode = NonNullable<
  NonNullable<
    NonNullable<ClientsQueryType["response"]["clients"]>["edges"][number]
  >["node"]
>;

type ClientsViewTab = "brands" | "stakeholders" | "sales_assist";

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { tenantId: activeTenantId, setTenantId } = useAuthStore();
  const [viewTab, setViewTab] = useState<ClientsViewTab>("brands");
  const [search, setSearch] = useState("");
  const [stakeholderFilter, setStakeholderFilter] =
    useState<StakeholderFilterMode>("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resendingEmail, setResendingEmail] = useState<string | null>(null);
  const [resentEmail, setResentEmail] = useState<string | null>(null);

  // Deliberately cross-workspace (`filters: {}`): "Brands you serve" is an
  // admin directory across all client workspaces, so having one brand active
  // in the sidebar switcher must not collapse this page down to 1 brand.
  const data = useLazyLoadQuery<ClientsQueryType>(
    ClientsQuery,
    { filters: {}, first: 500 },
    { fetchPolicy: "store-or-network" },
  );

  const directoryData = useLazyLoadQuery<DirectoryQueryType>(
    AdminClientDirectoryQuery,
    {},
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );

  const directory = directoryData.adminClientDirectory;
  const brandCountsMap = useMemo(
    () => buildBrandCountsLookup(directory.brandCounts),
    [directory.brandCounts],
  );

  const clients = useMemo<ClientNode[]>(() => {
    return (data?.clients?.edges ?? [])
      .map((e) => e?.node)
      .filter((n): n is ClientNode => Boolean(n));
  }, [data]);
  const totalClients = data?.clients?.totalCount ?? clients.length;
  const clientsTruncated = totalClients > clients.length;

  const filteredBrands = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q),
    );
  }, [clients, search]);

  const filteredStakeholders = useMemo(
    () =>
      filterClientDirectoryStakeholders(directory.stakeholders, {
        search,
        mode: stakeholderFilter,
      }),
    [directory.stakeholders, search, stakeholderFilter],
  );

  const handleResend = async (email: string) => {
    if (!email || resendingEmail) return;
    setResendingEmail(email);
    try {
      const msg = await resendUserInviteLink(email);
      setResentEmail(email);
      showAlert(msg, "success");
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't resend invite.",
        "error",
      );
    } finally {
      setResendingEmail(null);
    }
  };

  const activeStakeholderCount = useMemo(
    () => directory.stakeholders.filter((s) => Boolean(s.lastLogin)).length,
    [directory.stakeholders],
  );
  const stakeholderSlice = useProgressiveSlice(filteredStakeholders, {
    initial: 60,
    step: 60,
    resetKey: `${search}:${stakeholderFilter}:${filteredStakeholders.length}`,
  });

  return (
    <div className="space-y-6 w-full max-w-[1600px] spark-fade-in">
      <SparkPageHeader
        eyebrow={`Clients · ${clients.length} brands · ${directory.totalStakeholders} stakeholders`}
        title="Brands you serve"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <SparkGhostButton onClick={() => setInviteOpen(true)}>
              + Invite client
            </SparkGhostButton>
            <SparkPrimaryButton onClick={() => navigate("/clients/new")}>
              + New client
            </SparkPrimaryButton>
          </div>
        }
      />

      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          ariaLabel="Client portfolio summary"
          items={[
            {
              key: "brands",
              label: "Active brands",
              figure: clients.length.toLocaleString("en-US"),
              note: "client workspaces",
            },
            {
              key: "members",
              label: "Total members",
              figure: directory.totalStakeholders.toLocaleString("en-US"),
              note: `${directory.multiBrandCount} multi-brand`,
            },
            {
              key: "activated",
              label: "Activated",
              figure: activeStakeholderCount.toLocaleString("en-US"),
              note: "signed in",
            },
            {
              key: "pending",
              label: "Pending invites",
              figure: directory.awaitingSignInCount.toLocaleString("en-US"),
              note: "awaiting first login",
            },
          ]}
        />
      </div>

      {/* Segmented switcher: Brands vs All Stakeholders */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Client directory views"
          className="inline-flex rounded-xl p-1 gap-1"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "brands"}
            onClick={() => setViewTab("brands")}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
            style={{
              background:
                viewTab === "brands" ? "var(--spark-surface)" : "transparent",
              color:
                viewTab === "brands"
                  ? "var(--spark-text)"
                  : "var(--spark-text-meta)",
            }}
          >
            Brands ({clients.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "stakeholders"}
            onClick={() => setViewTab("stakeholders")}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition inline-flex items-center gap-1.5"
            style={{
              background:
                viewTab === "stakeholders"
                  ? "var(--spark-surface)"
                  : "transparent",
              color:
                viewTab === "stakeholders"
                  ? "var(--spark-text)"
                  : "var(--spark-text-meta)",
            }}
          >
            <span>All Stakeholders ({directory.totalStakeholders})</span>
            {directory.awaitingSignInCount > 0 ? (
              <span
                className="mono text-[10px] px-1.5 py-0.5 rounded-full"
                style={{
                  background: "var(--spark-warn-badge-bg)",
                  color: "var(--spark-warn-badge-ink)",
                }}
              >
                {directory.awaitingSignInCount} pending
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === "sales_assist"}
            onClick={() => setViewTab("sales_assist")}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
            style={{
              background:
                viewTab === "sales_assist"
                  ? "var(--spark-surface)"
                  : "transparent",
              color:
                viewTab === "sales_assist"
                  ? "var(--spark-text)"
                  : "var(--spark-text-meta)",
            }}
          >
            Sales Assist
          </button>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            viewTab === "brands"
              ? "Search brands by name or email…"
              : "Search stakeholders by name, email, or brand…"
          }
          className="w-full sm:w-80 rounded-xl text-sm"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
            padding: "0.65rem 0.9rem",
          }}
        />
      </div>

      {viewTab === "brands" ? (
        <>
          {clientsTruncated && (
            <p
              className="text-xs px-4 py-3 rounded-xl max-w-md"
              style={{
                background: "var(--spark-warn-bg)",
                border: "1px solid var(--spark-warn-border)",
                color: "var(--spark-text-secondary)",
              }}
              role="status"
            >
              Showing the first {clients.length} of {totalClients} clients — this
              list is capped, so search only applies to the loaded{" "}
              {clients.length}. Clients beyond the cap are not shown.
            </p>
          )}

          {filteredBrands.length === 0 ? (
            clients.length === 0 ? (
              <SparkEmptyState
                title="No clients in this workspace yet"
                body="Use + New client to add one."
              />
            ) : (
              <SparkEmptyState title="No matches." />
            )
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredBrands.map((c) => {
                const counts =
                  brandCountsMap.get(String(c.tenantId)) ??
                  (c.name
                    ? brandCountsMap.get(`name:${c.name.trim().toLowerCase()}`)
                    : undefined);
                const stakeholderTotal = counts?.stakeholderCount ?? 0;
                const awaitingTotal = counts?.awaitingSignInCount ?? 0;
                const isCurrentWorkspace =
                  String(activeTenantId ?? "") === String(c.tenantId ?? "");
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      navigate(`/clients/${c.tenantId}`, {
                        state: { clientName: c.name, clientEmail: c.email },
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        navigate(`/clients/${c.tenantId}`, {
                          state: { clientName: c.name, clientEmail: c.email },
                        });
                      }
                    }}
                    className="spark-card hov p-5 text-left flex flex-col justify-between gap-3"
                    style={{
                      background: "var(--spark-surface)",
                      cursor: "pointer",
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="display font-bold shrink-0"
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: "rgba(var(--spark-accent-rgb),0.12)",
                          color: "var(--spark-ok-ink)",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 13,
                        }}
                      >
                        {(c.name ?? "?").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm truncate">
                          {c.name ?? "(unnamed)"}
                        </p>
                        <p
                          className="text-xs truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {c.email ?? "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="mono text-[10px] px-2 py-0.5 rounded-full"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color:
                              stakeholderTotal > 0
                                ? "var(--spark-text-secondary)"
                                : "var(--spark-text-meta)",
                          }}
                        >
                          {stakeholderTotal}{" "}
                          {stakeholderTotal === 1
                            ? "stakeholder"
                            : "stakeholders"}
                        </span>
                        {awaitingTotal > 0 ? (
                          <span
                            className="mono text-[10px] px-2 py-0.5 rounded-full"
                            style={{
                              background: "var(--spark-warn-bg)",
                              border: "1px solid var(--spark-warn-border)",
                              color: "var(--spark-warn-badge-ink)",
                            }}
                          >
                            {awaitingTotal} awaiting sign-in
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {c.tenantId ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTenantId(String(c.tenantId));
                              showAlert(
                                `Switched active workspace to ${c.name ?? "brand"}.`,
                                "success",
                              );
                            }}
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-md cursor-pointer transition hover:opacity-85"
                            style={{
                              background: isCurrentWorkspace
                                ? "var(--spark-ok-bg)"
                                : "var(--spark-surface-2)",
                              color: isCurrentWorkspace
                                ? "var(--spark-ok-ink)"
                                : "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            {isCurrentWorkspace ? "Active" : "Switch workspace"}
                          </button>
                        ) : null}
                        <span
                          className="mono text-[10px]"
                          style={{
                            letterSpacing: "0.16em",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          VIEW
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : viewTab === "sales_assist" ? (
        <Suspense
          fallback={
            <div
              className="spark-card p-8 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading Close CRM Sales Assist…
            </div>
          }
        >
          <SalesAssistOverviewPanel
            onOpenBrand={(tid, bName) =>
              navigate(`/clients/${tid}`, { state: { clientName: bName } })
            }
          />
        </Suspense>
      ) : (
        <div className="space-y-4">
          {/* Stakeholder filter pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  key: "all" as const,
                  label: `All (${directory.totalStakeholders})`,
                },
                {
                  key: "multi" as const,
                  label: `Multi-brand (${directory.multiBrandCount})`,
                },
                {
                  key: "awaiting" as const,
                  label: `Awaiting sign-in (${directory.awaitingSignInCount})`,
                },
                {
                  key: "active" as const,
                  label: `Active (${activeStakeholderCount})`,
                },
              ] satisfies { key: StakeholderFilterMode; label: string }[]
            ).map((pill) => {
              const active = stakeholderFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStakeholderFilter(pill.key)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition"
                  style={{
                    background: active
                      ? "var(--spark-lime)"
                      : "var(--spark-surface)",
                    color: active
                      ? "var(--spark-on-accent)"
                      : "var(--spark-text-secondary)",
                    border: active
                      ? "1px solid transparent"
                      : "1px solid var(--spark-border)",
                  }}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {filteredStakeholders.length === 0 ? (
            <SparkEmptyState
              title="No matching client stakeholders"
              body="Try clearing the filter or invite a new client above."
            />
          ) : (
            <div
              className="spark-card divide-y"
              style={{ borderColor: "var(--spark-border)" }}
            >
              {stakeholderSlice.items.map((person) => {
                const activation = describeUserActivation({
                  lastLogin: person.lastLogin,
                  passwordSet: person.passwordSet,
                });
                const busy = resendingEmail === person.email;
                const justSent = resentEmail === person.email;
                const isMulti = person.brands.length > 1;
                return (
                  <div
                    key={person.email}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                    style={{ borderColor: "var(--spark-border)" }}
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm truncate">
                          {formatStakeholderDisplayName(person)}
                        </span>
                        <span
                          className="text-xs truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {person.email}
                        </span>
                        {isMulti ? (
                          <span
                            className="mono text-[10px] px-2 py-0.5 rounded-full font-semibold"
                            style={{
                              background: "rgba(95,184,239,0.14)",
                              border: "1px solid rgba(95,184,239,0.35)",
                              color: "var(--spark-sky)",
                            }}
                          >
                            MULTI-BRAND · {person.brands.length}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {person.brands.map((b) => (
                          <button
                            key={`${person.email}:${b.tenantId}`}
                            type="button"
                            onClick={() =>
                              navigate(`/clients/${b.tenantId}`, {
                                state: { clientName: b.tenantName },
                              })
                            }
                            className="text-xs px-2.5 py-0.5 rounded-lg cursor-pointer transition hover:opacity-85"
                            style={{
                              background: "var(--spark-surface-2)",
                              border: "1px solid var(--spark-border)",
                              color: "var(--spark-text)",
                            }}
                            title={`Open ${b.tenantName}`}
                          >
                            {b.tenantName} →
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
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

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResend(person.email)}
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
                    </div>
                  </div>
                );
              })}
              {stakeholderSlice.hasMore ? (
                <div
                  ref={stakeholderSlice.sentinelRef}
                  className="p-4 flex justify-center"
                >
                  <button
                    type="button"
                    onClick={stakeholderSlice.showMore}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition"
                    style={{
                      border: "1px solid var(--spark-border)",
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    Show more ({stakeholderSlice.remaining} remaining)
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {inviteOpen ? (
        <Suspense fallback={null}>
          <InviteUserModal
            role="client"
            onClose={() => setInviteOpen(false)}
            onInvited={() => setRefreshKey((k) => k + 1)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default function SparkClients() {
  const { isAdmin } = useSparkRole();
  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl">
          <h1 className="display text-3xl font-bold">Admin only.</h1>
          <p
            className="mt-2"
            style={{ color: "var(--spark-text-meta)" }}
          >
            The Clients page is a Spark Admin surface.
          </p>
        </div>
      </Layout>
    );
  }
  return (
    <Layout>
      <Suspense
        fallback={
          <div
            className="text-xs py-12"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading clients…
          </div>
        }
      >
        <Inner />
      </Suspense>
    </Layout>
  );
}
