import { flushSync } from "react-dom";
import { resetRelayStore } from "@/api/relay/environment";
import { rememberTenantRecent } from "@/layout/tenantPickerPrefs";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import { useAuthStore } from "@/store/authStore";

/**
 * Search parameters that describe view state (tab, status chip, date window)
 * rather than a single tenant's record or search query. Kept across workspace
 * switches on collection routes so switching brands on `/recaps/list?status=needs_review`
 * stays on Needs Review for the newly selected brand.
 */
const PRESERVED_VIEW_PARAMS = new Set([
  "status",
  "range",
  "activation",
  "when",
  "view",
  "coverage",
  "tab",
  "horizon",
]);

function filterViewSearch(rawSearch: string | undefined): string {
  if (!rawSearch) return "";
  const incoming = new URLSearchParams(
    rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch,
  );
  const kept = new URLSearchParams();
  for (const [key, val] of incoming.entries()) {
    if (PRESERVED_VIEW_PARAMS.has(key) && val) {
      kept.set(key, val);
    }
  }
  const serialized = kept.toString();
  return serialized ? `?${serialized}` : "";
}

/**
 * Determine where the router should land when the user switches workspaces.
 *
 * - Collection / tool routes (`/recaps/list`, `/requests/list`, `/account-map`,
 *   `/schedule`, `/walkups`, `/reports`, `/insights`, `/billing`, `/client-dashboard`,
 *   etc.) stay on the current route.
 * - Record-specific routes (`:uuid`, `:storeKey`, `:requestId`, `:tenantId`)
 *   fall back to their natural parent collection route so the new workspace
 *   neither 404s nor auto-adopts back to the previous tenant.
 */
export function resolveWorkspaceSwitchPath(
  pathname: string,
  options: {
    search?: string;
    hash?: string;
    isClient?: boolean;
  } = {},
): string {
  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const isClient = Boolean(options.isClient);

  if (/^\/recap\/view(?:-legacy|-custom)?\/[^/]+$/i.test(cleanPath)) {
    return "/recaps/list";
  }
  if (/^\/recap-templates\/[^/]+\/edit$/i.test(cleanPath)) {
    return isClient ? "/client-dashboard" : "/recaps/templates";
  }
  if (
    /^\/request\/(?:view|view-legacy|edit|edit-legacy)\/[^/]+$/i.test(
      cleanPath,
    ) ||
    /^\/report-view\/[^/]+$/i.test(cleanPath) ||
    /^\/event\/(?:view|view-legacy|edit|create)\/[^/]+$/i.test(cleanPath)
  ) {
    return "/requests/list";
  }
  if (/^\/store\/[^/]+$/i.test(cleanPath)) {
    return "/account-map";
  }
  if (/^\/reports\/client-recap\/[^/]+$/i.test(cleanPath)) {
    return "/reports";
  }
  if (/^\/job\/view\/[^/]+$/i.test(cleanPath)) {
    return isClient ? "/client-dashboard" : "/jobs";
  }
  if (/^\/plans\/[^/]+$/i.test(cleanPath)) {
    return "/plans";
  }
  if (/^\/clients\/(?!new$)[^/]+$/i.test(cleanPath)) {
    return isClient ? "/client-dashboard" : "/clients";
  }
  if (/^\/academy\/(?!manage$)[^/]+$/i.test(cleanPath)) {
    return "/academy";
  }
  const catalogMatch = cleanPath.match(/^\/catalogs\/([^/]+)\/edit\/[^/]+$/i);
  if (catalogMatch) {
    return `/catalogs/${catalogMatch[1]}/list`;
  }
  if (/^\/ba(?:\/[^/]+)?$/i.test(cleanPath)) {
    return isClient ? "/client-dashboard" : "/talent";
  }

  if (isClient && (cleanPath === "/" || cleanPath === "/dashboard")) {
    return `/client-dashboard${options.hash ?? ""}`;
  }

  const keptSearch = filterViewSearch(options.search);
  const keptHash = options.hash ?? "";
  return `${cleanPath}${keptSearch}${keptHash}`;
}

export interface WorkspaceSwitchSnapshot {
  tenantUuid: string | null;
  tenantId: string | null;
  tenantSlug: string | null;
  membershipUuid: string | null;
  workspaceRole: string | null;
  logo: string | null;
  requestUrlName: string | null;
  checkinCode: string | null;
  fullPath: string;
}

