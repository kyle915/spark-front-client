/**
 * Pure formatting, badge, state-reset, and download helpers for Standalone Spark
 * Milestone 1 workspaces, costs, finance exceptions, retailer POS, and store actions.
 *
 * Kept free of Relay `graphql` module imports so Vitest runs cleanly before
 * `relay-compiler` generates `__generated__` artifacts in CI.
 */
import type { SwitchableTenant } from "@/lib/tenantDeepLink";

export type WorkspaceRoleKind =
  | "brand_admin"
  | "brand_reviewer"
  | "finance_reviewer"
  | "brand_viewer"
  | "provider_manager"
  | "provider_rep";

export type CostSettlementKind = "estimated" | "invoiced" | "paid";
export type CostEvidenceKind = "supported" | "estimated" | "missing";

export type FinanceExceptionStatusKind =
  | "open"
  | "needs_clarification"
  | "resolved"
  | "exception_granted"
  | "auto_cleared";

export type StoreActionTypeKind = "rebook" | "hold" | "restock";

function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated variant: ${String(value)}`);
}

export function workspaceRoleLabel(role: string): string {
  const known = role as WorkspaceRoleKind;
  switch (known) {
    case "brand_admin":
      return "Brand Admin";
    case "brand_reviewer":
      return "Brand Ops / Reviewer";
    case "finance_reviewer":
      return "Finance Reviewer";
    case "brand_viewer":
      return "Read-Only Viewer";
    case "provider_manager":
      return "Agency Manager";
    case "provider_rep":
      return "Field Rep";
    default: {
      // Runtime fallback for unknown server strings while keeping exhaustive check
      if (typeof role === "string" && role) {
        if (role === "field_contributor") return "Field Contributor";
        return role.replace(/_/g, " ");
      }
      return assertNever(known);
    }
  }
}

export function settlementBadgeMeta(status: CostSettlementKind): {
  label: string;
  bg: string;
  fg: string;
} {
  switch (status) {
    case "paid":
      return {
        label: "Paid",
        bg: "var(--spark-ok-bg)",
        fg: "var(--spark-ok-ink)",
      };
    case "invoiced":
      return {
        label: "Invoiced",
        bg: "var(--spark-info-bg)",
        fg: "var(--spark-info-ink)",
      };
    case "estimated":
      return {
        label: "Estimated",
        bg: "var(--spark-warn-badge-bg)",
        fg: "var(--spark-warn-badge-ink)",
      };
    default:
      return assertNever(status);
  }
}

export function evidenceBadgeMeta(status: CostEvidenceKind): {
  label: string;
  bg: string;
  fg: string;
} {
  switch (status) {
    case "supported":
      return {
        label: "Supported",
        bg: "var(--spark-ok-bg)",
        fg: "var(--spark-ok-ink)",
      };
    case "estimated":
      return {
        label: "Estimated",
        bg: "var(--spark-warn-badge-bg)",
        fg: "var(--spark-warn-badge-ink)",
      };
    case "missing":
      return {
        label: "Missing proof / rate",
        bg: "rgba(239,90,42,0.14)",
        fg: "var(--spark-flag-ink, #ef5a2a)",
      };
    default:
      return assertNever(status);
  }
}

export function exceptionStatusLabel(status: FinanceExceptionStatusKind): string {
  switch (status) {
    case "open":
      return "Open";
    case "needs_clarification":
      return "Needs clarification";
    case "resolved":
      return "Resolved";
    case "exception_granted":
      return "Exception granted";
    case "auto_cleared":
      return "Auto-cleared";
    default:
      return assertNever(status);
  }
}

export function storeActionLabel(actionType: StoreActionTypeKind): string {
  switch (actionType) {
    case "rebook":
      return "Rebook visit";
    case "hold":
      return "Hold store";
    case "restock":
      return "Restock / store check";
    default:
      return assertNever(actionType);
  }
}

/**
 * Format money while strictly distinguishing `null` ("Unknown — missing rate")
 * from confirmed `"0.00"` ("$0.00").
 */
export function formatHonestMoney(
  amount: string | null | undefined,
  opts?: { isConfirmedZero?: boolean; incomplete?: boolean },
): string {
  if (amount == null || amount === "") {
    return "Unknown";
  }
  const num = Number(amount);
  if (Number.isNaN(num)) return "Unknown";
  if (num === 0 && opts?.isConfirmedZero === false) {
    return "Unknown";
  }
  const formatted = `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  return opts?.incomplete ? `${formatted} (incomplete)` : formatted;
}

export function formatCoveragePercent(ratio: string | null | undefined): string {
  if (ratio == null || ratio === "") return "0%";
  const num = Number(ratio);
  if (Number.isNaN(num)) return "0%";
  return `${Math.round(num * 100)}%`;
}

/** Observed units sold per completed visit, rounded to 1 decimal place. */
export function computeUnitsPerVisit(
  units: number | null | undefined,
  visits: number | null | undefined,
): number | null {
  if (
    typeof units !== "number" ||
    !Number.isFinite(units) ||
    typeof visits !== "number" ||
    !Number.isFinite(visits) ||
    visits <= 0
  ) {
    return null;
  }
  return Math.round((units / visits) * 10) / 10;
}

/** Numeric median of finite positive values (null when empty). */
export function computeMedian(values: readonly number[]): number | null {
  const valid = values
    .filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return valid[mid];
  return Math.round(((valid[mid - 1] + valid[mid]) / 2) * 10) / 10;
}

/** Rounded percentage difference vs median (`+24` / `-18`), or null when median <= 0. */
export function computeVsMedianPct(
  value: number | null | undefined,
  median: number | null | undefined,
): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    typeof median !== "number" ||
    !Number.isFinite(median) ||
    median <= 0
  ) {
    return null;
  }
  return Math.round(((value - median) / median) * 100);
}

