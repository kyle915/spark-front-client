import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { commitMutation, fetchQuery } from "react-relay";
import { create } from "zustand";
import environment, { useWorkspaceEpoch } from "@/api/relay/environment";
import { MyPreferencesQuery } from "@/api/queries/MyPreferencesQuery";
import type { MyPreferencesQuery as MyPreferencesQueryType } from "@api/queries/__generated__/MyPreferencesQuery.graphql";
import { SetMyPreferencesMutation } from "@/api/mutations/SetMyPreferencesMutation";
import type { SetMyPreferencesMutation as SetMyPreferencesMutationType } from "@api/mutations/__generated__/SetMyPreferencesMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useRetailerRenames, useRetailerRenamesStore } from "@/store/retailerRenamesStore";
import {
  inChains,
  storeNameOf,
  textNamesChain,
  type RetailerRenames,
} from "@/shared/chainNames";
import {
  currentChains,
  formatTerritorySummary,
  normalizeTerritoryChains,
  normalizeTerritoryStates,
} from "@/shared/usStates";

export type TerritoryMode = "territory" | "national";

export interface TerritoryConfig {
  states: string[];
  chains: string[];
  mode: TerritoryMode;
}

export interface ActiveTerritoryScope {
  active: boolean;
  states: string[];
  chains: string[];
  mode: TerritoryMode;
  summaryLabel: string;
  /** Names staff combined, for lists filtered in the browser. */
  renames?: RetailerRenames;
}

export interface TerritoryScopeOverride {
  states?: readonly string[];
  chains?: readonly string[];
}

export const TerritoryScopeOverrideContext =
  createContext<TerritoryScopeOverride | null>(null);

export function TerritoryScopeOverrideProvider(props: {
  value: TerritoryScopeOverride | null;
  children: ReactNode;
}) {
  return createElement(
    TerritoryScopeOverrideContext.Provider,
    { value: props.value },
    props.children,
  );
}

export const EMPTY_TERRITORY: TerritoryConfig = {
  states: [],
  chains: [],
  mode: "national",
};

const STORAGE_PREFIX = "@spark.territory.v1";

export function buildTerritoryStorageKey(
  userId: string | null | undefined,
  tenantKey: string,
): string {
  return `${STORAGE_PREFIX}:${(userId ?? "").trim() || "anon"}:${tenantKey || "default"}`;
}

export function resolveTenantTerritoryKey(
  tenantUuid: string | null | undefined,
  tenantId: string | null | undefined,
): string {
  return (tenantUuid ?? "").trim() || (tenantId ?? "").trim() || "default";
}

export function normalizeTerritoryConfig(
  raw: Partial<TerritoryConfig> | null | undefined,
): TerritoryConfig {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_TERRITORY };
  }
  const states = Array.isArray(raw.states)
    ? normalizeTerritoryStates(raw.states)
    : [];
  const chains = Array.isArray(raw.chains)
    ? normalizeTerritoryChains(raw.chains)
    : [];
  const hasSaved = states.length > 0 || chains.length > 0;
  const mode: TerritoryMode =
    hasSaved && raw.mode === "territory" ? "territory" : "national";
  return { states, chains, mode };
}

function readLocalTerritory(storageKey: string): TerritoryConfig | null {
  if (
    typeof localStorage === "undefined" ||
    typeof localStorage.getItem !== "function"
  ) {
    return null;
  }
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TerritoryConfig>;
    return normalizeTerritoryConfig(parsed);
  } catch {
    return null;
  }
}

function writeLocalTerritory(storageKey: string, cfg: TerritoryConfig): void {
  if (
    typeof localStorage === "undefined" ||
    typeof localStorage.setItem !== "function"
  ) {
    return;
  }
  try {
    if (cfg.states.length === 0 && cfg.chains.length === 0) {
      localStorage.removeItem(storageKey);
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify(cfg));
  } catch {
    /* ignore storage quota / private mode */
  }
}

function removeLocalTerritory(storageKey: string): void {
  if (
    typeof localStorage === "undefined" ||
    typeof localStorage.removeItem !== "function"
  ) {
    return;
  }
  try {
    localStorage.removeItem(storageKey);
  } catch {
    /* ignore */
  }
}

function persistTerritoryToServer(
  tenantKey: string,
  payload: TerritoryConfig | null,
): void {
  const token = useAuthStore.getState().token;
  if (!token) return;
  try {
    commitMutation<SetMyPreferencesMutationType>(environment, {
      mutation: SetMyPreferencesMutation,
      variables: {
        input: {
          prefs: {
            territoriesByTenant: {
              [tenantKey]: payload,
            },
          },
        },
      },
      onError: () => {
        /* graceful fallback — localStorage already saved */
      },
    });
  } catch {
    /* graceful fallback in offline/test environments */
  }
}

