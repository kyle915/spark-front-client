import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import useSparkRole from "@/hooks/useSparkRole";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import { useAuthStore } from "@/store/authStore";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";

export type OpsTriageOldestKind = "approval" | "recap" | "walkup" | "receipt";

export interface OpsTriageOldestItem {
  tenantUuid?: string;
  tenantId?: string;
  brandName?: string | null;
  kind?: OpsTriageOldestKind | null;
  targetPath?: string | null;
  createdAt?: string | null;
  oldestPendingAt?: string | null;
  ageHours?: number | null;
  oldestPendingHours?: number | null;
  ageLabel?: string | null;
  oldestPendingAgeLabel?: string | null;
}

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
  oldestPendingAt?: string | null;
  oldestPendingHours?: number | null;
  oldestPendingAgeLabel?: string | null;
  oldestPendingKind?: OpsTriageOldestKind | null;
  oldestPendingTargetPath?: string | null;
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
  oldestItem?: OpsTriageOldestItem | null;
  generatedAt?: string;
}

export interface ResolvedOpsAge {
  label: string;
  hours: number | null;
  overdue: boolean;
}

const KIND_TARGET_PATHS: Record<OpsTriageOldestKind, string> = {
  approval: "/approvals",
  recap: "/recaps/list?status=needs_review",
  walkup: "/walkups",
  receipt: "/receipts",
};

