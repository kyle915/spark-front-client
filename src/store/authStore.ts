import { create } from "zustand";
import { login as loginService } from "@api/auth/login";
import { noteTokenGiven } from "@api/relay/signInEnd";
import type { MeUser } from "@api/auth/me";
import { themes } from "@/theme/themes";
import { resetHotRelayDataPrefetch } from "@/lib/hotRelayPrefetchState";
import { clearAllAdminAskThreads } from "@/components/ai/adminAskThreadStorage";
import { clearCachedLegalAcceptance } from "@/legal/acceptance/legalAcceptanceCache";
import { clearGraphQLQueryCache } from "@/api/relay/queryResponseCache";

type TenantMeta = {
  logo?: string | null;
  requestUrlName?: string | null;
  checkinCode?: string | null;
};

interface AuthState {
  user: MeUser | null;
  token: string | null;
  refreshToken: string | null;
  tenantUuid: string | null;
  tenantId: string | null;
  tenantSlug: string | null;
  membershipUuid: string | null;
  workspaceRole: string | null;
  tenantMeta: TenantMeta | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  socialLogin: (token: string, refreshToken: string) => Promise<void>;
  logout: () => void;
  setRefreshToken: (token: string) => void;
  loadFromStorage: () => Promise<void>;
  setTenantUuid: (uuid: string | null) => void;
  setTenantId: (id: string | null) => void;
  setWorkspaceMembership: (
    membershipUuid: string | null,
    workspaceRole?: string | null
  ) => void;
  setTenant: (
    tenantUuid: string,
    tenantId: string,
    logo?: string | null,
    requestUrlName?: string | null,
    tenantSlug?: string | null,
    checkinCode?: string | null
  ) => void;
  clearTenant: () => void;
}

const USER_SNAPSHOT_KEY = "@userSnapshot";

const PERSISTED_SESSION_KEYS = [
  "@token",
  "@refreshToken",
  USER_SNAPSHOT_KEY,
  "@tenantUuid",
  "@tenantId",
  "@tenantSlug",
  "@membershipUuid",
  "@workspaceRole",
  "@tenantLogo",
  "@tenantRequestUrlName",
  "@tenantCheckinCode",
] as const;

function safeGetItem(key: string): string | null {
  if (typeof localStorage === "undefined" || typeof localStorage.getItem !== "function") {
    return null;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  if (typeof localStorage === "undefined" || typeof localStorage.setItem !== "function") {
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore storage quota / private mode */
  }
}

function safeRemoveItem(key: string): void {
  if (typeof localStorage === "undefined" || typeof localStorage.removeItem !== "function") {
    return;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Thrown by fetchMe when the server answers but knows no such user. */
export const PROFILE_NOT_FOUND = "User profile not found";

export function clearPersistedSessionKeys(): void {
  for (const key of PERSISTED_SESSION_KEYS) {
    safeRemoveItem(key);
  }
}

function parseUserSnapshot(raw: string | null): MeUser | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<NonNullable<MeUser>> | null;
    if (parsed && typeof parsed === "object" && typeof parsed.id === "string") {
      return parsed as MeUser;
    }
    return null;
  } catch {
    return null;
  }
}

function persistUserSnapshot(me: MeUser): void {
  if (!me) {
    safeRemoveItem(USER_SNAPSHOT_KEY);
    return;
  }
  try {
    safeSetItem(USER_SNAPSHOT_KEY, JSON.stringify(me));
  } catch {
    /* ignore */
  }
}

function sanitizeToken(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") {
    return null;
  }
  return trimmed;
}

function applyStoredTheme(): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  const rawTheme = safeGetItem("@theme");
  const normalized =
    !rawTheme || rawTheme === "fantajia" || rawTheme === "bijinesu"
      ? themes.light
      : rawTheme;
  if (rawTheme && normalized !== rawTheme) {
    safeSetItem("@theme", normalized);
  }
  document.documentElement.setAttribute("data-theme", normalized);
}