interface TerritoryStoreState {
  activeContextKey: string | null;
  activeTenantKey: string;
  territory: TerritoryConfig;
  hydratedKeys: Record<string, boolean>;
  dirtyKeys: Record<string, boolean>;
  syncContext: (userId: string | null | undefined, tenantKey: string) => void;
  setTerritory: (next: {
    states: readonly string[];
    chains: readonly string[];
    mode?: TerritoryMode;
  }) => void;
  setMode: (mode: TerritoryMode) => void;
  clearTerritory: () => void;
  hydrateFromServer: (
    userId: string | null | undefined,
    tenantKey: string,
  ) => Promise<void>;
  resetForTests: () => void;
}

const inFlightHydrations = new Map<string, Promise<void>>();

export const useTerritoryStore = create<TerritoryStoreState>((set, get) => ({
  activeContextKey: null,
  activeTenantKey: "default",
  territory: { ...EMPTY_TERRITORY },
  hydratedKeys: {},
  dirtyKeys: {},

  syncContext: (userId, tenantKey) => {
    const contextKey = buildTerritoryStorageKey(userId, tenantKey);
    if (get().activeContextKey === contextKey) return;
    const local = readLocalTerritory(contextKey) ?? { ...EMPTY_TERRITORY };
    set({
      activeContextKey: contextKey,
      activeTenantKey: tenantKey,
      territory: local,
    });
  },

  setTerritory: (next) => {
    const { user, tenantUuid, tenantId } = useAuthStore.getState();
    const tenantKey = resolveTenantTerritoryKey(tenantUuid, tenantId);
    const contextKey =
      get().activeContextKey ?? buildTerritoryStorageKey(user?.id, tenantKey);
    const states = normalizeTerritoryStates(next.states);
    const chains = normalizeTerritoryChains(next.chains);
    const hasSaved = states.length > 0 || chains.length > 0;
    const mode: TerritoryMode = hasSaved
      ? next.mode === "national"
        ? "national"
        : "territory"
      : "national";
    const normalized: TerritoryConfig = { states, chains, mode };

    writeLocalTerritory(contextKey, normalized);
    set((state) => ({
      activeContextKey: contextKey,
      activeTenantKey: tenantKey,
      territory: normalized,
      dirtyKeys: { ...state.dirtyKeys, [contextKey]: true },
    }));
    persistTerritoryToServer(tenantKey, hasSaved ? normalized : null);
  },

  setMode: (mode) => {
    const cur = get().territory;
    const hasSaved = cur.states.length > 0 || cur.chains.length > 0;
    const nextMode: TerritoryMode =
      hasSaved && mode === "territory" ? "territory" : "national";
    if (cur.mode === nextMode) return;
    const { user, tenantUuid, tenantId } = useAuthStore.getState();
    const tenantKey = resolveTenantTerritoryKey(tenantUuid, tenantId);
    const contextKey =
      get().activeContextKey ?? buildTerritoryStorageKey(user?.id, tenantKey);
    const updated: TerritoryConfig = {
      states: cur.states,
      chains: cur.chains,
      mode: nextMode,
    };
    writeLocalTerritory(contextKey, updated);
    set((state) => ({
      territory: updated,
      dirtyKeys: { ...state.dirtyKeys, [contextKey]: true },
    }));
    persistTerritoryToServer(tenantKey, hasSaved ? updated : null);
  },

  clearTerritory: () => {
    const { user, tenantUuid, tenantId } = useAuthStore.getState();
    const tenantKey = resolveTenantTerritoryKey(tenantUuid, tenantId);
    const contextKey =
      get().activeContextKey ?? buildTerritoryStorageKey(user?.id, tenantKey);
    removeLocalTerritory(contextKey);
    set((state) => ({
      activeContextKey: contextKey,
      activeTenantKey: tenantKey,
      territory: { ...EMPTY_TERRITORY },
      dirtyKeys: { ...state.dirtyKeys, [contextKey]: true },
    }));
    persistTerritoryToServer(tenantKey, null);
  },

  hydrateFromServer: async (userId, tenantKey) => {
    const token = useAuthStore.getState().token;
    if (!token) return;
    const contextKey = buildTerritoryStorageKey(userId, tenantKey);
    if (get().hydratedKeys[contextKey]) return;
    const existing = inFlightHydrations.get(contextKey);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const res = await fetchQuery<MyPreferencesQueryType>(
          environment,
          MyPreferencesQuery,
          {},
        ).toPromise();
        const rawPrefs = res?.myPreferences?.prefs as
          | {
              territoriesByTenant?: Record<string, Partial<TerritoryConfig> | null>;
              territory?: Partial<TerritoryConfig> | null;
            }
          | null
          | undefined;
        const serverRaw =
          rawPrefs?.territoriesByTenant?.[tenantKey] ??
          rawPrefs?.territory ??
          null;
        // Preserve local optimistic edits made while fetch was in flight.
        if (get().dirtyKeys[contextKey]) return;
        if (!serverRaw) return;
        const normalized = normalizeTerritoryConfig(serverRaw);
        const hasSaved =
          normalized.states.length > 0 || normalized.chains.length > 0;
        if (!hasSaved) return;
        writeLocalTerritory(contextKey, normalized);
        if (get().activeContextKey === contextKey) {
          set({ territory: normalized });
        }
      } catch {
        // Fail silently when offline or in unit/E2E mocks without MyPreferences.
      } finally {
        set((state) => ({
          hydratedKeys: state.hydratedKeys[contextKey]
            ? state.hydratedKeys
            : { ...state.hydratedKeys, [contextKey]: true },
        }));
        inFlightHydrations.delete(contextKey);
      }
    })();
    inFlightHydrations.set(contextKey, promise);
    return promise;
  },

  resetForTests: () => {
    inFlightHydrations.clear();
    set({
      activeContextKey: null,
      activeTenantKey: "default",
      territory: { ...EMPTY_TERRITORY },
      hydratedKeys: {},
      dirtyKeys: {},
    });
  },
}));