export function captureWorkspaceSnapshot(location: {
  pathname: string;
  search?: string;
  hash?: string;
}): WorkspaceSwitchSnapshot {
  const state = useAuthStore.getState();
  return {
    tenantUuid: state.tenantUuid,
    tenantId: state.tenantId,
    tenantSlug: state.tenantSlug,
    membershipUuid: state.membershipUuid,
    workspaceRole: state.workspaceRole,
    logo: state.tenantMeta?.logo ?? null,
    requestUrlName: state.tenantMeta?.requestUrlName ?? null,
    checkinCode: state.tenantMeta?.checkinCode ?? null,
    fullPath: `${location.pathname}${location.search ?? ""}${location.hash ?? ""}`,
  };
}

export function restoreWorkspaceSnapshot(
  snapshot: WorkspaceSwitchSnapshot,
  options: {
    currentFullPath?: string;
    navigate: (to: string, opts?: { replace?: boolean }) => void;
  },
): void {
  const store = useAuthStore.getState();
  store.setWorkspaceMembership(snapshot.membershipUuid, snapshot.workspaceRole);
  if (snapshot.tenantUuid) {
    store.setTenant(
      snapshot.tenantUuid,
      snapshot.tenantId ?? "",
      snapshot.logo,
      snapshot.requestUrlName,
      snapshot.tenantSlug,
      snapshot.checkinCode,
    );
  } else {
    store.clearTenant();
  }
  if (
    options.currentFullPath === undefined ||
    options.currentFullPath !== snapshot.fullPath
  ) {
    options.navigate(snapshot.fullPath, { replace: true });
  }
  resetRelayStore();
}

export interface WorkspaceSwitchNavigationOptions {
  pathname: string;
  search?: string;
  hash?: string;
  /** True when `location.state` carries transient filter/nav state (e.g. `baName`) that should be cleared on workspace switch. */
  hasRouteState?: boolean;
  isClient?: boolean;
  membershipUuid?: string | null;
  workspaceRole?: string | null;
  /** Optional explicit destination route when switching + jumping in one command. */
  targetPath?: string | null;
  /** Defaults to `true` to match existing switchWorkspace behavior. */
  replace?: boolean;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
}

/**
 * Execute an instant, zero-reload workspace switch:
 * 1. Synchronously commit the cleaned route URL (stripping brand-specific
 *    query params like `?ba=`, `?retailer=`, `?rmm=`, `?q=` and clearing
 *    route `state`) via `flushSync` BEFORE bumping `workspaceEpoch`, so
 *    React Router 7's transition doesn't hand stale URL params to the newly
 *    remounted `<Outlet />`.
 * 2. Persist tenant selection in authStore + localStorage + recent list.
 * 3. Clear Relay's RecordSource, re-key AuthenticatedShell's route boundary,
 *    and refresh sidebar badge counts.
 */
export function switchWorkspace(
  target: SwitchableTenant,
  options: WorkspaceSwitchNavigationOptions,
): string {
  const rawTarget = options.targetPath?.trim() ?? "";
  let explicitTarget: string | null = null;
  if (rawTarget) {
    const normalizedTarget = rawTarget.startsWith("/")
      ? rawTarget
      : `/${rawTarget}`;
    explicitTarget =
      options.isClient && normalizedTarget === "/"
        ? "/client-dashboard"
        : normalizedTarget;
  }
  const nextTo = explicitTarget
    ? explicitTarget
    : resolveWorkspaceSwitchPath(options.pathname, {
        search: options.search,
        hash: options.hash,
        isClient: options.isClient,
      });
  const currentFull = `${options.pathname}${options.search ?? ""}${options.hash ?? ""}`;
  if (nextTo !== currentFull || options.hasRouteState) {
    flushSync(() => {
      options.navigate(nextTo, { replace: options.replace ?? true });
    });
  }

  const prevState = useAuthStore.getState();
  rememberTenantRecent(target.uuid);
  if (options.membershipUuid !== undefined) {
    prevState.setWorkspaceMembership(
      options.membershipUuid,
      options.workspaceRole ?? null,
    );
  } else if (prevState.tenantUuid !== target.uuid && prevState.membershipUuid) {
    // Clear stale membership scoping from the previous brand when switching via
    // sidebar TenantPicker or Jump so X-Spark-Membership never mismatches X-Spark-Tenant.
    prevState.setWorkspaceMembership(null, null);
  }
  useAuthStore
    .getState()
    .setTenant(
      target.uuid,
      target.id,
      target.logo ?? null,
      target.requestUrlName ?? null,
      target.tenantSlug ?? null,
      target.checkinCode ?? null,
    );

  resetRelayStore();
  return nextTo;
}