// eslint-disable-next-line react-refresh/only-export-components
export function targetPathForOpsKind(
  kind?: OpsTriageOldestKind | null,
): string | null {
  if (!kind) return null;
  return KIND_TARGET_PATHS[kind] ?? null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function resolveOpsPendingAge(
  input: {
    oldestPendingAt?: string | null;
    oldestPendingHours?: number | null;
    oldestPendingAgeLabel?: string | null;
  },
  nowMs: number = Date.now(),
): ResolvedOpsAge | null {
  let hours: number | null =
    typeof input.oldestPendingHours === "number" &&
    Number.isFinite(input.oldestPendingHours) &&
    input.oldestPendingHours >= 0
      ? input.oldestPendingHours
      : null;

  if (hours == null && input.oldestPendingAt) {
    const parsed = Date.parse(input.oldestPendingAt);
    if (Number.isFinite(parsed)) {
      hours = Math.max(0, (nowMs - parsed) / 3_600_000);
    }
  }

  const trimmedLabel = (input.oldestPendingAgeLabel ?? "").trim();
  if (trimmedLabel) {
    const overdue =
      hours != null
        ? hours >= 24
        : /\bd\b|\bday/i.test(trimmedLabel) || /^\d+d$/i.test(trimmedLabel);
    return { label: trimmedLabel, hours, overdue };
  }

  if (hours == null) return null;
  const label =
    hours < 1
      ? "<1h"
      : hours < 24
        ? `${Math.floor(hours)}h`
        : `${Math.floor(hours / 24)}d`;
  return { label, hours, overdue: hours >= 24 };
}

// eslint-disable-next-line react-refresh/only-export-components
export function defaultBrandTargetPath(brand: OpsTriageBrandRow): string {
  const explicit = (brand.oldestPendingTargetPath ?? "").trim();
  if (explicit.startsWith("/")) return explicit;
  const fromKind = targetPathForOpsKind(brand.oldestPendingKind);
  if (fromKind) return fromKind;
  if (brand.overdueApprovals72h > 0) return "/approvals";
  if (brand.overdueRecaps24h > 0) return "/recaps/list?status=needs_review";
  if (brand.pendingApprovals > 0) return "/approvals";
  if (brand.recapsNeedsReview > 0) return "/recaps/list?status=needs_review";
  if (brand.pendingWalkups > 0) return "/walkups";
  return "/receipts";
}

// eslint-disable-next-line react-refresh/only-export-components
export function resolveReviewOldestTarget(
  payload: Pick<OpsTriagePayload, "brands" | "oldestItem">,
  nowMs: number = Date.now(),
): {
  brand: OpsTriageBrandRow;
  targetPath: string;
  ageLabel: string | null;
} | null {
  const { brands, oldestItem } = payload;
  if (!brands || brands.length === 0) return null;

  if (oldestItem) {
    const matchByUuid = oldestItem.tenantUuid
      ? brands.find(
          (b) => b.uuid.toLowerCase() === oldestItem.tenantUuid!.toLowerCase(),
        )
      : undefined;
    const matchById =
      !matchByUuid && oldestItem.tenantId
        ? brands.find((b) => b.id === oldestItem.tenantId)
        : undefined;
    const matched = matchByUuid ?? matchById;
    if (matched) {
      const explicitTarget = (oldestItem.targetPath ?? "").trim();
      const targetPath = explicitTarget.startsWith("/")
        ? explicitTarget
        : targetPathForOpsKind(oldestItem.kind) ?? defaultBrandTargetPath(matched);
      const age = resolveOpsPendingAge(
        {
          oldestPendingAt:
            oldestItem.oldestPendingAt ??
            oldestItem.createdAt ??
            matched.oldestPendingAt,
          oldestPendingHours:
            oldestItem.oldestPendingHours ??
            oldestItem.ageHours ??
            matched.oldestPendingHours,
          oldestPendingAgeLabel:
            oldestItem.oldestPendingAgeLabel ??
            oldestItem.ageLabel ??
            matched.oldestPendingAgeLabel,
        },
        nowMs,
      );
      return {
        brand: matched,
        targetPath,
        ageLabel: age?.label ?? null,
      };
    }
  }

  let oldestBrand: OpsTriageBrandRow | null = null;
  let maxHours = -1;
  let oldestAgeLabel: string | null = null;
  for (const brand of brands) {
    const age = resolveOpsPendingAge(brand, nowMs);
    if (age?.hours != null && age.hours > maxHours) {
      maxHours = age.hours;
      oldestBrand = brand;
      oldestAgeLabel = age.label;
    }
  }

  const chosen = oldestBrand ?? brands[0];
  const fallbackAge =
    oldestAgeLabel ?? resolveOpsPendingAge(chosen, nowMs)?.label ?? null;
  return {
    brand: chosen,
    targetPath: defaultBrandTargetPath(chosen),
    ageLabel: fallbackAge,
  };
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
  initialData?: OpsTriagePayload | null;
  refreshTick?: number;
}> = ({ compact = false, initialData = null, refreshTick = 0 }) => {
  const { isClient, isAdmin } = useSparkRole();
  const currentTenantUuid = useAuthStore((s) => s.tenantUuid);
  const navigate = useNavigate();
  const location = useLocation();

  const [data, setData] = useState<OpsTriagePayload | null>(initialData);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const lastRefreshTickRef = useRef(refreshTick);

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
    const tickChanged = refreshTick !== lastRefreshTickRef.current;
    lastRefreshTickRef.current = refreshTick;
    if (isClient || !isAdmin) return;
    if (initialData && !tickChanged) return;
    void load();
  }, [isClient, isAdmin, initialData, load, refreshTick]);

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
  const reviewOldestTarget = resolveReviewOldestTarget(data);

  return (
    <section
      data-testid="cross-tenant-ops-triage"
      aria-label="Cross-brand morning triage"
      className="spark-card p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Morning Ops Triage · All Active Brands
            </h2>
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
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {reviewOldestTarget ? (
            <button
              type="button"
              data-testid="ops-triage-review-oldest"
              onClick={() =>
                jumpBrandQueue(
                  reviewOldestTarget.brand,
                  reviewOldestTarget.targetPath,
                )
              }
              className="spark-btn-primary !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              title={`Open oldest pending queue in ${reviewOldestTarget.brand.name}${
                reviewOldestTarget.ageLabel
                  ? ` (${reviewOldestTarget.ageLabel} old)`
                  : ""
              }`}
            >
              <span>Review oldest →</span>
            </button>
          ) : null}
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
      </div>

      <div
        className="divide-y"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        {visibleBrands.map((brand) => {
          const isCurrent =
            Boolean(currentTenantUuid) &&
            currentTenantUuid?.toLowerCase() === brand.uuid.toLowerCase();
          const brandReceipts =
            brand.pendingReceipts + brand.awaitingPayoutReceipts;
          const rowAge = resolveOpsPendingAge(brand);

          return (
            <div
              key={brand.uuid}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2.5"
              style={{ borderColor: "var(--spark-border)" }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                {brand.logo ? (
                  <img
                    src={brand.logo}
                    alt=""
                    className="w-5 h-5 rounded object-contain shrink-0 bg-white/90 p-0.5"
                  />
                ) : (
                  <span
                    className="w-5 h-5 rounded grid place-items-center text-[11px] font-bold shrink-0"
                    style={{
                      background: "var(--spark-surface-2)",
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
                {isCurrent && (
                  <span
                    className="text-[11px] font-medium px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                    }}
                  >
                    Active
                  </span>
                )}
                {rowAge ? (
                  <span
                    data-testid="ops-triage-oldest-age"
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded tab-num shrink-0"
                    style={
                      rowAge.overdue
                        ? {
                            background:
                              "color-mix(in srgb, var(--spark-orange) 12%, transparent)",
                            border:
                              "1px solid color-mix(in srgb, var(--spark-orange) 32%, transparent)",
                            color: "var(--spark-orange)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text-meta)",
                          }
                    }
                    title={`Oldest pending item in ${brand.name}: ${rowAge.label}`}
                  >
                    <Clock size={10.5} strokeWidth={2} aria-hidden="true" />
                    <span>Oldest {rowAge.label}</span>
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {brand.pendingApprovals > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpBrandQueue(brand, "/approvals")}
                    className={`px-2 py-1 rounded-md text-[11px] tab-num cursor-pointer transition hover:opacity-85 ${
                      brand.overdueApprovals72h > 0 ? "font-semibold" : "font-medium"
                    }`}
                    style={
                      brand.overdueApprovals72h > 0
                        ? {
                            background:
                              "color-mix(in srgb, var(--spark-orange) 12%, transparent)",
                            border:
                              "1px solid color-mix(in srgb, var(--spark-orange) 32%, transparent)",
                            color: "var(--spark-orange)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-hairline, var(--spark-border))",
                            color: "var(--spark-text-secondary)",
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
                    className={`px-2 py-1 rounded-md text-[11px] tab-num cursor-pointer transition hover:opacity-85 ${
                      brand.overdueRecaps24h > 0 ? "font-semibold" : "font-medium"
                    }`}
                    style={
                      brand.overdueRecaps24h > 0
                        ? {
                            background:
                              "color-mix(in srgb, var(--spark-orange) 12%, transparent)",
                            border:
                              "1px solid color-mix(in srgb, var(--spark-orange) 32%, transparent)",
                            color: "var(--spark-orange)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-hairline, var(--spark-border))",
                            color: "var(--spark-text-secondary)",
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
                    className="px-2 py-1 rounded-md text-[11px] font-medium tab-num cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                      color: "var(--spark-text-secondary)",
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
                    className="px-2 py-1 rounded-md text-[11px] font-medium tab-num cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                      color: "var(--spark-text-secondary)",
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