export function selectTerritoryHydrationReady(
  hydratedKeys: Record<string, boolean>,
  token: string | null | undefined,
  userId: string | null | undefined,
  tenantKey: string,
): boolean {
  if (!token) return true;
  const contextKey = buildTerritoryStorageKey(userId, tenantKey);
  return Boolean(hydratedKeys[contextKey]);
}

export function useTerritoryHydrationReady(): boolean {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const token = useAuthStore((s) => s.token);
  const tenantUuid = useAuthStore((s) => s.tenantUuid);
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantKey = resolveTenantTerritoryKey(tenantUuid, tenantId);
  const contextKey = buildTerritoryStorageKey(userId, tenantKey);
  const hydrated = useTerritoryStore((s) => Boolean(s.hydratedKeys[contextKey]));
  return !token || hydrated;
}

const INACTIVE_TERRITORY_SCOPE: ActiveTerritoryScope = Object.freeze({
  active: false,
  states: [],
  chains: [],
  mode: "national",
  summaryLabel: "",
});

export function useTerritory() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const token = useAuthStore((s) => s.token);
  const tenantUuid = useAuthStore((s) => s.tenantUuid);
  const tenantId = useAuthStore((s) => s.tenantId);
  const epoch = useWorkspaceEpoch();
  const tenantKey = resolveTenantTerritoryKey(tenantUuid, tenantId);
  const contextKey = buildTerritoryStorageKey(userId, tenantKey);

  const activeContextKey = useTerritoryStore((s) => s.activeContextKey);
  const storedTerritory = useTerritoryStore((s) => s.territory);
  const hydrated = useTerritoryStore((s) => Boolean(s.hydratedKeys[contextKey]));
  const syncContext = useTerritoryStore((s) => s.syncContext);
  const hydrateFromServer = useTerritoryStore((s) => s.hydrateFromServer);
  const setTerritory = useTerritoryStore((s) => s.setTerritory);
  const setMode = useTerritoryStore((s) => s.setMode);
  const clearTerritory = useTerritoryStore((s) => s.clearTerritory);

  useEffect(() => {
    syncContext(userId, tenantKey);
    if (token) {
      void hydrateFromServer(userId, tenantKey);
    }
  }, [userId, tenantKey, token, epoch, syncContext, hydrateFromServer]);

  const saved = useMemo(
    () =>
      activeContextKey === contextKey
        ? storedTerritory
        : (readLocalTerritory(contextKey) ?? EMPTY_TERRITORY),
    [activeContextKey, contextKey, storedTerritory],
  );
  // A retailer saved before staff combined it goes by the name reports use now.
  const renames = useRetailerRenames(saved.chains.length > 0);
  const territory = useMemo(
    () => (renames ? { ...saved, chains: currentChains(saved.chains, renames) } : saved),
    [saved, renames],
  );

  const hasSaved = territory.states.length > 0 || territory.chains.length > 0;
  const summaryLabel = useMemo(
    () => formatTerritorySummary(territory.states, territory.chains),
    [territory.states, territory.chains],
  );
  const territoryHydrated = !token || hydrated;

  return {
    territory,
    hasSaved,
    summaryLabel,
    territoryHydrated,
    setTerritory,
    setMode,
    clearTerritory,
  };
}

