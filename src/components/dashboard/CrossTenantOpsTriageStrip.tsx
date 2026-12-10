import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import useSparkRole from "@/hooks/useSparkRole";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import { useAuthStore } from "@/store/authStore";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";

export interface OpsTriageBrandRow extends SwitchableTenant {
  pendingApprovals: number;
  overdueApprovals72h: number;
  recapsNeedsReview: number;
  overdueRecaps24h: number;
  pendingWalkups: number;
  pendingReceipts: number;
  awaitingPayoutReceipts: number;
  totalActionable: number;
  urgencyScore: number;
}

export interface OpsTriageTotals {
  pendingApprovals: number;
  overdueApprovals72h: number;
  recapsNeedsReview: number;
  overdueRecaps24h: number;
  pendingWalkups: number;
  pendingReceipts: number;
  awaitingPayoutReceipts: number;
  totalActionable: number;
  brandsWithWork: number;
}

export interface OpsTriagePayload {
  ok: boolean;
  totals: OpsTriageTotals;
  brands: OpsTriageBrandRow[];
  generatedAt?: string;
}

function apiOrigin(): string {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
}

function authHeader(): Record<string, string> {
  let token: string | null = null;
  try {
    token =
      typeof localStorage !== "undefined"
        ? localStorage.getItem("@token")
        : null;
  } catch {
    token = null;
  }
  return token ? { Authorization: `JWT ${token}` } : {};
}

