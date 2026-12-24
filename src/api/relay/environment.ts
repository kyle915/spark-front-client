import { Environment, Network, RecordSource, Store } from "relay-runtime";
import { useSyncExternalStore } from "react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { noteLegalGate } from "@/legal/acceptance/legalGateStore";
import { resetHotRelayDataPrefetch } from "@/lib/hotRelayPrefetchState";
import { trackRequest } from "@/lib/networkQuiet";
import { takeTurn } from "@/lib/requestTurns";
import {
  findGuardrailError,
  guardrailFromStatus,
  GuardrailError,
} from "./guardrailErrors";
import {
  isSettledMutation,
  scheduleCountsRefresh,
  startCountsHeartbeat,
} from "./countsRefresh";
import { trackLiveQueries } from "./liveQueries";
import { noteTokenGiven, signInHasEnded } from "./signInEnd";
import {
  clearGraphQLQueryCache,
  fetchWithQueryResponseCache,
  invalidateGraphQLQueryCacheForMutation,
} from "./queryResponseCache";
import {
  inferOperationName,
  isPersistedQueryNotFoundErrors,
  sha256Hex,
} from "./persistedQuery";
import type {
  CacheConfig,
  RequestParameters,
  Variables,
  GraphQLResponse,
} from "relay-runtime";

/**
 * The brand and workspace membership selected in the app. For people on more
 * than one brand or holding distinct workspace/provider memberships, the
 * server resolves exact tenant + role scope from X-Spark-Tenant and
 * X-Spark-Membership.
 */
function readLocalStorage(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalStorage(key: string, value: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore quota / non-browser env */
  }
}

function selectedTenantHeader(): Record<string, string> {
  const { tenantUuid, membershipUuid } = useAuthStore.getState();
  const resolvedTenant = tenantUuid ?? readLocalStorage("@tenantUuid");
  const resolvedMembership =
    membershipUuid ?? readLocalStorage("@membershipUuid");
  const headers: Record<string, string> = {};
  if (resolvedTenant) headers["X-Spark-Tenant"] = resolvedTenant;
  if (resolvedMembership) headers["X-Spark-Membership"] = resolvedMembership;
  return headers;
}

const REFRESH_TOKEN_MUTATION = `
  mutation RefreshToken($input: RefreshTokenInput!) {
    refreshToken(input: $input) {
      success
      errors
      token {
        token
      }
    }
  }
`;

const SESSION_EXPIRED = "Session expired. Please login again.";

/**
 * What to tell someone whose session just ended. When the server explains
 * itself after the usual "Authentication required.", its words are used:
 * "login again" is no help to someone whose sign-in is switched off.
 */
export function sessionEndMessage(errors: unknown): string {
  if (!Array.isArray(errors)) return SESSION_EXPIRED;
  for (const error of errors) {
    const said = String((error as { message?: unknown } | null)?.message ?? "");
    const reason = /^Authentication required\.\s+(\S.*)$/s.exec(said)?.[1];
    if (reason) return reason.trim();
  }
  return SESSION_EXPIRED;
}