/**
 * Honest Cost / Unit (`$4.25`) only when supported spend > 0, units > 0, and
 * shift cost data is complete; otherwise returns null so UI shows `—`.
 */
export function computeCostPerUnit(
  costStr: string | null | undefined,
  units: number | null | undefined,
  opts?: { incomplete?: boolean },
): string | null {
  if (opts?.incomplete) return null;
  if (costStr == null || costStr === "") return null;
  const cost = Number(costStr);
  if (!Number.isFinite(cost) || cost <= 0) return null;
  if (typeof units !== "number" || !Number.isFinite(units) || units <= 0) {
    return null;
  }
  const perUnit = cost / units;
  return `$${perUnit.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** POS ÷ Rep-Observed halo multiple (e.g. `2.8` → `2.8×`) when both > 0. */
export function computePosHaloMultiple(
  posUnits: number | null | undefined,
  repUnits: number | null | undefined,
): number | null {
  if (
    typeof posUnits !== "number" ||
    !Number.isFinite(posUnits) ||
    posUnits <= 0 ||
    typeof repUnits !== "number" ||
    !Number.isFinite(repUnits) ||
    repUnits <= 0
  ) {
    return null;
  }
  return Math.round((posUnits / repUnits) * 10) / 10;
}

/**
 * Lift % vs baseline derived from `(adjustedUnits, liftUnits)` where
 * `baseline = adjustedUnits - liftUnits`. Returns null when baseline <= 0.
 */
export function computePosLiftPct(
  adjustedOrRawUnits: number | null | undefined,
  liftUnits: number | null | undefined,
): number | null {
  if (
    typeof adjustedOrRawUnits !== "number" ||
    !Number.isFinite(adjustedOrRawUnits) ||
    typeof liftUnits !== "number" ||
    !Number.isFinite(liftUnits)
  ) {
    return null;
  }
  const baseline = adjustedOrRawUnits - liftUnits;
  if (baseline <= 0) return null;
  return Math.round((liftUnits / baseline) * 100);
}

export function triggerExportDownload(params: {
  filename: string;
  mimeType: string;
  isBase64: boolean;
  content: string;
}): void {
  let blob: Blob;
  if (params.isBase64) {
    const binary = window.atob(params.content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    blob = new Blob([bytes], { type: params.mimeType });
  } else {
    blob = new Blob([params.content], { type: params.mimeType });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = params.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface MobileVisitSeed {
  uuid: string;
  store_label: string;
  address: string;
  city: string;
  state_code: string;
  visit_date: string;
}

export interface MobileShiftFormState {
  storeBanner: string;
  storeNumber: string;
  address: string;
  city: string;
  stateCode: string;
  visitDate: string;
  shiftKey: string;
  repName: string;
  samplesDistributed: string;
  consumersSampled: string;
  repObservedUnits: string;
  notes: string;
  productSpendAmount: string;
  supplySpendAmount: string;
  isReceiptItemized: boolean;
}

export function buildInitialShiftFormState(
  visit: MobileVisitSeed | null | undefined,
  todayIso: string = new Date().toISOString().slice(0, 10),
): MobileShiftFormState {
  return {
    storeBanner: visit?.store_label ?? "",
    storeNumber: "",
    address: visit?.address ?? "",
    city: visit?.city ?? "",
    stateCode: visit?.state_code ?? "",
    visitDate: visit?.visit_date ?? todayIso,
    shiftKey: "default",
    repName: "",
    samplesDistributed: "",
    consumersSampled: "",
    repObservedUnits: "",
    notes: "",
    productSpendAmount: "",
    supplySpendAmount: "",
    isReceiptItemized: true,
  };
}

export interface WorkspaceSwitchStoreAdapter {
  user?: { uuid?: string | null } | null;
  setWorkspaceMembership: (
    membershipUuid: string | null,
    workspaceRole?: string | null,
  ) => void;
  setTenant: (
    tenantUuid: string,
    tenantId: string,
    logo?: string | null,
    requestUrlName?: string | null,
    tenantSlug?: string | null,
    checkinCode?: string | null,
  ) => void;
}

/**
 * Persist the selected workspace membership AND refresh/clear all tenant fields
 * (`tenantId`, `tenantSlug`, `logo`, `requestUrlName`, `checkinCode`) so stale
 * metadata from the previously selected brand never leaks across reloads.
 */
export async function applyWorkspaceContextSelection(
  chosen: {
    membershipUuid?: string | null;
    tenantUuid: string;
    tenantSlug?: string | null;
    workspaceRole: string;
  },
  deps: {
    store: WorkspaceSwitchStoreAdapter;
    loadTenants: (userUuid?: string | null) => Promise<SwitchableTenant[]>;
    rememberRecent?: (tenantUuid: string) => void;
  },
): Promise<void> {
  const { store, loadTenants, rememberRecent } = deps;
  store.setWorkspaceMembership(
    chosen.membershipUuid ?? null,
    chosen.workspaceRole,
  );
  // Immediately clear any previous tenant's Relay ID, logo, request URL, and
  // check-in code while stamping the new tenantUuid + tenantSlug.
  store.setTenant(
    chosen.tenantUuid,
    "",
    null,
    null,
    chosen.tenantSlug || null,
    null,
  );

  try {
    const tenants = await loadTenants(store.user?.uuid);
    const match = tenants.find((t) => t.uuid === chosen.tenantUuid);
    if (match) {
      rememberRecent?.(match.uuid);
      store.setTenant(
        match.uuid,
        match.id,
        match.logo,
        match.requestUrlName,
        match.tenantSlug ?? (chosen.tenantSlug || null),
        match.checkinCode,
      );
    }
  } catch {
    // External provider memberships intentionally have no consolidated TenantQuery
    // row; the cleared baseline set above keeps tenant state consistent.
  }
}

export function isArchivedWorkspaceLabel(
  value: string | null | undefined,
): boolean {
  return Boolean(value && value.trim().toUpperCase().startsWith("[ARCHIVED]"));
}

export function workspaceContextOptionKey(ctx: {
  membershipUuid?: string | null;
  tenantUuid: string;
}): string {
  return ctx.membershipUuid
    ? `membership:${ctx.membershipUuid}`
    : `tenant:${ctx.tenantUuid}`;
}

export function filterVisibleWorkspaceContexts<
  T extends {
    tenantUuid: string;
    tenantName?: string | null;
    displayLabel?: string | null;
    membershipUuid?: string | null;
  },
>(
  contexts: readonly T[],
  active: {
    tenantUuid?: string | null;
    membershipUuid?: string | null;
  } = {},
): T[] {
  return contexts.filter((ctx) => {
    const isCurrentlySelected =
      (Boolean(active.tenantUuid) && ctx.tenantUuid === active.tenantUuid) ||
      (Boolean(active.membershipUuid) &&
        ctx.membershipUuid === active.membershipUuid);
    if (isCurrentlySelected) return true;
    return (
      !isArchivedWorkspaceLabel(ctx.tenantName) &&
      !isArchivedWorkspaceLabel(ctx.displayLabel)
    );
  });
}

export function resolveActiveWorkspaceContextKey(
  contexts: readonly {
    tenantUuid: string;
    membershipUuid?: string | null;
    isCurrent?: boolean;
  }[],
  active: {
    tenantUuid?: string | null;
    membershipUuid?: string | null;
  },
): string {
  if (contexts.length === 0) return "";
  const { tenantUuid, membershipUuid } = active;

  if (tenantUuid && membershipUuid) {
    const exactBoth = contexts.find(
      (c) => c.tenantUuid === tenantUuid && c.membershipUuid === membershipUuid,
    );
    if (exactBoth) return workspaceContextOptionKey(exactBoth);
  }

  if (tenantUuid) {
    const currentForTenant = contexts.find(
      (c) => c.tenantUuid === tenantUuid && c.isCurrent,
    );
    if (currentForTenant) return workspaceContextOptionKey(currentForTenant);
    const firstForTenant = contexts.find((c) => c.tenantUuid === tenantUuid);
    if (firstForTenant) return workspaceContextOptionKey(firstForTenant);
  }

  if (membershipUuid) {
    const byMembership = contexts.find(
      (c) => c.membershipUuid === membershipUuid,
    );
    if (byMembership) return workspaceContextOptionKey(byMembership);
  }

  const serverCurrent = contexts.find((c) => c.isCurrent);
  if (serverCurrent) return workspaceContextOptionKey(serverCurrent);

  return workspaceContextOptionKey(contexts[0]);
}

export function formatSingleWorkspaceBadgeLabel(ctx: {
  tenantName?: string | null;
  providerName?: string | null;
  displayLabel?: string | null;
}): string {
  const brand = (ctx.tenantName ?? "").trim();
  const provider = (ctx.providerName ?? "").trim();
  if (brand && provider) return `${brand} · ${provider}`;
  if (brand) return brand;
  if (provider) return provider;
  return (ctx.displayLabel ?? "").trim();
}

export const PILOT_CONTRAST_PALETTE = {
  dark: {
    pageBg: "#0A0B0D",
    cardBg: "#141416",
    text: "#f2f3ee",
    ctaBg: "#f2f3ee",
    ctaFg: "#0A0B0D",
    okBg: "#0d2e24",
    okFg: "#6ee7b7",
    infoBg: "#0f2942",
    infoFg: "#93c5fd",
    warnBg: "#332407",
    warnFg: "#fcd34d",
    dangerBg: "#361512",
    dangerFg: "#fca5a5",
    neutralBg: "#1e2430",
    neutralFg: "#e2e8f0",
    meterTrack: "#181b20",
    meterOk: "#34d399",
    meterWarn: "#fbbf24",
    meterDanger: "#ff7849",
  },
  light: {
    pageBg: "#f6f6f2",
    cardBg: "#ffffff",
    text: "#14160f",
    ctaBg: "#14160f",
    ctaFg: "#ffffff",
    okBg: "#ecfdf5",
    okFg: "#065f46",
    infoBg: "#eff6ff",
    infoFg: "#1e40af",
    warnBg: "#fffbeb",
    warnFg: "#92400e",
    dangerBg: "#fef2f2",
    dangerFg: "#991b1b",
    neutralBg: "#f1f5f9",
    neutralFg: "#334155",
    meterTrack: "#e2e8f0",
    meterOk: "#065f46",
    meterWarn: "#92400e",
    meterDanger: "#9a3412",
  },
} as const;

export type PlanCodeKind =
  | "free"
  | "core"
  | "pro"
  | "scale"
  | "pilot_pro"
  | "managed_sow";

export type SubscriptionStatusKind =
  | "free_active"
  | "pilot_active"
  | "pilot_expired"
  | "checkout_pending"
  | "active"
  | "past_due"
  | "cancel_at_period_end"
  | "canceled"
  | "managed_sow";

export function planBadgeMeta(planCode: string): {
  label: string;
  priceSummary: string;
  bg: string;
  fg: string;
} {
  const known = planCode as PlanCodeKind;
  switch (known) {
    case "free":
      return {
        label: "Free",
        priceSummary: "$0/mo · 5 visits",
        bg: "var(--pilot-neutral-bg)",
        fg: "var(--pilot-neutral-fg)",
      };
    case "core":
      return {
        label: "Core",
        priceSummary: "$299/mo · 50 visits",
        bg: "var(--pilot-info-bg)",
        fg: "var(--pilot-info-fg)",
      };
    case "pro":
      return {
        label: "Pro",
        priceSummary: "$750/mo · 100 visits",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    case "pilot_pro":
      return {
        label: "60-Day Pro Pilot",
        priceSummary: "$1,500 pilot · 100 visits/mo",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    case "scale":
      return {
        label: "Scale",
        priceSummary: "From $1,500/mo · 250 visits",
        bg: "var(--pilot-warn-bg)",
        fg: "var(--pilot-warn-fg)",
      };
    case "managed_sow":
      return {
        label: "Managed SOW",
        priceSummary: "Contracted Ignite SOW",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    default: {
      if (typeof planCode === "string" && planCode) {
        return {
          label: planCode.toUpperCase(),
          priceSummary: "Custom plan",
          bg: "var(--pilot-neutral-bg)",
          fg: "var(--pilot-neutral-fg)",
        };
      }
      return assertNever(known);
    }
  }
}

export function subscriptionStatusBadge(status: string): {
  label: string;
  bg: string;
  fg: string;
} {
  const known = status as SubscriptionStatusKind;
  switch (known) {
    case "free_active":
      return {
        label: "Free Active",
        bg: "var(--pilot-neutral-bg)",
        fg: "var(--pilot-neutral-fg)",
      };
    case "pilot_active":
      return {
        label: "60-Day Pilot Active",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    case "pilot_expired":
      return {
        label: "Pilot Ended · Free Fallback",
        bg: "var(--pilot-warn-bg)",
        fg: "var(--pilot-warn-fg)",
      };
    case "checkout_pending":
      return {
        label: "Checkout Open",
        bg: "var(--pilot-info-bg)",
        fg: "var(--pilot-info-fg)",
      };
    case "active":
      return {
        label: "Active Recurring",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    case "past_due":
      return {
        label: "Payment Past Due",
        bg: "var(--pilot-danger-bg)",
        fg: "var(--pilot-danger-fg)",
      };
    case "cancel_at_period_end":
      return {
        label: "Cancels at Period End (Paid-Through)",
        bg: "var(--pilot-warn-bg)",
        fg: "var(--pilot-warn-fg)",
      };
    case "canceled":
      return {
        label: "Cancelled · Free Tier",
        bg: "var(--pilot-neutral-bg)",
        fg: "var(--pilot-neutral-fg)",
      };
    case "managed_sow":
      return {
        label: "Ignite Managed SOW",
        bg: "var(--pilot-ok-bg)",
        fg: "var(--pilot-ok-fg)",
      };
    default: {
      if (typeof status === "string" && status) {
        return {
          label: status.replace(/_/g, " "),
          bg: "var(--pilot-neutral-bg)",
          fg: "var(--pilot-neutral-fg)",
        };
      }
      return assertNever(known);
    }
  }
}

export function computeVisitMeterProgress(params: {
  completedVisitsUsed: number;
  effectiveVisitCap: number | null | undefined;
  overageAgreementApproved?: boolean;
}): {
  percent: number;
  summaryLabel: string;
  remainingLabel: string;
  barColor: string;
  isAtCap: boolean;
} {
  const used = Math.max(0, params.completedVisitsUsed || 0);
  const cap = params.effectiveVisitCap;
  if (cap == null || cap <= 0) {
    return {
      percent: 18,
      summaryLabel: `${used} completed visits (Managed SOW — uncapped)`,
      remainingLabel: "Included in contracted SOW",
      barColor: "var(--pilot-meter-ok)",
      isAtCap: false,
    };
  }
  const pct = Math.min(100, Math.round((used / cap) * 100));
  const isAtCap = used >= cap;
  const over = Math.max(0, used - cap);
  if (isAtCap) {
    return {
      percent: 100,
      summaryLabel: `${used} / ${cap} completed visits`,
      remainingLabel: params.overageAgreementApproved
        ? `${over} over allowance (approved volume band active)`
        : over > 0
          ? `${over} completed from already-underway shifts (no automatic charge) · Upgrade to book new visits`
          : "Monthly allowance reached · In-progress fieldwork still submits cleanly",
      barColor: params.overageAgreementApproved
        ? "var(--pilot-meter-warn)"
        : "var(--pilot-meter-danger)",
      isAtCap: true,
    };
  }
  const rem = cap - used;
  return {
    percent: pct,
    summaryLabel: `${used} / ${cap} completed visits`,
    remainingLabel: `${rem} included visit${rem === 1 ? "" : "s"} remaining this month`,
    barColor: pct >= 80 ? "var(--pilot-meter-warn)" : "var(--pilot-meter-ok)",
    isAtCap: false,
  };
}

export function formatPilotCountdown(
  pilotEndsAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!pilotEndsAtIso) return "60-day Pro pilot";
  const endMs = Date.parse(pilotEndsAtIso);
  if (Number.isNaN(endMs)) return "60-day Pro pilot";
  const diffDays = Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) {
    return `Pilot window ended (${pilotEndsAtIso.slice(0, 10)})`;
  }
  return `${diffDays} day${diffDays === 1 ? "" : "s"} left in 60-day Pro pilot (ends ${pilotEndsAtIso.slice(0, 10)})`;
}

/**
 * Compute `YYYY-MM-DD` in the workspace's business timezone rather than UTC so
 * afternoon/evening US field submissions never roll over into tomorrow's date.
 */
export function currentDateInTimezone(
  tzName: string | null | undefined,
  now: Date = new Date(),
): string {
  const candidates = [(tzName || "").trim(), "America/Chicago"].filter(Boolean);
  for (const candidateTz of candidates) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: candidateTz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);
      const year = parts.find((p) => p.type === "year")?.value;
      const month = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      if (year && month && day) {
        return `${year}-${month}-${day}`;
      }
    } catch {
      /* invalid IANA timezone — fall back to America/Chicago */
    }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface OnboardingSignupFormState {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  brandName: string;
  businessTimezone: string;
  acceptTerms: boolean;
}

export function createInitialOnboardingSignupState(): OnboardingSignupFormState {
  return {
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    brandName: "",
    businessTimezone: "America/Chicago",
    acceptTerms: false,
  };
}

export interface OnboardingQuickRecapState {
  storeName: string;
  city: string;
  stateCode: string;
  visitDate: string;
  samplesDistributed: string;
  consumersSampled: string;
  repObservedUnits: string;
}

export function createInitialQuickRecapState(
  businessTimezone?: string | null,
  now: Date = new Date(),
): OnboardingQuickRecapState {
  return {
    storeName: "",
    city: "",
    stateCode: "",
    visitDate: currentDateInTimezone(businessTimezone, now),
    samplesDistributed: "",
    consumersSampled: "",
    repObservedUnits: "",
  };
}

function parseRequiredNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export function validateOnboardingQuickRecap(
  form: OnboardingQuickRecapState,
  businessTimezone?: string | null,
  now: Date = new Date(),
):
  | {
      ok: true;
      payload: {
        storeName: string;
        city: string;
        stateCode: string;
        visitDate: string;
        samplesDistributed: number;
        consumersSampled: number;
        repObservedUnits: number;
      };
    }
  | { ok: false; error: string } {
  const storeName = form.storeName.trim();
  if (!storeName) {
    return {
      ok: false,
      error: "Enter the real store or venue name before logging a field recap.",
    };
  }
  const samples = parseRequiredNonNegativeInt(form.samplesDistributed);
  const consumers = parseRequiredNonNegativeInt(form.consumersSampled);
  const units = parseRequiredNonNegativeInt(form.repObservedUnits);
  if (samples === null || consumers === null || units === null) {
    return {
      ok: false,
      error:
        "Enter actual Samples, Consumers Sampled, and Observed Units (0 or more) before submitting.",
    };
  }
  const rawDate = form.visitDate.trim();
  const visitDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : currentDateInTimezone(businessTimezone, now);

  return {
    ok: true,
    payload: {
      storeName,
      city: form.city.trim(),
      stateCode: form.stateCode.trim().toUpperCase(),
      visitDate,
      samplesDistributed: samples,
      consumersSampled: consumers,
      repObservedUnits: units,
    },
  };
}

export interface WorkspaceContextItem {
  membershipUuid?: string | null;
  tenantUuid: string;
  tenantName: string;
  tenantSlug: string;
  workspaceRole: string;
  providerUuid?: string | null;
  providerName?: string | null;
  displayLabel: string;
  isCurrent: boolean;
}

export interface UnifiedWorkspaceOption {
  /** Stable key: `membership:<uuid>` when membership-scoped, else `tenant:<uuid>`. */
  key: string;
  tenantUuid: string;
  tenantId: string;
  name: string;
  tenantSlug: string | null;
  requestUrlName: string | null;
  checkinCode: string | null;
  logo: string | null;
  membershipUuid: string | null;
  workspaceRole: string | null;
  providerUuid: string | null;
  providerName: string | null;
  displayLabel: string;
  isCurrent: boolean;
  /** True when backed by `myWorkspaceContexts` so switches sync via `switchWorkspaceContext`. */
  fromWorkspaceContext: boolean;
}

/**
 * Merge `myWorkspaceContexts` (managed brands + agency memberships) with
 * `TenantQuery` rows (logos, Relay IDs, check-in codes) into one deduplicated,
 * `[ARCHIVED]`-filtered list for the unified sidebar workspace switcher.
 */
export function buildUnifiedWorkspaceOptions(params: {
  contexts: readonly WorkspaceContextItem[];
  tenants: readonly SwitchableTenant[];
  active?: {
    tenantUuid?: string | null;
    membershipUuid?: string | null;
  };
}): UnifiedWorkspaceOption[] {
  const { contexts, tenants, active = {} } = params;
  const tenantByUuid = new Map<string, SwitchableTenant>();
  for (const t of tenants) {
    if (t.uuid) tenantByUuid.set(t.uuid, t);
  }

  const merged: UnifiedWorkspaceOption[] = [];
  const seenKeys = new Set<string>();
  const coveredTenantUuids = new Set<string>();

  for (const ctx of contexts) {
    if (!ctx.tenantUuid) continue;
    const key = workspaceContextOptionKey(ctx);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    coveredTenantUuids.add(ctx.tenantUuid);

    const meta = tenantByUuid.get(ctx.tenantUuid);
    const name =
      (ctx.tenantName || meta?.name || "").trim() ||
      ctx.tenantSlug ||
      meta?.tenantSlug ||
      meta?.requestUrlName ||
      "Workspace";

    merged.push({
      key,
      tenantUuid: ctx.tenantUuid,
      tenantId: meta?.id ?? "",
      name,
      tenantSlug: ctx.tenantSlug || meta?.tenantSlug || null,
      requestUrlName: meta?.requestUrlName ?? null,
      checkinCode: meta?.checkinCode ?? null,
      logo: meta?.logo ?? null,
      membershipUuid: ctx.membershipUuid ?? null,
      workspaceRole: ctx.workspaceRole || null,
      providerUuid: ctx.providerUuid ?? null,
      providerName: ctx.providerName ?? null,
      displayLabel: (ctx.displayLabel || "").trim() || name,
      isCurrent: Boolean(ctx.isCurrent),
      fromWorkspaceContext: true,
    });
  }

  for (const t of tenants) {
    if (!t.uuid || coveredTenantUuids.has(t.uuid)) continue;
    const key = workspaceContextOptionKey({
      tenantUuid: t.uuid,
      membershipUuid: null,
    });
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const name =
      (t.name ?? "").trim() || t.tenantSlug || t.requestUrlName || "Workspace";

    merged.push({
      key,
      tenantUuid: t.uuid,
      tenantId: t.id,
      name,
      tenantSlug: t.tenantSlug ?? null,
      requestUrlName: t.requestUrlName ?? null,
      checkinCode: t.checkinCode ?? null,
      logo: t.logo ?? null,
      membershipUuid: null,
      workspaceRole: null,
      providerUuid: null,
      providerName: null,
      displayLabel: name,
      isCurrent: false,
      fromWorkspaceContext: false,
    });
  }

  return filterVisibleWorkspaceContexts(
    merged.map((opt) => ({
      opt,
      tenantUuid: opt.tenantUuid,
      tenantName: opt.name,
      displayLabel: opt.displayLabel,
      membershipUuid: opt.membershipUuid,
    })),
    active,
  ).map((row) => row.opt);
}

export function workspaceOptionMatchesQuery(
  opt: Pick<
    UnifiedWorkspaceOption,
    | "name"
    | "tenantSlug"
    | "requestUrlName"
    | "providerName"
    | "displayLabel"
    | "workspaceRole"
  >,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const roleText = opt.workspaceRole ? workspaceRoleLabel(opt.workspaceRole) : "";
  const haystack = [
    opt.name,
    opt.tenantSlug,
    opt.requestUrlName,
    opt.providerName,
    opt.displayLabel,
    roleText,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function formatWorkspaceOptionSubtitle(
  opt: Pick<
    UnifiedWorkspaceOption,
    "providerName" | "workspaceRole" | "tenantSlug" | "requestUrlName"
  >,
  options?: { hasDuplicateTenant?: boolean },
): string | null {
  const provider = (opt.providerName ?? "").trim();
  const roleLabel = opt.workspaceRole
    ? workspaceRoleLabel(opt.workspaceRole)
    : "";
  if (provider) {
    return roleLabel ? `${provider} · ${roleLabel}` : provider;
  }
  if (options?.hasDuplicateTenant && roleLabel) {
    return roleLabel;
  }
  return opt.tenantSlug || opt.requestUrlName || null;
}

/* ── Demo Costs & Finance Exception Queue sorting, filtering & briefs ── */

export function parsePilotDecimal(
  val: string | number | null | undefined,
): number | null {
  if (val == null || val === "") return null;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function compareNullablePilotNum(
  a: number | null,
  b: number | null,
  dir: "asc" | "desc",
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === "asc" ? a - b : b - a;
}

export type DemoCostRollupSortKey =
  | "label"
  | "visits"
  | "total_cost"
  | "supported_cost"
  | "settled_cost"
  | "cost_per_sample"
  | "cost_per_unit";

export interface DemoCostRollupLike {
  readonly key: string;
  readonly label: string;
  readonly visitCount: number;
  readonly completeVisitCount: number;
  readonly incompleteVisitCount: number;
  readonly totalCost?: string | null;
  readonly knownTotalCost?: string | null;
  readonly supportedCost?: string | null;
  readonly invoicedCost?: string | null;
  readonly paidCost?: string | null;
  readonly hasIncompleteCosts: boolean;
  readonly costPerSample?: string | null;
  readonly costPerObservedUnit?: string | null;
}

export function filterAndSortDemoCostRollups<T extends DemoCostRollupLike>(
  rollups: ReadonlyArray<T>,
  opts: {
    query: string;
    sortKey: DemoCostRollupSortKey | null;
    sortDir: "asc" | "desc";
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = q
    ? rollups.filter((r) => r.label.toLowerCase().includes(q))
    : [...rollups];
  if (!opts.sortKey) return filtered;

  const dir = opts.sortDir;
  filtered.sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case "label":
        cmp = a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
        if (dir === "desc") cmp = -cmp;
        break;
      case "visits":
        cmp = dir === "asc" ? a.visitCount - b.visitCount : b.visitCount - a.visitCount;
        break;
      case "total_cost":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.totalCost ?? a.knownTotalCost),
          parsePilotDecimal(b.totalCost ?? b.knownTotalCost),
          dir,
        );
        break;
      case "supported_cost":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.supportedCost),
          parsePilotDecimal(b.supportedCost),
          dir,
        );
        break;
      case "settled_cost": {
        const sa =
          (parsePilotDecimal(a.invoicedCost) ?? 0) +
          (parsePilotDecimal(a.paidCost) ?? 0);
        const sb =
          (parsePilotDecimal(b.invoicedCost) ?? 0) +
          (parsePilotDecimal(b.paidCost) ?? 0);
        cmp = dir === "asc" ? sa - sb : sb - sa;
        break;
      }
      case "cost_per_sample":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.costPerSample),
          parsePilotDecimal(b.costPerSample),
          dir,
        );
        break;
      case "cost_per_unit":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.costPerObservedUnit),
          parsePilotDecimal(b.costPerObservedUnit),
          dir,
        );
        break;
    }
    if (cmp !== 0) return cmp;
    return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  });
  return filtered;
}

export interface DemoCostRollupSummary {
  rowCount: number;
  visitCount: number;
  completeVisitCount: number;
  incompleteVisitCount: number;
  knownTotalCost: number;
  supportedCost: number;
  invoicedCost: number;
  paidCost: number;
  hasAnyIncomplete: boolean;
}

export function summarizeDemoCostRollups(
  rollups: ReadonlyArray<DemoCostRollupLike>,
): DemoCostRollupSummary {
  let visitCount = 0;
  let completeVisitCount = 0;
  let incompleteVisitCount = 0;
  let knownTotalCost = 0;
  let supportedCost = 0;
  let invoicedCost = 0;
  let paidCost = 0;
  let hasAnyIncomplete = false;

  for (const r of rollups) {
    visitCount += r.visitCount;
    completeVisitCount += r.completeVisitCount;
    incompleteVisitCount += r.incompleteVisitCount;
    knownTotalCost += parsePilotDecimal(r.totalCost ?? r.knownTotalCost) ?? 0;
    supportedCost += parsePilotDecimal(r.supportedCost) ?? 0;
    invoicedCost += parsePilotDecimal(r.invoicedCost) ?? 0;
    paidCost += parsePilotDecimal(r.paidCost) ?? 0;
    if (r.hasIncompleteCosts || r.totalCost == null) hasAnyIncomplete = true;
  }

  return {
    rowCount: rollups.length,
    visitCount,
    completeVisitCount,
    incompleteVisitCount,
    knownTotalCost,
    supportedCost,
    invoicedCost,
    paidCost,
    hasAnyIncomplete,
  };
}

export type DemoCostVisitSortKey =
  | "date"
  | "total_cost"
  | "supported_cost"
  | "cost_per_sample"
  | "store";

export interface DemoCostVisitLike {
  readonly uuid: string;
  readonly storeLabel: string;
  readonly chainLabel?: string | null;
  readonly market?: string | null;
  readonly visitDate: string;
  readonly primaryProviderName?: string | null;
  readonly totalCost?: string | null;
  readonly supportedCost?: string | null;
  readonly costPerSample?: string | null;
  readonly settlementStatus: string;
  readonly evidenceStatus: string;
}

export function filterAndSortDemoCostVisits<T extends DemoCostVisitLike>(
  visits: ReadonlyArray<T>,
  opts: {
    query: string;
    sortKey: DemoCostVisitSortKey;
    sortDir: "asc" | "desc";
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = q
    ? visits.filter((v) =>
        `${v.storeLabel} ${v.chainLabel ?? ""} ${v.market ?? ""} ${v.primaryProviderName ?? ""} ${v.visitDate} ${v.settlementStatus} ${v.evidenceStatus}`
          .toLowerCase()
          .includes(q),
      )
    : [...visits];

  const dir = opts.sortDir;
  filtered.sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case "date":
        cmp = (a.visitDate || "").localeCompare(b.visitDate || "");
        if (dir === "desc") cmp = -cmp;
        break;
      case "store":
        cmp = a.storeLabel.localeCompare(b.storeLabel, undefined, {
          sensitivity: "base",
        });
        if (dir === "desc") cmp = -cmp;
        break;
      case "total_cost":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.totalCost),
          parsePilotDecimal(b.totalCost),
          dir,
        );
        break;
      case "supported_cost":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.supportedCost),
          parsePilotDecimal(b.supportedCost),
          dir,
        );
        break;
      case "cost_per_sample":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.costPerSample),
          parsePilotDecimal(b.costPerSample),
          dir,
        );
        break;
    }
    if (cmp !== 0) return cmp;
    return (b.visitDate || "").localeCompare(a.visitDate || "");
  });
  return filtered;
}

export function formatDemoSpendBrief(opts: {
  brandName: string;
  groupByLabel: string;
  periodLabel: string;
  rollups: ReadonlyArray<DemoCostRollupLike>;
}): string {
  const s = summarizeDemoCostRollups(opts.rollups);
  const totalStr = s.hasAnyIncomplete
    ? `${formatHonestMoney(s.knownTotalCost.toFixed(2), { isConfirmedZero: true })} + Unknown`
    : formatHonestMoney(s.knownTotalCost.toFixed(2), { isConfirmedZero: true });
  const supportPct =
    s.knownTotalCost > 0
      ? ` (${Math.round((s.supportedCost / s.knownTotalCost) * 100)}% supported)`
      : "";
  const lines: string[] = [
    `${opts.brandName || "Brand"} — Demo Spend & Reconciliation Brief (${opts.periodLabel})`,
    `Grouped by ${opts.groupByLabel}: ${s.rowCount} groups · ${s.visitCount} visits (${s.completeVisitCount} complete / ${s.incompleteVisitCount} incomplete)`,
    `Total Known Cost: ${totalStr} · Supported: ${formatHonestMoney(s.supportedCost.toFixed(2), { isConfirmedZero: true })}${supportPct} · Invoiced: ${formatHonestMoney(s.invoicedCost.toFixed(2), { isConfirmedZero: true })} · Paid: ${formatHonestMoney(s.paidCost.toFixed(2), { isConfirmedZero: true })}`,
  ];

  const top = [...opts.rollups]
    .sort(
      (a, b) =>
        (parsePilotDecimal(b.totalCost ?? b.knownTotalCost) ?? 0) -
        (parsePilotDecimal(a.totalCost ?? a.knownTotalCost) ?? 0),
    )
    .slice(0, 5);
  if (top.length > 0) {
    lines.push("", `Top ${opts.groupByLabel.toLowerCase()}s by spend:`);
    for (const r of top) {
      const costText =
        r.totalCost != null
          ? formatHonestMoney(r.totalCost, { isConfirmedZero: true })
          : `${formatHonestMoney(r.knownTotalCost, { isConfirmedZero: true })} + Unknown`;
      const cps = r.costPerSample ? ` · $${r.costPerSample}/sample` : "";
      lines.push(
        `• ${r.label}: ${costText} (${r.visitCount} visit${r.visitCount === 1 ? "" : "s"}, supported ${formatHonestMoney(r.supportedCost, { isConfirmedZero: true })}${cps})`,
      );
    }
  }
  return lines.join("\n");
}

export type FinanceExceptionSortKey =
  | "affected_amount"
  | "severity"
  | "visit_date"
  | "created_at"
  | "store"
  | "status";

export interface FinanceExceptionLike {
  readonly uuid: string;
  readonly exceptionType: string;
  readonly severity: string;
  readonly status: string;
  readonly affectedAmount?: string | null;
  readonly sourceLabel: string;
  readonly explanation: string;
  readonly storeLabel?: string | null;
  readonly visitDate?: string | null;
  readonly providerName?: string | null;
  readonly ownerEmail?: string | null;
  readonly createdAt: string;
}

const SEVERITY_RANK: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const EXCEPTION_STATUS_RANK: Record<string, number> = {
  open: 4,
  needs_clarification: 3,
  exception_granted: 2,
  resolved: 1,
  auto_cleared: 0,
};

export function filterAndSortFinanceExceptions<T extends FinanceExceptionLike>(
  exceptions: ReadonlyArray<T>,
  opts: {
    query: string;
    sortKey: FinanceExceptionSortKey;
    sortDir: "asc" | "desc";
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = q
    ? exceptions.filter((exc) =>
        `${exc.storeLabel ?? ""} ${exc.providerName ?? ""} ${exc.explanation} ${exc.sourceLabel} ${exc.ownerEmail ?? ""} ${exc.exceptionType} ${exc.severity}`
          .toLowerCase()
          .includes(q),
      )
    : [...exceptions];

  const dir = opts.sortDir;
  filtered.sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case "affected_amount":
        cmp = compareNullablePilotNum(
          parsePilotDecimal(a.affectedAmount),
          parsePilotDecimal(b.affectedAmount),
          dir,
        );
        break;
      case "severity": {
        const sa = SEVERITY_RANK[(a.severity || "").toLowerCase()] ?? 0;
        const sb = SEVERITY_RANK[(b.severity || "").toLowerCase()] ?? 0;
        cmp = dir === "asc" ? sa - sb : sb - sa;
        break;
      }
      case "visit_date":
        cmp = (a.visitDate || "").localeCompare(b.visitDate || "");
        if (dir === "desc") cmp = -cmp;
        break;
      case "created_at":
        cmp = (a.createdAt || "").localeCompare(b.createdAt || "");
        if (dir === "desc") cmp = -cmp;
        break;
      case "store":
        cmp = (a.storeLabel || "").localeCompare(b.storeLabel || "", undefined, {
          sensitivity: "base",
        });
        if (dir === "desc") cmp = -cmp;
        break;
      case "status": {
        const ra = EXCEPTION_STATUS_RANK[a.status] ?? 0;
        const rb = EXCEPTION_STATUS_RANK[b.status] ?? 0;
        cmp = dir === "asc" ? ra - rb : rb - ra;
        break;
      }
    }
    if (cmp !== 0) return cmp;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
  return filtered;
}

export interface FinanceExceptionSummary {
  totalCount: number;
  openOrClarifyCount: number;
  knownAmountAtRisk: number;
  unknownAmountCount: number;
  highSeverityCount: number;
  unassignedCount: number;
}

export function summarizeFinanceExceptions(
  exceptions: ReadonlyArray<FinanceExceptionLike>,
): FinanceExceptionSummary {
  let openOrClarifyCount = 0;
  let knownAmountAtRisk = 0;
  let unknownAmountCount = 0;
  let highSeverityCount = 0;
  let unassignedCount = 0;

  for (const exc of exceptions) {
    const isActive =
      exc.status === "open" || exc.status === "needs_clarification";
    if (isActive) {
      openOrClarifyCount += 1;
      const amt = parsePilotDecimal(exc.affectedAmount);
      if (amt != null) knownAmountAtRisk += amt;
      else unknownAmountCount += 1;
      if (!exc.ownerEmail) unassignedCount += 1;
    }
    const sev = (exc.severity || "").toLowerCase();
    if (sev === "high" || sev === "critical") highSeverityCount += 1;
  }

  return {
    totalCount: exceptions.length,
    openOrClarifyCount,
    knownAmountAtRisk,
    unknownAmountCount,
    highSeverityCount,
    unassignedCount,
  };
}

export function formatFinanceReconciliationBrief(opts: {
  brandName: string;
  exceptions: ReadonlyArray<FinanceExceptionLike>;
}): string {
  const s = summarizeFinanceExceptions(opts.exceptions);
  const riskStr =
    s.unknownAmountCount > 0
      ? `${formatHonestMoney(s.knownAmountAtRisk.toFixed(2), { isConfirmedZero: true })} + ${s.unknownAmountCount} unknown`
      : formatHonestMoney(s.knownAmountAtRisk.toFixed(2), { isConfirmedZero: true });
  const lines: string[] = [
    `${opts.brandName || "Brand"} — Finance Exceptions & Reconciliation Brief`,
    `${s.openOrClarifyCount} open / needs clarification (of ${s.totalCount} shown) · Amount at risk: ${riskStr} · ${s.highSeverityCount} high severity · ${s.unassignedCount} unassigned`,
  ];

  const topOpen = opts.exceptions
    .filter((e) => e.status === "open" || e.status === "needs_clarification")
    .slice(0, 6);
  if (topOpen.length > 0) {
    lines.push("", "Open exceptions requiring action:");
    for (const exc of topOpen) {
      const store = exc.storeLabel ? `${exc.storeLabel} (${exc.visitDate ?? "—"})` : exc.sourceLabel || "Unmatched";
      const amt = formatHonestMoney(exc.affectedAmount);
      const owner = exc.ownerEmail || "Unassigned";
      lines.push(
        `• [${exc.exceptionType.replace(/_/g, " ")}] ${store} — ${amt} · Owner: ${owner}`,
      );
    }
  }
  return lines.join("\n");
}