export function readHydratedAuthSnapshot() {
  applyStoredTheme();
  const rawToken = safeGetItem("@token");
  const token = sanitizeToken(rawToken);
  if (!token) {
    if (
      rawToken !== null ||
      PERSISTED_SESSION_KEYS.some((key) => safeGetItem(key) !== null)
    ) {
      clearPersistedSessionKeys();
    }
    return {
      user: null as MeUser | null,
      token: null as string | null,
      refreshToken: null as string | null,
      tenantUuid: null as string | null,
      tenantId: null as string | null,
      tenantSlug: null as string | null,
      membershipUuid: null as string | null,
      workspaceRole: null as string | null,
      tenantMeta: null as TenantMeta | null,
      isAuthenticated: false,
    };
  }

  return {
    user: parseUserSnapshot(safeGetItem(USER_SNAPSHOT_KEY)),
    token,
    refreshToken: sanitizeToken(safeGetItem("@refreshToken")),
    tenantUuid: safeGetItem("@tenantUuid"),
    tenantId: safeGetItem("@tenantId"),
    tenantSlug: safeGetItem("@tenantSlug"),
    membershipUuid: safeGetItem("@membershipUuid"),
    workspaceRole: safeGetItem("@workspaceRole"),
    tenantMeta: {
      logo: safeGetItem("@tenantLogo"),
      requestUrlName: safeGetItem("@tenantRequestUrlName"),
      checkinCode: safeGetItem("@tenantCheckinCode"),
    } as TenantMeta,
    isAuthenticated: true,
  };
}

/**
 * The remembered brand logo is a link the API made at sign-in, and that link
 * can end. Ask for the current one so an old logo mends itself on page load.
 * Shares its request with the sidebar brand list. On any failure the
 * remembered logo stays.
 */
async function refreshRememberedLogo(userUuid: string): Promise<void> {
  const { tenantUuid } = useAuthStore.getState();
  if (!tenantUuid) return;
  try {
    const [{ fetchSwitchableTenants }, { default: environment }] =
      await Promise.all([
        import("@/hooks/useAdoptRecordTenant"),
        import("@api/relay/environment"),
      ]);
    const tenants = await fetchSwitchableTenants(environment, userUuid);
    const current = tenants.find((tenant) => tenant.uuid === tenantUuid);
    const latest = useAuthStore.getState();
    // Someone who switched brand or signed out meanwhile has a newer answer.
    if (!current || latest.tenantUuid !== tenantUuid) return;

    const logo = current.logo ?? null;
    if (logo) safeSetItem("@tenantLogo", logo);
    else safeRemoveItem("@tenantLogo");
    if ((latest.tenantMeta?.logo ?? null) !== logo) {
      useAuthStore.setState({ tenantMeta: { ...latest.tenantMeta, logo } });
    }
  } catch {
    /* keep the remembered logo */
  }
}

const initialSnapshot = readHydratedAuthSnapshot();