/** Several requests can end the same session at once; say it once. */
function announceSessionEnd(message: string): void {
  const { alerts, showAlert } = useAlertStore.getState();
  if (alerts?.some((a) => a.message === message)) return;
  showAlert(message, "error");
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Single-flight JWT refresh so concurrent requests hitting an expired token
 * share one refreshToken network round-trip.
 *
 * Non-destructive on transient failures: offline drops, timeouts, 429 rate
 * limits, and 5xx gateway errors (e.g. Cloud Run cold starts) return `null`
 * without wiping `@token` / `@refreshToken` so users aren't kicked to login.
 * Only definitive auth rejections (HTTP 401/403, missing refresh token, or an
 * explicit HTTP 200 GraphQL refusal) clear credentials and log out.
 */
export async function refreshAccessTokenSingleFlight(
  endedMessage: string = SESSION_EXPIRED,
): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const { refreshToken, logout } = useAuthStore.getState();
  const storedRefresh = refreshToken ?? readLocalStorage("@refreshToken");
  if (!storedRefresh) {
    logout();
    announceSessionEnd(endedMessage);
    return null;
  }

  // Signed out, or someone else signed in, while the renewal was on its way:
  // its answer belongs to nobody here any more. Only this page counts: another
  // tab that signs in or out meanwhile does not end this one.
  const person = personNumber;
  const changedHands = () =>
    person !== personNumber ||
    (useAuthStore.getState().refreshToken ?? null) !== (refreshToken ?? null);

  refreshInFlight = (async () => {
    try {
      const refreshResponse = await fetch(
        import.meta.env.VITE_GRAPHQL_ENDPOINT,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: REFRESH_TOKEN_MUTATION,
            variables: { input: { refreshToken: storedRefresh } },
          }),
        },
      );

      if (changedHands()) return null;

      // Definitive auth rejection — revoke local session.
      if (refreshResponse.status === 401 || refreshResponse.status === 403) {
        logout();
        announceSessionEnd(endedMessage);
        return null;
      }

      // Transient gateway / rate-limit failure — preserve stored tokens.
      if (refreshResponse.status === 429 || refreshResponse.status >= 500) {
        return null;
      }

      let refreshResult: {
        data?: {
          refreshToken?: {
            success?: boolean;
            token?: { token?: string | null } | null;
          } | null;
        };
      } | null = null;
      try {
        refreshResult = await refreshResponse.json();
      } catch {
        // Non-JSON proxy/edge error body — treat as transient, do not log out.
        return null;
      }

      if (changedHands()) return null;

      const refreshData = refreshResult?.data?.refreshToken;
      if (refreshData?.success && refreshData?.token?.token) {
        const newToken: string = refreshData.token.token;
        noteTokenGiven(newToken);
        writeLocalStorage("@token", newToken);
        useAuthStore.setState({
          token: newToken,
          refreshToken: storedRefresh,
        });
        return newToken;
      }

      // Server answered cleanly (HTTP 2xx) and explicitly refused the refresh token.
      if (refreshResponse.ok) {
        logout();
        announceSessionEnd(endedMessage);
      }
      return null;
    } catch {
      // Network error / offline / timeout — preserve session tokens for retry.
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function sanitizeToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") {
    return null;
  }
  return trimmed;
}

export function isAuthErrorMessage(rawMessage: unknown): boolean {
  const msg = String(rawMessage ?? "").toLowerCase();
  return (
    msg.includes("signature has expired") ||
    msg.includes("introspection is disabled") ||
    msg.includes("error decoding signature") ||
    msg.includes("authentication required") ||
    msg.includes("not authenticated") ||
    msg.includes("invalid token") ||
    msg.includes("token has expired") ||
    msg.includes("token is invalid") ||
    msg.includes("unauthenticated")
  );
}

export function isAuthErrors(errors: unknown): boolean {
  if (!Array.isArray(errors)) return false;
  return errors.some((error) =>
    isAuthErrorMessage((error as { message?: unknown } | null)?.message),
  );
}

function clearStaleSession(hadToken: boolean, errors: unknown): void {
  clearGraphQLQueryCache();
  useAuthStore.getState().logout();
  if (hadToken) announceSessionEnd(sessionEndMessage(errors));
}

async function postGraphQLOnce(
  payload: Record<string, unknown>,
  token: string | null,
  tenantHeader: Record<string, string>,
  keepalive = false,
): Promise<GraphQLResponse> {
  const body = JSON.stringify(payload);
  const response = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `JWT ${token}` } : {}),
      ...tenantHeader,
    },
    body,
    ...(keepalive && body.length < 60_000 ? { keepalive: true } : {}),
  });

  // A bare HTTP 429 (no JSON body) reads as the GraphQL-level refusal.
  const throttled = guardrailFromStatus(
    response.status,
    response.headers.get("Retry-After"),
  );
  if (throttled) {
    return {
      data: null,
      errors: [
        {
          message: throttled.message,
          extensions: { code: throttled.code, retryAfter: throttled.retryAfter },
        },
      ],
    } as unknown as GraphQLResponse;
  }

  if (response.status === 401) {
    const parsed = (await response.json().catch(() => null)) as
      | { data?: unknown; errors?: unknown }
      | null;
    if (parsed && Array.isArray(parsed.errors) && parsed.errors.length > 0) {
      return parsed as unknown as GraphQLResponse;
    }
    return {
      data: null,
      errors: [{ message: "Authentication required" }],
    } as unknown as GraphQLResponse;
  }

  return (await response.json()) as GraphQLResponse;
}

async function postGraphQLWithApq(
  query: string,
  variables: Variables,
  token: string | null,
  tenantHeader: Record<string, string>,
  operationName?: string,
): Promise<GraphQLResponse> {
  const sha256Hash = await sha256Hex(query);
  const opName = operationName || inferOperationName(query);
  const persistedQuery = { version: 1, sha256Hash };

  const first = await postGraphQLOnce(
    {
      ...(opName ? { operationName: opName } : {}),
      variables,
      extensions: { persistedQuery },
    },
    token,
    tenantHeader,
  );

  const firstBody = first as { errors?: unknown };
  if (isPersistedQueryNotFoundErrors(firstBody.errors)) {
    return postGraphQLOnce(
      {
        query,
        ...(opName ? { operationName: opName } : {}),
        variables,
        extensions: { persistedQuery },
      },
      token,
      tenantHeader,
    );
  }

  return first;
}

