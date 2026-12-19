/**
 * Shared HTTP & lightweight GraphQL client helpers for non-Relay calls.
 * Consolidates duplicated `apiOrigin()`, `authHeader()`, and `postGql()` logic
 * with consistent JWT attachment and error formatting.
 */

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
  try {
    const token = window.localStorage.getItem("@token") ?? "";
    return token ? { Authorization: `JWT ${token}` } : {};
  } catch {
    return {};
  }
}

export interface PostGqlOptions {
  /** Optional custom error mapper (e.g. plain-English domain errors). */
  mapError?: (raw: string) => string;
}

export async function postGql<T>(
  query: string,
  variables?: Record<string, unknown>,
  options?: PostGqlOptions,
): Promise<T> {
  const mapError = options?.mapError ?? ((raw: string) => raw);
  let res: Response;
  try {
    res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeader(),
      },
      body: JSON.stringify(variables ? { query, variables } : { query }),
    });
  } catch {
    throw new Error(mapError("network"));
  }
  let json: { data?: T; errors?: Array<{ message?: string }> };
  try {
    json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  } catch {
    throw new Error(`Spark didn't answer (${res.status}). Try again.`);
  }
  if (json.errors?.length) {
    const joined = json.errors
      .map((e) => e.message ?? "")
      .filter(Boolean)
      .join("; ");
    throw new Error(mapError(joined || json.errors[0]?.message || ""));
  }
  return json.data as T;
}