export const useAuthStore = create<AuthState>((set, get) => ({
  ...initialSnapshot,
  loading: false,
  error: null,

  login: async (username, password) => {
    set({ loading: true, error: null });
    try {
      const { token } = await loginService(username, password);
      const authToken = token.token;
      const refreshToken = token.refreshToken;
      get().logout(); // Nothing of the last person may be left, here or in storage.
      noteTokenGiven(authToken);
      safeSetItem("@token", authToken);
      if (refreshToken) {
        safeSetItem("@refreshToken", refreshToken);
      }
      safeRemoveItem("@tenantUuid");
      safeRemoveItem("@tenantSlug");
      const { fetchMe } = await import("@api/auth/me");
      const me = await fetchMe();
      persistUserSnapshot(me);

      set({
        user: me,
        token: authToken,
        refreshToken,
        tenantUuid: null,
        tenantSlug: null,
        tenantMeta: null,
        isAuthenticated: true,
        loading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error logging in";
      set({
        error: message,
        loading: false,
      });
      throw new Error(message);
    }
  },

  socialLogin: async (token: string, refreshToken: string) => {
    set({ loading: true, error: null });
    try {
      get().logout(); // Nothing of the last person may be left, here or in storage.
      noteTokenGiven(token);
      safeSetItem("@token", token);
      if (refreshToken) {
        safeSetItem("@refreshToken", refreshToken);
      }
      safeRemoveItem("@tenantUuid");
      safeRemoveItem("@tenantSlug");
      const { fetchMe } = await import("@api/auth/me");
      const me = await fetchMe();
      persistUserSnapshot(me);

      set({
        user: me,
        token,
        refreshToken,
        tenantUuid: null,
        tenantSlug: null,
        isAuthenticated: true,
        loading: false,
      });
    } catch (err) {
      const error = err as Error;
      set({
        error: error.message || "Error logging in",
        loading: false,
      });
    }
  },

  logout: () => {
    clearPersistedSessionKeys();

    // Allow idle Relay warmup again after the next login, clear cached legal
    // status, clear cached GraphQL responses, and drop session-persisted Ask Spark threads.
    resetHotRelayDataPrefetch();
    clearCachedLegalAcceptance();
    clearGraphQLQueryCache();
    clearAllAdminAskThreads();

    set({
      user: null,
      token: null,
      refreshToken: null,
      tenantUuid: null,
      tenantId: null,
      tenantSlug: null,
      membershipUuid: null,
      workspaceRole: null,
      tenantMeta: null,
      isAuthenticated: false,
      error: null,
    });
  },

  loadFromStorage: async () => {
    const hydrated = readHydratedAuthSnapshot();
    if (!hydrated.token) {
      return;
    }

    // Ensure synchronous hydration even when tests populate localStorage after
    // store creation, without clobbering an already-loaded `user` object.
    set((prev) => ({
      user: prev.user ?? hydrated.user,
      token: hydrated.token,
      refreshToken: hydrated.refreshToken,
      tenantUuid: prev.tenantUuid ?? hydrated.tenantUuid,
      tenantId: prev.tenantId ?? hydrated.tenantId,
      tenantSlug: prev.tenantSlug ?? hydrated.tenantSlug,
      membershipUuid: prev.membershipUuid ?? hydrated.membershipUuid,
      workspaceRole: prev.workspaceRole ?? hydrated.workspaceRole,
      tenantMeta: prev.tenantMeta ?? hydrated.tenantMeta,
      isAuthenticated: true,
    }));

    const expectedToken = hydrated.token;
    try {
      const { fetchMe } = await import("@api/auth/me");
      const me = await fetchMe();
      // Ignore stale response if the user signed out or switched accounts while
      // `fetchMe()` was in flight. A renewed sign-in is the same person: it has
      // a new token, here and in storage, and keeps its refresh token.
      const currentToken = safeGetItem("@token") ?? get().token;
      const renewed =
        hydrated.refreshToken !== null &&
        safeGetItem("@refreshToken") === hydrated.refreshToken &&
        currentToken !== null &&
        currentToken === get().token;
      if (currentToken !== expectedToken && !renewed) return;

      persistUserSnapshot(me);
      const latest = get();
      set({
        user: me,
        token: currentToken,
        refreshToken: latest.refreshToken ?? safeGetItem("@refreshToken"),
        tenantUuid: latest.tenantUuid ?? safeGetItem("@tenantUuid"),
        tenantId: latest.tenantId ?? safeGetItem("@tenantId"),
        tenantSlug: latest.tenantSlug ?? safeGetItem("@tenantSlug"),
        membershipUuid: latest.membershipUuid ?? safeGetItem("@membershipUuid"),
        workspaceRole: latest.workspaceRole ?? safeGetItem("@workspaceRole"),
        tenantMeta: latest.tenantMeta ?? {
          logo: safeGetItem("@tenantLogo"),
          requestUrlName: safeGetItem("@tenantRequestUrlName"),
          checkinCode: safeGetItem("@tenantCheckinCode"),
        },
        isAuthenticated: true,
      });
      if (me) void refreshRememberedLogo(me.uuid);
    } catch (err) {
      // That sign-in has ended, or someone else is signed in now: the refusal
      // of the last person must not sign them out. A renewed sign-in has a new
      // token but keeps its refresh token.
      const sameSession =
        safeGetItem("@token") === expectedToken ||
        (hydrated.refreshToken !== null &&
          safeGetItem("@refreshToken") === hydrated.refreshToken);
      if (!sameSession) return;
      const error = err as Error;
      console.error("Error loading user from storage:", error.message);
      // A dropped connection, a page left mid-load or a server hiccup says
      // nothing about the sign-in. Only an actual refusal ends the session.
      const { isAuthErrorMessage } = await import("@api/relay/environment");
      if (error.message !== PROFILE_NOT_FOUND && !isAuthErrorMessage(error.message)) {
        return;
      }
      clearPersistedSessionKeys();
      clearCachedLegalAcceptance();
      clearGraphQLQueryCache();
      set({
        user: null,
        token: null,
        refreshToken: null,
        tenantUuid: null,
        tenantId: null,
        tenantSlug: null,
        membershipUuid: null,
        workspaceRole: null,
        tenantMeta: null,
        isAuthenticated: false,
      });
    }
  },

  setTenant: (
    tenantUuid: string,
    tenantId: string,
    logo?: string | null,
    requestUrlName?: string | null,
    tenantSlug?: string | null,
    checkinCode?: string | null
  ) => {
    safeSetItem("@tenantUuid", tenantUuid);
    safeSetItem("@tenantId", tenantId);
    if (tenantSlug) {
      safeSetItem("@tenantSlug", tenantSlug);
    } else {
      safeRemoveItem("@tenantSlug");
    }

    if (logo) safeSetItem("@tenantLogo", logo);
    else safeRemoveItem("@tenantLogo");
    if (requestUrlName) safeSetItem("@tenantRequestUrlName", requestUrlName);
    else safeRemoveItem("@tenantRequestUrlName");
    if (checkinCode) safeSetItem("@tenantCheckinCode", checkinCode);
    else safeRemoveItem("@tenantCheckinCode");

    set({
      tenantUuid,
      tenantId,
      tenantSlug: tenantSlug ?? null,
      tenantMeta: {
        logo,
        requestUrlName,
        checkinCode,
      },
    });
  },

  setWorkspaceMembership: (membershipUuid, workspaceRole = null) => {
    if (membershipUuid) {
      safeSetItem("@membershipUuid", membershipUuid);
    } else {
      safeRemoveItem("@membershipUuid");
    }
    if (workspaceRole) {
      safeSetItem("@workspaceRole", workspaceRole);
    } else {
      safeRemoveItem("@workspaceRole");
    }
    set({
      membershipUuid,
      workspaceRole: workspaceRole ?? null,
    });
  },

  clearTenant: () => {
    safeRemoveItem("@tenantUuid");
    safeRemoveItem("@tenantId");
    safeRemoveItem("@tenantSlug");
    safeRemoveItem("@membershipUuid");
    safeRemoveItem("@workspaceRole");
    safeRemoveItem("@tenantLogo");
    safeRemoveItem("@tenantRequestUrlName");
    safeRemoveItem("@tenantCheckinCode");

    set({
      tenantUuid: null,
      tenantId: null,
      tenantSlug: null,
      membershipUuid: null,
      workspaceRole: null,
      tenantMeta: null,
    });
  },

  setTenantUuid: (uuid) => {
    const prevUuid = useAuthStore.getState().tenantUuid;
    if (uuid) {
      safeSetItem("@tenantUuid", uuid);
    } else {
      safeRemoveItem("@tenantUuid");
    }

    if (uuid !== prevUuid) {
      safeRemoveItem("@tenantId");
      safeRemoveItem("@tenantSlug");
      safeRemoveItem("@tenantLogo");
      safeRemoveItem("@tenantRequestUrlName");
      safeRemoveItem("@tenantCheckinCode");
      set({
        tenantUuid: uuid,
        tenantId: null,
        tenantSlug: null,
        tenantMeta: null,
      });
      return;
    }

    set({ tenantUuid: uuid });
  },

  setTenantId: (id) => {
    if (id) {
      safeSetItem("@tenantId", id);
    } else {
      safeRemoveItem("@tenantId");
    }

    set({ tenantId: id });
  },

  setRefreshToken: (token) => {
    safeSetItem("@refreshToken", token);
    set({ refreshToken: token });
  },
}));