async function postGraphQLMutation(
  query: string,
  variables: Variables,
  token: string | null,
  tenantHeader: Record<string, string>,
  operationName?: string,
): Promise<GraphQLResponse> {
  const opName = operationName || inferOperationName(query);
  return postGraphQLOnce(
    {
      query,
      ...(opName ? { operationName: opName } : {}),
      variables,
    },
    token,
    tenantHeader,
    true,
  );
}

/** Every GraphQL request goes through here, so the page knows when its reads are done. */
function fetchGraphQLRaw(
  query: string,
  variables: Variables,
  operationName?: string,
  operationKind: "query" | "mutation" | "subscription" = "query",
): Promise<GraphQLResponse> {
  return trackRequest(waitThenSend(query, variables, operationName, operationKind));
}

/** The token to ask with: a sign-in that has ended is renewed first, once for everybody who waits. */
async function renewedIfEnded(asked: string): Promise<string> {
  if (!signInHasEnded(asked)) return asked;
  const { token, refreshToken } = useAuthStore.getState();
  const held = sanitizeToken(token);
  if (held && held !== asked && !signInHasEnded(held)) return held;
  // Nothing to renew with: the server decides, as this device's clock may be wrong.
  if (!sanitizeToken(refreshToken) && !sanitizeToken(readLocalStorage("@refreshToken"))) return asked;
  return (await refreshAccessTokenSingleFlight()) ?? asked;
}

/** Reads take turns; a change someone made goes out at once. */
async function waitThenSend(
  query: string,
  variables: Variables,
  operationName: string | undefined,
  operationKind: "query" | "mutation" | "subscription",
): Promise<GraphQLResponse> {
  // Read before any wait: the answer belongs to the person and brand that asked.
  const asked =
    sanitizeToken(readLocalStorage("@token")) ??
    sanitizeToken(useAuthStore.getState().token);
  const tenantHeader = selectedTenantHeader();
  const person = personNumber;
  const leave = operationKind === "query" ? await takeTurn() : undefined;
  try {
    const token = asked && person === personNumber ? await renewedIfEnded(asked) : asked;
    // Signed out while waiting: the question is not sent for someone who left. A change
    // they made was not saved, and says so the way a refusal does.
    if (person !== personNumber) {
      const errors = operationKind === "mutation" ? [{ message: "Authentication required." }] : undefined;
      return { data: null, ...(errors ? { errors } : {}) } as unknown as GraphQLResponse;
    }
    return await sendGraphQL(query, variables, operationName, operationKind, token, tenantHeader);
  } finally {
    leave?.();
  }
}

async function sendGraphQL(
  query: string,
  variables: Variables,
  operationName: string | undefined,
  operationKind: "query" | "mutation" | "subscription",
  token: string | null,
  tenantHeader: Record<string, string>,
): Promise<GraphQLResponse> {
  const person = personNumber;
  const result =
    operationKind === "mutation"
      ? await postGraphQLMutation(query, variables, token, tenantHeader, operationName)
      : await postGraphQLWithApq(query, variables, token, tenantHeader, operationName);

  // Terms not accepted yet (LEGAL_ACCEPTANCE_REQUIRED): show the clickwrap.
  noteLegalGate(result);

  const body = result as { errors?: unknown };
  // A refusal of someone who has left must not sign out the next person.
  if (isAuthErrors(body.errors) && person === personNumber) {
    const refreshToken =
      sanitizeToken(useAuthStore.getState().refreshToken) ??
      sanitizeToken(readLocalStorage("@refreshToken"));
    if (!refreshToken) {
      clearStaleSession(Boolean(token), body.errors);
      return result;
    }

    const newToken = await refreshAccessTokenSingleFlight(
      sessionEndMessage(body.errors),
    );
    if (!newToken) {
      clearGraphQLQueryCache();
      return result;
    }

    const retried =
      operationKind === "mutation"
        ? await postGraphQLMutation(query, variables, newToken, tenantHeader, operationName)
        : await postGraphQLWithApq(query, variables, newToken, tenantHeader, operationName);
    noteLegalGate(retried);
    const retriedBody = retried as { errors?: unknown };
    if (isAuthErrors(retriedBody.errors)) {
      clearStaleSession(true, retriedBody.errors);
    }
    return retried;
  }

  return result;
}