async function fetchCrossTenantOpsTriage(
  limit = 16,
): Promise<OpsTriagePayload | null> {
  const url = `${apiOrigin()}/api/admin/ops-triage?limit=${encodeURIComponent(String(limit))}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) return null;
  const body = (await resp.json().catch(() => null)) as OpsTriagePayload | null;
  if (!body?.ok || !body.totals) return null;
  return body;
}

export const CrossTenantOpsTriageStrip: React.FC<{
  compact?: boolean;
}> = ({ compact = false }) => {
  const { isClient, isAdmin } = useSparkRole();
  const currentTenantUuid = useAuthStore((s) => s.tenantUuid);
  const navigate = useNavigate();
  const location = useLocation();

  const [data, setData] = useState<OpsTriagePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    if (isClient || !isAdmin) return;
    setLoading(true);
    try {
      const payload = await fetchCrossTenantOpsTriage(20);
      setData(payload);
    } catch {
      // Non-blocking ops convenience widget — fail silently on offline/unauth.
    } finally {
      setLoading(false);
    }
  }, [isClient, isAdmin]);

  useEffect(() => {
    if (isClient || !isAdmin) return;
    void load();
  }, [isClient, isAdmin, load]);

  if (isClient || !isAdmin) return null;
  if (!data) return null;

  const { totals, brands } = data;

  const jumpBrandQueue = (brand: OpsTriageBrandRow, targetPath: string) => {
    const isSame =
      Boolean(currentTenantUuid) &&
      currentTenantUuid?.toLowerCase() === brand.uuid.toLowerCase();
    if (isSame) {
      navigate(targetPath);
      return;
    }
    switchWorkspace(brand, {
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
      targetPath,
      replace: false,
      navigate,
    });
  };

  if (totals.totalActionable === 0) {
    return (
      <section
        data-testid="cross-tenant-ops-triage"
        aria-label="Cross-brand morning triage"
        className="spark-card px-4 py-3 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2 text-xs">
          <CheckCircle2
            size={14}
            style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
            aria-hidden="true"
          />
          <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
            All brand queues clear
          </span>
          <span style={{ color: "var(--spark-text-meta)" }}>
            · 0 pending approvals, recaps, walk-ups, or receipts across active brands
          </span>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
          aria-label="Refresh cross-brand triage"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </section>
    );
  }

  const maxInitial = compact ? 4 : 6;
  const visibleBrands = expanded ? brands : brands.slice(0, maxInitial);
  const receiptActionTotal =
    totals.pendingReceipts + totals.awaitingPayoutReceipts;

  return (
    <section
      data-testid="cross-tenant-ops-triage"
      aria-label="Cross-brand morning triage"
      className="spark-card p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p
              className="mono text-[10px] font-semibold uppercase m-0"
              style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
            >
              Morning Ops Triage · All Active Brands
            </p>
            <span
              className="chip chip-sm tab-num"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
              }}
            >
              {totals.brandsWithWork} {totals.brandsWithWork === 1 ? "brand" : "brands"} · {totals.totalActionable} items
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs tab-num">
            {totals.pendingApprovals > 0 && (
              <span style={{ color: "var(--spark-text)" }}>
                <strong>{totals.pendingApprovals}</strong> approvals
                {totals.overdueApprovals72h > 0 && (
                  <span
                    className="ml-1 inline-flex items-center gap-0.5 font-semibold"
                    style={{ color: "var(--spark-orange, #d97706)" }}
                  >
                    <AlertTriangle size={11} aria-hidden="true" />
                    {totals.overdueApprovals72h} &gt;72h
                  </span>
                )}
              </span>
            )}
            {totals.recapsNeedsReview > 0 && (
              <span style={{ color: "var(--spark-text)" }}>
                <strong>{totals.recapsNeedsReview}</strong> recaps to review
                {totals.overdueRecaps24h > 0 && (
                  <span
                    className="ml-1 font-semibold"
                    style={{ color: "var(--spark-orange, #d97706)" }}
                  >
                    ({totals.overdueRecaps24h} &gt;24h)
                  </span>
                )}
              </span>
            )}
            {totals.pendingWalkups > 0 && (
              <span style={{ color: "var(--spark-text)" }}>
                <strong>{totals.pendingWalkups}</strong> walk-ups
              </span>
            )}
            {receiptActionTotal > 0 && (
              <span style={{ color: "var(--spark-text)" }}>
                <strong>{receiptActionTotal}</strong> receipts/payouts
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          aria-label="Refresh cross-brand triage"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          <span>{loading ? "Refreshing…" : "Refresh"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {visibleBrands.map((brand) => {
          const isCurrent =
            Boolean(currentTenantUuid) &&
            currentTenantUuid?.toLowerCase() === brand.uuid.toLowerCase();
          const brandReceipts =
            brand.pendingReceipts + brand.awaitingPayoutReceipts;

          return (
            <div
              key={brand.uuid}
              className="rounded-xl p-3 flex flex-col justify-between gap-2.5"
              style={{
                background: "var(--spark-surface-2)",
                border: isCurrent
                  ? "1px solid var(--spark-lime)"
                  : "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  {brand.logo ? (
                    <img
                      src={brand.logo}
                      alt=""
                      className="w-5 h-5 rounded object-contain shrink-0 bg-white/90 p-0.5"
                    />
                  ) : (
                    <span
                      className="w-5 h-5 rounded grid place-items-center text-[10px] font-bold shrink-0"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      {(brand.name || "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: "var(--spark-text)" }}
                    title={brand.name ?? undefined}
                  >
                    {brand.name}
                  </span>
                </div>
                {isCurrent && (
                  <span
                    className="mono text-[9px] uppercase px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      background: "var(--spark-surface)",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Active
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {brand.pendingApprovals > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpBrandQueue(brand, "/approvals")}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold tab-num cursor-pointer transition hover:opacity-85"
                    style={
                      brand.overdueApprovals72h > 0
                        ? {
                            background: "rgba(217, 119, 6, 0.14)",
                            border: "1px solid rgba(217, 119, 6, 0.36)",
                            color: "var(--spark-orange, #b45309)",
                          }
                        : {
                            background: "var(--spark-surface)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }
                    }
                    title={`Switch to ${brand.name} Approvals`}
                  >
                    {brand.pendingApprovals} approval
                    {brand.pendingApprovals === 1 ? "" : "s"}
                    {brand.overdueApprovals72h > 0
                      ? ` (${brand.overdueApprovals72h} >72h)`
                      : ""}
                  </button>
                )}

                {brand.recapsNeedsReview > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      jumpBrandQueue(brand, "/recaps/list?status=needs_review")
                    }
                    className="px-2 py-1 rounded-md text-[11px] font-semibold tab-num cursor-pointer transition hover:opacity-85"
                    style={
                      brand.overdueRecaps24h > 0
                        ? {
                            background: "rgba(217, 119, 6, 0.12)",
                            border: "1px solid rgba(217, 119, 6, 0.32)",
                            color: "var(--spark-orange, #b45309)",
                          }
                        : {
                            background: "var(--spark-surface)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }
                    }
                    title={`Switch to ${brand.name} Recaps needing review`}
                  >
                    {brand.recapsNeedsReview} recap
                    {brand.recapsNeedsReview === 1 ? "" : "s"}
                  </button>
                )}

                {brand.pendingWalkups > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpBrandQueue(brand, "/walkups")}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold tab-num cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                    title={`Switch to ${brand.name} Walk-ups`}
                  >
                    {brand.pendingWalkups} walk-up
                    {brand.pendingWalkups === 1 ? "" : "s"}
                  </button>
                )}

                {brandReceipts > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpBrandQueue(brand, "/receipts")}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold tab-num cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                    title={`Switch to ${brand.name} Receipts queue`}
                  >
                    {brand.pendingReceipts > 0 && brand.awaitingPayoutReceipts > 0
                      ? `${brand.pendingReceipts} rcpt · ${brand.awaitingPayoutReceipts} pay`
                      : brand.pendingReceipts > 0
                        ? `${brand.pendingReceipts} receipt${brand.pendingReceipts === 1 ? "" : "s"}`
                        : `${brand.awaitingPayoutReceipts} payout${brand.awaitingPayoutReceipts === 1 ? "" : "s"}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {brands.length > maxInitial && (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {expanded
              ? "Show fewer brands"
              : `Show all ${brands.length} brands with open queues`}
          </button>
        </div>
      )}
    </section>
  );
};

export default CrossTenantOpsTriageStrip;
