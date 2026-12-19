/**
 * Shared HTTP & lightweight GraphQL client helpers for non-Relay calls.
 * Consolidates `apiOrigin()`, `authHeader()`, `tenantHeaders()`, single-flight
 * JWT refresh on 401, guardrail-aware error parsing, `requestJson()`,
 * `requestStream()`, and `postGql()`.
 */

import { useAuthStore } from "@/store/authStore";
import {
  findGuardrailError,
  GuardrailError,
  guardrailFromStatus,
} from "./relay/guardrailErrors";

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function cleanToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return null;
  return trimmed;
}

export function apiOrigin(): string {
  const endpoint = (import.meta.env.VITE_GRAPHQL_ENDPOINT ?? "").trim();
  if (!endpoint) return "";
  try {
    return new URL(endpoint).origin;
  } catch {
    return "";
  }
}

export function authHeader(): Record<string, string> {
  const stateToken = cleanToken(useAuthStore.getState?.()?.token);
  const storedToken = cleanToken(readStorage("@token"));
  const token = stateToken ?? storedToken;
  return token ? { Authorization: `JWT ${token}` } : {};
}

export function tenantHeaders(): Record<string, string> {
  const state = useAuthStore.getState?.();
  const resolvedTenant = cleanToken(state?.tenantUuid) ?? cleanToken(readStorage("@tenantUuid"));
  const resolvedMembership =
    cleanToken(state?.membershipUuid) ?? cleanToken(readStorage("@membershipUuid"));
  const headers: Record<string, string> = {};
  if (resolvedTenant) headers["X-Spark-Tenant"] = resolvedTenant;
  if (resolvedMembership) headers["X-Spark-Membership"] = resolvedMembership;
  return headers;
}

function hasRefreshToken(): boolean {
  const stateRefresh = cleanToken(useAuthStore.getState?.()?.refreshToken);
  return Boolean(stateRefresh ?? cleanToken(readStorage("@refreshToken")));
}

function buildHeaders(extra?: HeadersInit): Record<string, string> {
  const merged: Record<string, string> = {
    ...authHeader(),
    ...tenantHeaders(),
  };
  if (extra) {
    new Headers(extra).forEach((value, key) => {
      merged[key] = value;
    });
  }
  return merged;
}

function headersWithFreshToken(base: Record<string, string>, token: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) {
    if (k.toLowerCase() === "authorization") continue;
    next[k] = v;
  }
  next.Authorization = `JWT ${token}`;
  return next;
}

export interface RequestStreamOptions {
  /** Retry once via single-flight JWT refresh on HTTP 401 when a refresh token exists. Default true. */
  retryOnAuth?: boolean;
}

/**
 * Execute an authenticated REST/SSE request with `Authorization`,
 * `X-Spark-Tenant`, and `X-Spark-Membership` headers and optional single-flight
 * JWT refresh on HTTP 401. Callers retain ownership of the `Response` body.
 */
export async function requestStream(
  url: string,
  init: RequestInit = {},
  options?: RequestStreamOptions,
): Promise<Response> {
  const baseHeaders = buildHeaders(init.headers);
  const resp = await fetch(url, { ...init, headers: baseHeaders });
  if (
    resp.status !== 401 ||
    options?.retryOnAuth === false ||
    init.signal?.aborted ||
    !hasRefreshToken()
  ) {
    return resp;
  }
  const { refreshAccessTokenSingleFlight } = await import("@/api/relay/environment");
  const newToken = await refreshAccessTokenSingleFlight();
  if (!newToken || init.signal?.aborted) {
    return resp;
  }
  return fetch(url, {
    ...init,
    headers: headersWithFreshToken(baseHeaders, newToken),
  });
}

/**
 * Extract a user-facing error message from a failed HTTP response, recognizing
 * Spark anti-scraping guardrail codes and JSON `{ reason, message, error }` fields.
 */
export async function parseGuardrailError(
  resp: Response,
  fallback: string,
): Promise<string> {
  const statusHit = guardrailFromStatus(
    resp.status,
    resp.headers?.get?.("retry-after") ?? null,
  );
  try {
    const data = (await resp.json()) as {
      reason?: string;
      message?: string;
      error?: string;
      errors?: unknown;
    };
    const gqlHit = findGuardrailError(data?.errors);
    if (gqlHit) return gqlHit.message;
    if (typeof data?.reason === "string" && data.reason.trim()) {
      return data.reason.trim();
    }
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data?.error === "string" && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    /* non-JSON response */
  }
  if (statusHit) {
    return new GuardrailError(statusHit).message;
  }
  return `${fallback} (${resp.status})`;
}

export interface RequestJsonOptions extends RequestStreamOptions {
  /** Fallback prefix when the server returns a non-JSON error body. */
  fallbackError?: string;
}

/**
 * Execute an authenticated JSON request with tenant headers, single-flight JWT
 * refresh on 401, and structured guardrail/JSON error parsing.
 */
export async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  options?: RequestJsonOptions,
): Promise<T> {
  const headers = buildHeaders(init.headers);
  const hasAccept = Object.keys(headers).some((k) => k.toLowerCase() === "accept");
  if (!hasAccept) {
    headers.Accept = "application/json";
  }
  const hasContentType = Object.keys(headers).some(
    (k) => k.toLowerCase() === "content-type",
  );
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!hasContentType && init.body && !isFormData) {
    headers["Content-Type"] = "application/json";
  }
  const resp = await requestStream(url, { ...init, headers }, options);
  if (!resp.ok) {
    throw new Error(
      await parseGuardrailError(resp, options?.fallbackError ?? "Request failed"),
    );
  }
  return (await resp.json()) as T;
}

export interface PostGqlOptions {
  /** Optional custom error mapper (e.g. plain-English domain errors). */
  mapError?: (raw: string) => string;
  /** Optional AbortSignal forwarded to fetch; AbortError is rethrown unchanged. */
  signal?: AbortSignal;
}

export async function postGql<T>(
  query: string,
  variables?: Record<string, unknown>,
  options?: PostGqlOptions,
): Promise<T> {
  const mapError = options?.mapError ?? ((raw: string) => raw);
  let res: Response;
  try {
    res = await requestStream(
      import.meta.env.VITE_GRAPHQL_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(variables ? { query, variables } : { query }),
        ...(options?.signal ? { signal: options.signal } : {}),
      },
      { retryOnAuth: true },
    );
  } catch (err) {
    if (
      options?.signal?.aborted ||
      (err as { name?: string } | null)?.name === "AbortError"
    ) {
      throw err;
    }
    throw new Error(mapError("network"));
  }
  let json: { data?: T; errors?: Array<{ message?: string }> };
  try {
    json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  } catch (err) {
    if (
      options?.signal?.aborted ||
      (err as { name?: string } | null)?.name === "AbortError"
    ) {
      throw err;
    }
    throw new Error(`Spark didn't answer (${res.status}). Try again.`);
  }
  if (json.errors?.length) {
    const guardrailHit = findGuardrailError(json.errors);
    if (guardrailHit) {
      throw new Error(mapError(guardrailHit.message));
    }
    const joined = json.errors
      .map((e) => e.message ?? "")
      .filter(Boolean)
      .join("; ");
    throw new Error(mapError(joined || json.errors[0]?.message || ""));
  }
  if (res.ok === false) {
    throw new Error(mapError(`Request failed with HTTP ${res.status}`));
  }
  return json.data as T;
}