/**
 * Rate limits, export/bulk caps and oversized queries are the server saying
 * "not now", not a broken page: one toast for the burst, and an error whose
 * message is the server's own sentence so `onError` handlers and the page
 * error boundary show it as-is. Mutations always fail on one (an export that
 * was refused must not look like it started); a query fails only when the
 * server sent no data.
 */
function surfaceGuardrail(
  operationKind: "query" | "mutation" | "subscription",
  response: GraphQLResponse,
): GraphQLResponse {
  const body = response as { data?: unknown; errors?: unknown };
  const hit = findGuardrailError(body.errors);
  if (!hit) return response;
  useAlertStore.getState().showGuardrail(hit);
  if (body.data == null || operationKind === "mutation") {
    throw new GuardrailError(hit);
  }
  return response;
}

export interface AuthenticatedGraphQLResult<
  TData = Record<string, unknown>,
> {
  data?: TData | null;
  errors?: Array<{
    message: string;
    extensions?: Record<string, unknown>;
  }>;
}

export interface ExecuteAuthenticatedGraphQLOptions {
  operationName?: string;
  operationKind?: "query" | "mutation";
  bypassCache?: boolean;
}

function currentScopeCacheKey(): string {
  const { tenantUuid, membershipUuid, token } = useAuthStore.getState();
  const resolvedTenant = tenantUuid ?? readLocalStorage("@tenantUuid") ?? "";
  const resolvedMembership =
    membershipUuid ?? readLocalStorage("@membershipUuid") ?? "";
  const resolvedToken =
    sanitizeToken(readLocalStorage("@token")) ?? sanitizeToken(token) ?? "";
  return `${resolvedTenant}|${resolvedMembership}|${resolvedToken.slice(-16)}`;
}

function inferOperationKind(query: string): "query" | "mutation" {
  return /^\s*mutation\b/i.test(query) ? "mutation" : "query";
}

/**
 * Shared authenticated GraphQL helper for imperative callers outside Relay's
 * codegen hooks (approvals batch actions, XLSX bulk upload, brand launch
 * wizard). Carries `X-Spark-Tenant`, legal-gate handling, single-flight JWT
 * refresh + retry, guardrail toasts, and post-mutation sidebar count refresh.
 */
export async function executeAuthenticatedGraphQL<
  TData = Record<string, unknown>,
>(
  query: string,
  variables: Variables = {},
  options: ExecuteAuthenticatedGraphQLOptions = {},
): Promise<AuthenticatedGraphQLResult<TData>> {
  const operationKind = options.operationKind ?? inferOperationKind(query);
  if (operationKind === "mutation") {
    invalidateGraphQLQueryCacheForMutation(query, options.operationName);
  }
  const raw =
    operationKind === "query"
      ? await fetchWithQueryResponseCache({
          scopeKey: currentScopeCacheKey(),
          query,
          variables,
          force: Boolean(options.bypassCache),
          execute: () =>
            fetchGraphQLRaw(query, variables, options.operationName, operationKind),
        })
      : await fetchGraphQLRaw(
          query,
          variables,
          options.operationName,
          operationKind,
        );
  const checked = surfaceGuardrail(operationKind, raw);
  const typed = checked as unknown as AuthenticatedGraphQLResult<TData>;
  if (operationKind === "mutation" && !typed.errors?.length && typed.data != null) {
    invalidateGraphQLQueryCacheForMutation(query, options.operationName);
    scheduleCountsRefresh(environment);
  }
  return typed;
}

/** Goes up when the person signed in here leaves, or is no longer the same one. */
let personNumber = 0;

/** Resolves once somebody is signed in. */
function someoneSignedIn(): Promise<void> {
  return new Promise((resolve) => {
    if (useAuthStore.getState().token) return resolve();
    const stop = useAuthStore.subscribe((state) => {
      if (!state.token) return;
      stop();
      resolve();
    });
  });
}

/**
 * Relay hands an answer that is still on its way to whoever asks the same
 * question next. After a sign-out that is another person, and for a question
 * that does not name its brand, another brand. True when the answer is not
 * for them, once there is someone to ask it for.
 */
async function askedForAnother(
  asked: { person: number; brand?: string },
  variables: Variables,
): Promise<boolean> {
  if (asked.person !== personNumber) {
    await someoneSignedIn();
    return true;
  }
  return (
    asked.brand !== selectedTenantHeader()["X-Spark-Tenant"] &&
    !/tenant/i.test(JSON.stringify(variables))
  );
}