export function useActiveTerritoryScope(): ActiveTerritoryScope {
  const { isClient } = useSparkRole();
  const { territory, hasSaved, summaryLabel } = useTerritory();
  const override = useContext(TerritoryScopeOverrideContext);
  const active = isClient && hasSaved && territory.mode === "territory";

  const overrideStatesKey = override?.states
    ? normalizeTerritoryStates(override.states).join("\u001f")
    : "";
  const overrideChains = override?.chains ?? [];
  const renames = useRetailerRenames(
    overrideChains.length > 0 || (active && territory.chains.length > 0),
  );
  const overrideChainsKey = currentChains(overrideChains, renames).join("\u001f");
  const hasOverride =
    overrideStatesKey.length > 0 || overrideChainsKey.length > 0;

  const baseStatesKey = active ? territory.states.join("\u001f") : "";
  const baseChainsKey = active ? territory.chains.join("\u001f") : "";

  return useMemo<ActiveTerritoryScope>(() => {
    if (hasOverride) {
      const states = overrideStatesKey
        ? overrideStatesKey.split("\u001f")
        : baseStatesKey
          ? baseStatesKey.split("\u001f")
          : [];
      const chains = overrideChainsKey
        ? overrideChainsKey.split("\u001f")
        : baseChainsKey
          ? baseChainsKey.split("\u001f")
          : [];
      return {
        active: true,
        states,
        chains,
        mode: "territory",
        summaryLabel: formatTerritorySummary(states, chains),
        renames,
      };
    }
    if (!active) return INACTIVE_TERRITORY_SCOPE;
    return {
      active: true,
      states: baseStatesKey ? baseStatesKey.split("\u001f") : [],
      chains: baseChainsKey ? baseChainsKey.split("\u001f") : [],
      mode: "territory",
      summaryLabel,
      renames,
    };
  }, [
    hasOverride,
    overrideStatesKey,
    overrideChainsKey,
    active,
    baseStatesKey,
    baseChainsKey,
    summaryLabel,
    renames,
  ]);
}

export function territoryFilterArgs(scope: ActiveTerritoryScope): {
  states?: string[];
  chains?: string[];
} {
  if (!scope.active) return {};
  return {
    ...(scope.states.length > 0 ? { states: scope.states } : {}),
    ...(scope.chains.length > 0 ? { chains: scope.chains } : {}),
  };
}

/**
 * Pure client-side predicate mirroring backend territory scope (`states` AND `chains`).
 * Useful on views whose query returns workspace-wide rows before a per-page filter.
 * The store's name decides its chain; `text` is read only when the row names no store.
 */
export function matchesTerritoryScope(
  scope: ActiveTerritoryScope,
  item: {
    stateCode?: string | null;
    market?: string | null;
    retailer?: string | null;
    storeLabel?: string | null;
    address?: string | null;
    text?: string | null;
  },
): boolean {
  if (!scope.active) return true;
  if (scope.states.length > 0) {
    const stateSet = new Set(scope.states.map((s) => s.trim().toUpperCase()));
    const direct = (item.stateCode || "").trim().toUpperCase();
    const market = (item.market || "").trim();
    const store = (item.storeLabel || "").trim();
    const haystack =
      `${direct} ${market} ${store} ${item.address || ""} ${item.text || ""}`.toUpperCase();
    const matchedState =
      (direct.length === 2 && stateSet.has(direct)) ||
      Array.from(stateSet).some((code) =>
        new RegExp(`(?:^|[,\\s\\-(])${code}(?:$|[,\\s\\-)\\d])`).test(haystack),
      );
    if (!matchedState) return false;
  }
  if (scope.chains.length > 0) {
    const store = storeNameOf([item.retailer, item.storeLabel]);
    const matchedChain = store
      ? inChains(store, scope.chains, item.address, scope.renames)
      : textNamesChain(item.text, scope.chains);
    if (!matchedChain) return false;
  }
  return true;
}

/**
 * Pure non-React reader returning exact `territoryFilterArgs` for intent/idle
 * Relay query prefetching without triggering `MyPreferencesQuery`.
 */
export function readCurrentTerritoryFilterArgs(isClient: boolean): {
  states?: string[];
  chains?: string[];
} {
  if (!isClient) return {};
  const auth = useAuthStore.getState();
  const userId = auth.user?.id ?? null;
  const tenantKey = resolveTenantTerritoryKey(auth.tenantUuid, auth.tenantId);
  const contextKey = buildTerritoryStorageKey(userId, tenantKey);
  const store = useTerritoryStore.getState();
  const territory =
    store.activeContextKey === contextKey
      ? store.territory
      : (readLocalTerritory(contextKey) ?? EMPTY_TERRITORY);
  const hasSaved = territory.states.length > 0 || territory.chains.length > 0;
  if (!hasSaved || territory.mode !== "territory") return {};
  const held = useRetailerRenamesStore.getState();
  const renames = held.tenantId === String(auth.tenantId) ? held.renames : undefined;
  const chains = renames ? currentChains(territory.chains, renames) : territory.chains;
  return {
    ...(territory.states.length > 0 ? { states: territory.states } : {}),
    ...(chains.length > 0 ? { chains } : {}),
  };
}