async function fetchRelay(
  params: RequestParameters,
  variables: Variables,
  cacheConfig?: CacheConfig,
): Promise<GraphQLResponse> {
  const asked = { person: personNumber, brand: selectedTenantHeader()["X-Spark-Tenant"] };
  const response = await fetchRelayOnce(params, variables, cacheConfig);
  if (params.operationKind !== "query") return response;
  // The sign-in has ended and the page is on its way to /login: the question
  // waits for the next person instead of failing in the page that is leaving.
  const ended = refusedAndSignedOut(response);
  if (ended) await someoneSignedIn();
  if (ended || (await askedForAnother(asked, variables))) {
    return fetchRelay(params, variables, cacheConfig);
  }
  return response;
}

function refusedAndSignedOut(response: GraphQLResponse): boolean {
  return (
    isAuthErrors((response as { errors?: unknown }).errors) &&
    !useAuthStore.getState().token &&
    !import.meta.env.VITEST
  );
}

function fetchRelayOnce(
  params: RequestParameters,
  variables: Variables,
  cacheConfig?: CacheConfig,
) {
  const queryText = params.text ?? "";
  if (params.operationKind === "mutation") {
    invalidateGraphQLQueryCacheForMutation(queryText, params.name);
  }
  const rawPromise =
    params.operationKind === "query"
      ? fetchWithQueryResponseCache({
          scopeKey: currentScopeCacheKey(),
          query: queryText,
          variables,
          force: Boolean(cacheConfig?.force),
          execute: () =>
            fetchGraphQLRaw(queryText, variables, params.name, params.operationKind),
        })
      : fetchGraphQLRaw(queryText, variables, params.name, params.operationKind);
  const pending = rawPromise.then((response) => {
    const checked = surfaceGuardrail(params.operationKind, response);
    if (params.operationKind !== "query" && refusedAndSignedOut(checked)) {
      // Stale session already cleared and PrivateRoute is navigating to /login;
      // keep Relay suspended for the microtask so the unmounting tree does not
      // throw "Authentication required" into ErrorBoundary.
      return new Promise<GraphQLResponse>(() => {});
    }
    return checked;
  });
  // Anything that changed data may have changed a count somewhere: re-read
  // the shared counts so badges, tabs and tiles match without a reload.
  void pending
    .then((response) => {
      if (isSettledMutation(params, response)) {
        invalidateGraphQLQueryCacheForMutation(queryText, params.name);
        scheduleCountsRefresh(environment);
      }
    })
    .catch(() => {
      /* the caller handles the failure; nothing to refresh */
    });
  return pending;
}

const recordSource = new RecordSource();

const environment = new Environment({
  network: Network.create(fetchRelay),
  store: new Store(recordSource),
  getDataID: (payload) => {
    if (payload.__typename && payload.id != null) {
      return `${payload.__typename}:${payload.id}`;
    }
    return null;
  },
});

startCountsHeartbeat(environment);
trackLiveQueries(environment);

// Nothing the last person was shown may be there for the next one.
// (Component tests stand a plain function in for the store, hence the "?.".)
useAuthStore.subscribe?.((now, before) => {
  const left = Boolean(before.token) && !now.token;
  const replaced =
    Boolean(before.user?.uuid && now.user?.uuid) && before.user?.uuid !== now.user?.uuid;
  if (!left && !replaced) return;
  personNumber += 1;
  clearGraphQLQueryCache();
  recordSource.clear();
});

let workspaceEpoch = 0;
const workspaceListeners = new Set<() => void>();

function subscribeWorkspaceEpoch(listener: () => void): () => void {
  workspaceListeners.add(listener);
  return () => {
    workspaceListeners.delete(listener);
  };
}

function getWorkspaceEpoch(): number {
  return workspaceEpoch;
}

/**
 * Monotonically increasing epoch bumped on explicit workspace switches so
 * AuthenticatedShell remounts active route queries cleanly without reloading
 * the browser tab or unmounting sidebar/topbar chrome.
 */
export function useWorkspaceEpoch(): number {
  return useSyncExternalStore(
    subscribeWorkspaceEpoch,
    getWorkspaceEpoch,
    getWorkspaceEpoch,
  );
}

/**
 * Clear cached tenant records in Relay's RecordSource, re-key active route
 * queries, and refresh sidebar counts — zero full-tab reload required.
 */
export function resetRelayStore(): void {
  clearGraphQLQueryCache();
  recordSource.clear();
  resetHotRelayDataPrefetch();
  workspaceEpoch += 1;
  for (const listener of workspaceListeners) {
    listener();
  }
  scheduleCountsRefresh(environment, 0);
}

export default environment;
